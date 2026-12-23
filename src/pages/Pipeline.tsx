import { useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  DndContext,
  DragOverlay,
  KeyboardSensor,
  MouseSensor,
  TouchSensor,
  closestCenter,
  pointerWithin,
  useDroppable,
  useSensor,
  useSensors,
  type CollisionDetection,
  type DragEndEvent,
  type DragOverEvent,
  type DragStartEvent,
  type UniqueIdentifier,
} from '@dnd-kit/core';
import { SortableContext, rectSortingStrategy, sortableKeyboardCoordinates, useSortable } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { motion } from 'framer-motion';
import { ArrowDown, ArrowUp, ChevronDown, ExternalLink, List, Lock, Pencil, Plus, Scissors, Search, Trash2, UploadCloud } from 'lucide-react';
import ContentCard, { type TaskCount } from '../components/content/ContentCard';
import { ContentThumb, DateChip, PlatformIcon, UploadStateChip } from '../components/ui/domain';
import { DraftInput } from '../components/ui/DraftField';
import { EmptyState, PageHeader, ProgressBar, Segmented } from '../components/ui/motion';
import { Menu, MenuItem, Modal } from '../components/ui/overlays';
import { Button, Card, Input } from '../components/ui/primitives';
import { addStage, deleteStage, saveStageOrder, setContentStage, updateContent, updateStage } from '../lib/actions';
import { BUILT_IN_STAGES, EDIT_STEPS, EDIT_STEP_MAP, PLATFORMS, STAGE_COLORS, UPLOAD_STATES } from '../lib/constants';
import { db } from '../lib/db';
import { useContents, useStageLookup, useStages, useTasks, type StageView } from '../lib/hooks';
import type { ContentItem, StageColor, UploadState } from '../lib/types';
import { cn, isValidUrl, nowISO } from '../lib/utils';
import { useUI } from '../store/ui';

type View = 'stages' | 'editing' | 'uploads';
/** Video ids per stage id, in board order. */
type Lists = Record<string, string[]>;

// A stage itself is a drop target too (id "stage:<id>"), so a video can be dropped on a closed stage.
const DROP_PREFIX = 'stage:';
const dropId = (stageId: string) => `${DROP_PREFIX}${stageId}`;
const isStageDrop = (id: UniqueIdentifier) => String(id).startsWith(DROP_PREFIX);

/** With a pointer: the video under it, else the stage under it. With the keyboard: the closest target. */
const collisions: CollisionDetection = (args) => {
  if (!args.pointerCoordinates) return closestCenter(args);
  const hits = pointerWithin(args);
  const card = hits.find((h) => !isStageDrop(h.id));
  return card ? [card] : hits;
};

/** Ids of the stages from `from` to `to` in the account's order (`fallback` if they've been reordered past each other). */
function stageRange(stages: StageView[], from: string, to: string, fallback: string[]): Set<string> {
  const a = stages.findIndex((s) => s.id === from);
  const b = stages.findIndex((s) => s.id === to);
  return new Set(a >= 0 && b >= a ? stages.slice(a, b + 1).map((s) => s.id) : fallback);
}

/**
 * Saves `item` at `index` among `ids` (the stage's videos without it). Usually only the moved video is
 * written: it gets an `order` between its new neighbours.
 */
function placeVideo(item: ContentItem, stage: string, ids: string[], index: number, byId: Map<string, ContentItem>) {
  const before = index > 0 ? byId.get(ids[index - 1])?.order : undefined;
  const after = index < ids.length ? byId.get(ids[index])?.order : undefined;
  let order = before === undefined ? (after === undefined ? 0 : after - 1) : after === undefined ? before + 1 : (before + after) / 2;
  if (before !== undefined && after !== undefined && !(order > before && order < after)) {
    // No room between the neighbours: number the stage 0, 1, 2… again.
    ids.forEach((id, i) => {
      const n = i < index ? i : i + 1;
      if (byId.get(id)?.order !== n) void db.contents.update(id, { order: n });
    });
    order = index;
  }
  if (stage !== item.stage) void setContentStage(item, stage, order);
  else if (order !== item.order) void db.contents.update(item.id, { order });
}

// ───────────────────────── Stages (vertical list) ─────────────────────────
function SortableCard({ item, tasks }: { item: ContentItem; tasks?: TaskCount }) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id: item.id });
  return (
    <div
      ref={setNodeRef}
      style={{ transform: CSS.Translate.toString(transform), transition }}
      {...attributes}
      {...listeners}
      className={cn('touch-manipulation outline-none', isDragging && 'opacity-30')}
    >
      <ContentCard item={item} tasks={tasks} />
    </div>
  );
}

function StageSection({
  stage,
  ids,
  byId,
  taskMap,
  open,
  onToggle,
  highlight,
}: {
  stage: StageView;
  ids: string[];
  byId: Map<string, ContentItem>;
  taskMap: Map<string, TaskCount>;
  open: boolean;
  onToggle: () => void;
  highlight: boolean;
}) {
  const { setNodeRef } = useDroppable({ id: dropId(stage.id) });
  const openQuickAdd = useUI((s) => s.openQuickAdd);
  const panelId = `stage-panel-${stage.id}`;
  return (
    <section
      ref={setNodeRef}
      className={cn('glass rounded-[1.5rem] transition-[box-shadow,background-color] duration-200', highlight && 'bg-brand/[0.06] ring-2 ring-brand/40')}
    >
      <div className="flex items-center gap-1 p-1.5">
        <button
          type="button"
          onClick={onToggle}
          aria-expanded={open}
          aria-controls={panelId}
          className="focus-ring flex min-h-12 min-w-0 flex-1 items-center gap-3 rounded-2xl px-3 py-2 text-left transition-colors hover:bg-stone-900/[0.03] dark:hover:bg-white/[0.04]"
        >
          <span className={cn('h-2.5 w-2.5 shrink-0 rounded-full', stage.dot)} aria-hidden />
          <span className="text-xl leading-none" aria-hidden>
            {stage.emoji}
          </span>
          <span className="min-w-0 flex-1 truncate font-semibold">{stage.label}</span>
          <span className="tabular rounded-full bg-stone-900/[0.06] px-2.5 py-0.5 text-sm font-bold text-stone-700 dark:bg-white/10 dark:text-stone-200">
            {ids.length}
            <span className="sr-only"> videos</span>
          </span>
          <ChevronDown className={cn('h-4 w-4 shrink-0 text-stone-400 transition-transform duration-200', open && 'rotate-180')} aria-hidden />
        </button>
        <button
          type="button"
          aria-label={`Add a video to ${stage.label}`}
          onClick={() => openQuickAdd('content', { stage: stage.id })}
          className="focus-ring grid h-11 w-11 shrink-0 place-items-center rounded-2xl text-stone-400 transition hover:bg-stone-900/5 hover:text-brand dark:hover:bg-white/10"
        >
          <Plus className="h-4 w-4" />
        </button>
      </div>
      {open && (
        <motion.div id={panelId} initial={{ opacity: 0, y: -6 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.18 }} className="px-3 pb-3">
          {ids.length ? (
            <SortableContext id={stage.id} items={ids} strategy={rectSortingStrategy}>
              <div className="grid gap-2.5 sm:grid-cols-2 xl:grid-cols-3">
                {ids.map((id) => {
                  const item = byId.get(id);
                  return item ? <SortableCard key={id} item={item} tasks={taskMap.get(id)} /> : null;
                })}
              </div>
            </SortableContext>
          ) : (
            <div className="rounded-2xl border-2 border-dashed border-stone-300/70 px-4 py-6 text-center text-sm text-stone-400 dark:border-white/10">
              No videos here yet
              {stage.hint && <span className="mt-0.5 block text-xs opacity-80">{stage.hint}</span>}
            </div>
          )}
        </motion.div>
      )}
    </section>
  );
}

function Stages({ items, taskMap, query }: { items: ContentItem[]; taskMap: Map<string, TaskCount>; query: string }) {
  const stages = useStages();
  const byId = useMemo(() => new Map(items.map((i) => [i.id, i])), [items]);

  // Videos grouped by stage. Any whose stage no longer exists show in the first one.
  const lists = useMemo(() => {
    const out: Lists = Object.fromEntries(stages.map((s) => [s.id, [] as string[]]));
    const sorted = [...items].sort((a, b) => a.order - b.order || a.createdAt.localeCompare(b.createdAt));
    for (const item of sorted) (out[item.stage] ?? out[stages[0].id]).push(item.id);
    return out;
  }, [items, stages]);

  // Right after a drop, show the result until the saved change comes back from the store.
  const [dropped, setDropped] = useState<Lists | null>(null);
  useEffect(() => {
    setDropped(null);
  }, [lists]);
  const shown: Lists = dropped ?? lists;

  const stageOfVideo = useMemo(() => {
    const m = new Map<string, string>();
    for (const [stageId, ids] of Object.entries(shown)) for (const id of ids) m.set(id, stageId);
    return m;
  }, [shown]);
  const stageOf = (id: UniqueIdentifier) => (isStageDrop(id) ? String(id).slice(DROP_PREFIX.length) : stageOfVideo.get(String(id)));

  // Closed until tapped. While searching, the stages with matches open.
  const [open, setOpen] = useState<Set<string>>(() => new Set());
  useEffect(() => {
    if (query.trim()) setOpen(new Set(Object.keys(lists).filter((id) => lists[id].length > 0)));
  }, [query]);
  const toggle = (id: string) =>
    setOpen((prev) => {
      const next = new Set(prev);
      if (!next.delete(id)) next.add(id);
      return next;
    });
  const allOpen = stages.every((s) => open.has(s.id));
  const [editing, setEditing] = useState(false);

  const [activeId, setActiveId] = useState<string | null>(null);
  const [overStage, setOverStage] = useState<string | null>(null);
  const sensors = useSensors(
    useSensor(MouseSensor, { activationConstraint: { distance: 6 } }),
    // Press and hold on phones, so scrolling the list still works.
    useSensor(TouchSensor, { activationConstraint: { delay: 200, tolerance: 8 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );

  const endDrag = () => {
    setActiveId(null);
    setOverStage(null);
  };
  const onDragStart = ({ active }: DragStartEvent) => setActiveId(String(active.id));
  const onDragOver = ({ over }: DragOverEvent) => setOverStage(over ? stageOf(over.id) ?? null : null);

  // Nothing moves between stages while dragging (the list would jump about); it's decided on drop.
  const onDragEnd = ({ active, over }: DragEndEvent) => {
    endDrag();
    if (!over) return;
    const id = String(active.id);
    const overId = String(over.id);
    const item = byId.get(id);
    const from = stageOf(id);
    const to = stageOf(overId);
    if (!item || !from || !to || overId === id) return;
    if (from === to && isStageDrop(overId)) return;

    const rest = shown[to].filter((x) => x !== id);
    // On a video: take its place (sliding it along). On a stage: go to the end.
    const index = isStageDrop(overId) ? rest.length : Math.max(0, from === to ? shown[to].indexOf(overId) : rest.indexOf(overId));
    const next = [...rest.slice(0, index), id, ...rest.slice(index)];
    setDropped({ ...shown, [from]: shown[from].filter((x) => x !== id), [to]: next });
    placeVideo(item, to, rest, index, byId);
    if (from !== to) setOpen((prev) => new Set(prev).add(to));
  };

  const active = activeId ? byId.get(activeId) : undefined;
  const activeFrom = activeId ? stageOfVideo.get(activeId) : undefined;

  return (
    <>
      <div className="mb-3 flex items-center justify-end gap-1">
        <Button variant="ghost" size="sm" onClick={() => setOpen(allOpen ? new Set() : new Set(stages.map((s) => s.id)))}>
          {allOpen ? 'Close all' : 'Open all'}
        </Button>
        <Button variant="ghost" size="sm" icon={<Pencil className="h-3.5 w-3.5" />} onClick={() => setEditing(true)}>
          Edit stages
        </Button>
      </div>
      <DndContext
        sensors={sensors}
        collisionDetection={collisions}
        onDragStart={onDragStart}
        onDragOver={onDragOver}
        onDragEnd={onDragEnd}
        onDragCancel={endDrag}
      >
        <div className="space-y-3">
          {stages.map((stage, i) => (
            <motion.div key={stage.id} initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: i * 0.04, duration: 0.3 }}>
              <StageSection
                stage={stage}
                ids={shown[stage.id] ?? []}
                byId={byId}
                taskMap={taskMap}
                open={open.has(stage.id)}
                onToggle={() => toggle(stage.id)}
                highlight={!!activeId && overStage === stage.id && overStage !== activeFrom}
              />
            </motion.div>
          ))}
        </div>
        <DragOverlay dropAnimation={{ duration: 220, easing: 'cubic-bezier(0.22, 1, 0.36, 1)' }}>
          {active ? <ContentCard item={active} tasks={taskMap.get(active.id)} overlay /> : null}
        </DragOverlay>
      </DndContext>
      <StageEditor open={editing} onOpenChange={setEditing} />
    </>
  );
}

// ───────────────────────── Stage editor ─────────────────────────
function StageEditor({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) {
  const stages = useStages();
  const contents = useContents();
  const stageOf = useStageLookup();
  const [name, setName] = useState('');
  const [confirming, setConfirming] = useState<string | null>(null);
  const published = stageOf('published');

  const move = (index: number, delta: number) => {
    const next = [...stages];
    const [stage] = next.splice(index, 1);
    next.splice(index + delta, 0, stage);
    void saveStageOrder(next);
  };
  const add = (e: FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    void addStage(name, stages);
    setName('');
  };

  return (
    <Modal
      open={open}
      onOpenChange={(o) => {
        onOpenChange(o);
        if (!o) setConfirming(null);
      }}
      title="Edit stages"
      description="Rename, recolour, reorder or add the steps your videos go through."
    >
      <ul className="space-y-2.5">
        {stages.map((s, i) => {
          const videos = contents.filter((c) => c.stage === s.id).length;
          const moveTo = stages[i - 1] ?? stages.find((x) => x.id !== s.id);
          return (
            <li key={s.id} className="rounded-2xl bg-stone-900/[0.03] p-2.5 ring-1 ring-stone-200/70 dark:bg-white/[0.03] dark:ring-white/[0.07]">
              <div className="flex items-center gap-1.5">
                <DraftInput
                  value={s.emoji}
                  onCommit={(v) => void updateStage(s, { emoji: v.trim() || '⭐' })}
                  aria-label={`${s.label} emoji`}
                  maxLength={8}
                  className="w-12 shrink-0 px-0 text-center text-lg"
                />
                <DraftInput
                  value={s.label}
                  onCommit={(v) => void updateStage(s, { label: v.trim() || 'Untitled stage' })}
                  aria-label="Stage name"
                  maxLength={40}
                  className="min-w-0 flex-1"
                />
                <Button variant="ghost" size="icon-sm" aria-label={`Move ${s.label} up`} disabled={i === 0} onClick={() => move(i, -1)}>
                  <ArrowUp className="h-4 w-4" />
                </Button>
                <Button variant="ghost" size="icon-sm" aria-label={`Move ${s.label} down`} disabled={i === stages.length - 1} onClick={() => move(i, 1)}>
                  <ArrowDown className="h-4 w-4" />
                </Button>
                {BUILT_IN_STAGES.has(s.id) ? (
                  <span title="Built-in stage: it can be renamed but not deleted" className="grid h-9 w-9 shrink-0 place-items-center text-stone-300 dark:text-stone-600 sm:h-8 sm:w-8">
                    <Lock className="h-3.5 w-3.5" />
                  </span>
                ) : (
                  <Button variant="ghost" size="icon-sm" aria-label={`Delete ${s.label}`} onClick={() => setConfirming(s.id)} className="hover:text-rose-600">
                    <Trash2 className="h-4 w-4" />
                  </Button>
                )}
              </div>
              <div className="mt-2 flex flex-wrap gap-1.5 pl-[3.375rem]" role="radiogroup" aria-label={`${s.label} colour`}>
                {(Object.keys(STAGE_COLORS) as StageColor[]).map((key) => (
                  <button
                    key={key}
                    type="button"
                    role="radio"
                    aria-checked={s.color === key}
                    aria-label={STAGE_COLORS[key].label}
                    title={STAGE_COLORS[key].label}
                    onClick={() => void updateStage(s, { color: key })}
                    className={cn(
                      'focus-ring h-6 w-6 rounded-full transition-transform hover:scale-110',
                      STAGE_COLORS[key].dot,
                      s.color === key && 'ring-2 ring-stone-900 ring-offset-2 ring-offset-white dark:ring-white dark:ring-offset-espresso-800',
                    )}
                  />
                ))}
              </div>
              {confirming === s.id && (
                <div className="mt-2.5 flex flex-wrap items-center gap-2 rounded-xl bg-rose-500/10 p-2.5 text-sm">
                  <span className="min-w-0 flex-1">
                    Delete “{s.label}”?
                    {videos > 0 && moveTo && ` Its ${videos} video${videos === 1 ? '' : 's'} will move to ${moveTo.emoji} ${moveTo.label}.`}
                  </span>
                  <Button size="sm" variant="ghost" onClick={() => setConfirming(null)}>
                    Cancel
                  </Button>
                  <Button
                    size="sm"
                    variant="danger"
                    onClick={() => {
                      setConfirming(null);
                      void deleteStage(s, stages);
                    }}
                  >
                    Delete
                  </Button>
                </div>
              )}
            </li>
          );
        })}
      </ul>
      <form onSubmit={add} className="mt-4 flex gap-2">
        <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="New stage, e.g. Plating & photos" maxLength={40} aria-label="New stage name" />
        <Button type="submit" variant="primary" icon={<Plus className="h-4 w-4" />} disabled={!name.trim()}>
          Add
        </Button>
      </form>
      <p className="muted mt-3 text-xs">
        🔒 Built-in stages can be renamed but not deleted. A video in {published.emoji} {published.label} counts as uploaded.
      </p>
    </Modal>
  );
}

// ───────────────────────── Editing desk ─────────────────────────
function EditingView({ items }: { items: ContentItem[] }) {
  const openContent = useUI((s) => s.openContent);
  const stages = useStages();
  const stageOf = useStageLookup();
  const ready = stageOf('ready');
  const inEditing = stageRange(stages, 'shoot', 'ready', ['shoot', 'edit', 'ready']);
  const rows = items
    .filter((c) => inEditing.has(c.stage))
    .sort((a, b) => (a.publishDate ?? '9').localeCompare(b.publishDate ?? '9'));
  if (!rows.length) return <EmptyState emoji="✂️" title="Edit bay is empty" description="Videos from shooting to ready show up here with their editing progress." />;
  return (
    <div className="space-y-3">
      {rows.map((c, i) => {
        const idx = EDIT_STEPS.findIndex((s) => s.id === c.editing.step);
        const stage = stageOf(c.stage);
        return (
          <motion.div key={c.id} initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: i * 0.04 }}>
            <Card className="p-4 sm:p-5">
              <div className="flex flex-col gap-4 lg:flex-row lg:items-center">
                <button type="button" onClick={() => openContent(c.id)} className="flex min-w-0 items-center gap-3 text-left lg:w-72">
                  <ContentThumb emoji={c.emoji} coverUrl={c.coverUrl} category={c.category} />
                  <div className="min-w-0">
                    <p className="truncate font-semibold">{c.title}</p>
                    <div className="mt-1 flex flex-wrap items-center gap-1.5">
                      <span className="text-[11px] font-semibold text-stone-500">
                        {stage.emoji} {stage.label}
                      </span>
                      <DateChip date={c.publishDate} prefix="Publish" />
                    </div>
                  </div>
                </button>
                <div className="flex-1">
                  <div className="grid grid-cols-6 gap-1">
                    {EDIT_STEPS.map((s, si) => (
                      <button
                        key={s.id}
                        type="button"
                        title={s.label}
                        onClick={() => void updateContent(c.id, { editing: { ...c.editing, step: s.id, progress: s.progress } })}
                        className={cn(
                          'focus-ring group flex min-h-10 flex-col items-center justify-center gap-1 rounded-xl py-1.5 transition-all hover:bg-stone-900/[0.04] dark:hover:bg-white/[0.05]',
                          si === idx && 'bg-brand/10 ring-1 ring-brand/30',
                        )}
                      >
                        <span className={cn('text-base transition-transform group-hover:scale-125', si > idx && 'opacity-40 grayscale')}>{s.emoji}</span>
                        <span className={cn('hidden text-[10px] font-semibold sm:block', si <= idx ? 'text-stone-700 dark:text-stone-200' : 'text-stone-400')}>{s.label}</span>
                      </button>
                    ))}
                  </div>
                  <div className="mt-2 flex items-center gap-3">
                    <ProgressBar value={c.editing.progress} className="h-1.5" label={`${c.title} editing progress`} />
                    <span className="tabular w-10 text-right text-xs font-bold">{c.editing.progress}%</span>
                  </div>
                </div>
                <div className="flex items-center justify-between gap-3 lg:w-48 lg:flex-col lg:items-end">
                  <p className="muted text-xs">{c.editing.editor ? `Editor: ${c.editing.editor}` : 'No editor assigned'}</p>
                  {c.editing.step === 'done' && c.stage !== 'ready' ? (
                    <Button size="sm" variant="primary" onClick={() => void setContentStage(c, 'ready')}>
                      {ready.emoji} Move to {ready.label}
                    </Button>
                  ) : (
                    <span className="text-xs font-semibold text-stone-500">{EDIT_STEP_MAP[c.editing.step].label}</span>
                  )}
                </div>
              </div>
            </Card>
          </motion.div>
        );
      })}
    </div>
  );
}

// ───────────────────────── Upload tracker ─────────────────────────
function UploadsView({ items }: { items: ContentItem[] }) {
  const openContent = useUI((s) => s.openContent);
  const stages = useStages();
  const uploading = stageRange(stages, 'edit', 'published', ['edit', 'ready', 'published']);
  const rows = items.filter((c) => uploading.has(c.stage)).sort((a, b) => (b.publishDate ?? '').localeCompare(a.publishDate ?? ''));
  const used = PLATFORMS.filter((p) => rows.some((r) => r.platforms.includes(p.id)));
  const setState = (c: ContentItem, platform: string, state: UploadState) =>
    void updateContent(c.id, {
      uploads: c.uploads.map((u) => (u.platform === platform ? { ...u, state, publishedAt: state === 'live' ? u.publishedAt ?? nowISO() : u.publishedAt } : u)),
    });
  if (!rows.length) return <EmptyState emoji="🚀" title="Nothing to upload yet" description="Videos from editing onwards appear here with their upload status on each platform." />;
  return (
    <Card className="overflow-hidden">
      <div className="scrollbar-thin overflow-x-auto">
        <table className="w-full min-w-[720px] text-sm">
          <thead>
            <tr className="hairline border-b text-left text-xs text-stone-500 dark:text-stone-400">
              <th className="px-5 py-3.5 font-semibold">Video</th>
              <th className="px-3 py-3.5 font-semibold">Publish</th>
              {used.map((p) => (
                <th key={p.id} className="px-3 py-3.5 font-semibold">
                  <span className="inline-flex items-center gap-1.5">
                    <PlatformIcon platform={p.id} /> {p.label}
                  </span>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((c) => (
              <tr key={c.id} className="border-b border-stone-200/50 transition-colors last:border-0 hover:bg-stone-900/[0.02] dark:border-white/5 dark:hover:bg-white/[0.02]">
                <td className="px-5 py-3">
                  <button type="button" onClick={() => openContent(c.id)} className="flex items-center gap-2.5 text-left">
                    <span className="text-lg">{c.emoji}</span>
                    <span className="max-w-[260px] truncate font-semibold">{c.title}</span>
                  </button>
                </td>
                <td className="px-3 py-3">
                  <DateChip date={c.publishDate} done={c.stage === 'published'} />
                </td>
                {used.map((p) => {
                  const u = c.uploads.find((x) => x.platform === p.id);
                  if (!u) return <td key={p.id} className="px-3 py-3 text-stone-300 dark:text-stone-600">—</td>;
                  return (
                    <td key={p.id} className="px-3 py-3">
                      <div className="flex items-center gap-1">
                        <Menu trigger={<button type="button" className="focus-ring rounded-full" aria-label={`${p.label} status`}><UploadStateChip state={u.state} className="cursor-pointer hover:brightness-95" /></button>}>
                          {UPLOAD_STATES.map((s) => (
                            <MenuItem key={s.id} icon={<span className={cn('h-2 w-2 rounded-full', s.dot)} />} onSelect={() => setState(c, p.id, s.id)}>
                              {s.label}
                            </MenuItem>
                          ))}
                        </Menu>
                        {u.url && isValidUrl(u.url) && (
                          <a href={u.url} target="_blank" rel="noreferrer" aria-label="Open post" className="rounded-md p-1 text-stone-400 hover:text-brand">
                            <ExternalLink className="h-3.5 w-3.5" />
                          </a>
                        )}
                      </div>
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Card>
  );
}

// ───────────────────────── Page ─────────────────────────
export default function Pipeline() {
  const contents = useContents();
  const tasks = useTasks();
  const openQuickAdd = useUI((s) => s.openQuickAdd);
  const [view, setView] = useState<View>('stages');
  const [query, setQuery] = useState('');

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return contents;
    return contents.filter((c) => c.title.toLowerCase().includes(q) || c.tags.some((t) => t.toLowerCase().includes(q)) || (c.location ?? '').toLowerCase().includes(q));
  }, [contents, query]);

  const taskMap = useMemo(() => {
    const m = new Map<string, TaskCount>();
    for (const t of tasks) {
      if (!t.contentId) continue;
      const cur = m.get(t.contentId) ?? { done: 0, total: 0 };
      cur.total++;
      if (t.done) cur.done++;
      m.set(t.contentId, cur);
    }
    return m;
  }, [tasks]);

  const uploaded = contents.filter((c) => c.stage === 'published').length;

  return (
    <div className="mx-auto max-w-5xl">
      <PageHeader
        title="Pipeline"
        emoji="🎬"
        subtitle={`${contents.length} video${contents.length === 1 ? '' : 's'} · ${contents.length - uploaded} in progress · ${uploaded} uploaded`}
        actions={
          <Button variant="primary" icon={<Plus className="h-4 w-4" />} onClick={() => openQuickAdd('content')}>
            New video
          </Button>
        }
      />

      <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <Segmented<View>
          layoutId="pipeline-view"
          value={view}
          onChange={setView}
          options={[
            { value: 'stages', label: 'Stages', icon: <List className="h-4 w-4" /> },
            { value: 'editing', label: 'Editing', icon: <Scissors className="h-4 w-4" /> },
            { value: 'uploads', label: 'Uploads', icon: <UploadCloud className="h-4 w-4" /> },
          ]}
        />
        <div className="relative sm:w-64">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-stone-400" />
          <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search videos…" aria-label="Search videos" className="input-base py-2 pl-9" />
        </div>
      </div>

      {contents.length === 0 ? (
        <EmptyState
          emoji="🎬"
          title="Your pipeline is empty"
          description="Add your first video and move it from idea all the way to published."
          action={
            <Button variant="primary" icon={<Plus className="h-4 w-4" />} onClick={() => openQuickAdd('content')}>
              New video
            </Button>
          }
        />
      ) : view === 'stages' ? (
        <Stages items={filtered} taskMap={taskMap} query={query} />
      ) : view === 'editing' ? (
        <EditingView items={filtered} />
      ) : (
        <UploadsView items={filtered} />
      )}
      {view === 'stages' && contents.length > 0 && (
        <p className="muted mt-4 text-center text-xs">
          Tap a stage to see its videos. To move one, drag it onto another stage (press and hold on a phone) or use its ⋯ menu.
        </p>
      )}
    </div>
  );
}

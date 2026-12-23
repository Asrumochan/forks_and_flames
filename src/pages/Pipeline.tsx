import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  DndContext,
  DragOverlay,
  KeyboardSensor,
  MouseSensor,
  TouchSensor,
  closestCorners,
  useDroppable,
  useSensor,
  useSensors,
  type DragEndEvent,
  type DragOverEvent,
  type DragStartEvent,
  type UniqueIdentifier,
} from '@dnd-kit/core';
import { SortableContext, arrayMove, sortableKeyboardCoordinates, useSortable, verticalListSortingStrategy } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { motion } from 'framer-motion';
import { ExternalLink, LayoutGrid, Plus, Scissors, Search, UploadCloud } from 'lucide-react';
import ContentCard, { type TaskCount } from '../components/content/ContentCard';
import { ContentThumb, DateChip, PlatformIcon, UploadStateChip } from '../components/ui/domain';
import { EmptyState, PageHeader, ProgressBar, Segmented } from '../components/ui/motion';
import { Menu, MenuItem } from '../components/ui/overlays';
import { Button, Card, Chip } from '../components/ui/primitives';
import { setContentStage, updateContent } from '../lib/actions';
import { CATEGORIES, EDIT_STEPS, EDIT_STEP_MAP, PLATFORMS, STAGES, STAGE_IDS, STAGE_MAP, UPLOAD_STATES } from '../lib/constants';
import { db } from '../lib/db';
import { useContents, useTasks } from '../lib/hooks';
import type { Category, ContentItem, Stage, UploadState } from '../lib/types';
import { cn, isValidUrl, nowISO } from '../lib/utils';
import { useUI } from '../store/ui';

type View = 'board' | 'editing' | 'uploads';
type Columns = Record<Stage, string[]>;

const isStage = (id: UniqueIdentifier): id is Stage => STAGE_IDS.includes(id as Stage);

function findIn(cols: Columns, id: UniqueIdentifier): Stage | undefined {
  if (isStage(id)) return id;
  return STAGE_IDS.find((s) => cols[s].includes(String(id)));
}

// ───────────────────────── Board ─────────────────────────
function SortableCard({ item, tasks }: { item: ContentItem; tasks?: TaskCount }) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id: item.id });
  return (
    <div
      ref={setNodeRef}
      style={{ transform: CSS.Transform.toString(transform), transition }}
      {...attributes}
      {...listeners}
      className={cn('touch-manipulation outline-none', isDragging && 'opacity-30')}
    >
      <ContentCard item={item} tasks={tasks} />
    </div>
  );
}

function Column({ stage, ids, byId, taskMap }: { stage: Stage; ids: string[]; byId: Map<string, ContentItem>; taskMap: Map<string, TaskCount> }) {
  const { setNodeRef, isOver } = useDroppable({ id: stage });
  const meta = STAGE_MAP[stage];
  const openQuickAdd = useUI((s) => s.openQuickAdd);
  return (
    <div className="glass flex w-[288px] shrink-0 flex-col rounded-[1.75rem] p-3">
      <div className="mb-3 flex items-center justify-between px-1.5 pt-1">
        <div className="flex items-center gap-2">
          <span className={cn('h-2 w-2 rounded-full', meta.dot)} />
          <span className="text-lg">{meta.emoji}</span>
          <span className="text-sm font-bold">{meta.label}</span>
          <span className="rounded-full bg-stone-900/[0.06] px-2 py-0.5 text-[11px] font-bold text-stone-600 dark:bg-white/10 dark:text-stone-300">{ids.length}</span>
        </div>
        <button
          type="button"
          aria-label={`Add to ${meta.label}`}
          onClick={() => openQuickAdd('content', { stage })}
          className="grid h-7 w-7 place-items-center rounded-lg text-stone-400 transition hover:bg-stone-900/5 hover:text-brand dark:hover:bg-white/10"
        >
          <Plus className="h-4 w-4" />
        </button>
      </div>
      <SortableContext id={stage} items={ids} strategy={verticalListSortingStrategy}>
        <div
          ref={setNodeRef}
          className={cn(
            'scrollbar-thin flex min-h-[160px] flex-1 flex-col gap-2.5 overflow-y-auto rounded-2xl p-1 transition-colors lg:max-h-[calc(100vh-290px)]',
            isOver && 'bg-brand/[0.07] ring-2 ring-brand/30',
          )}
        >
          {ids.map((id) => {
            const item = byId.get(id);
            return item ? <SortableCard key={id} item={item} tasks={taskMap.get(id)} /> : null;
          })}
          {ids.length === 0 && (
            <div className="grid flex-1 place-items-center rounded-2xl border-2 border-dashed border-stone-300/70 p-4 text-center text-xs text-stone-400 dark:border-white/10">
              <span>
                <span className="mb-1 block text-2xl opacity-60">{meta.emoji}</span>
                Drop cards here
                <span className="mt-0.5 block opacity-80">{meta.hint}</span>
              </span>
            </div>
          )}
        </div>
      </SortableContext>
    </div>
  );
}

function Board({ items, taskMap }: { items: ContentItem[]; taskMap: Map<string, TaskCount> }) {
  const byId = useMemo(() => new Map(items.map((i) => [i.id, i])), [items]);
  const build = useCallback((): Columns => {
    const cols = Object.fromEntries(STAGE_IDS.map((s) => [s, [] as string[]])) as Columns;
    [...items]
      .sort((a, b) => a.order - b.order || a.createdAt.localeCompare(b.createdAt))
      .forEach((i) => cols[i.stage].push(i.id));
    return cols;
  }, [items]);

  const [columns, setColumns] = useState<Columns>(build);
  const [activeId, setActiveId] = useState<string | null>(null);
  const columnsRef = useRef(columns);
  columnsRef.current = columns;
  const persisting = useRef(false);

  useEffect(() => {
    if (!activeId && !persisting.current) setColumns(build());
  }, [build, activeId]);

  const sensors = useSensors(
    useSensor(MouseSensor, { activationConstraint: { distance: 6 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 180, tolerance: 6 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );

  const onDragStart = ({ active }: DragStartEvent) => setActiveId(String(active.id));

  const onDragOver = ({ active, over }: DragOverEvent) => {
    if (!over) return;
    const id = String(active.id);
    setColumns((prev) => {
      const from = findIn(prev, active.id);
      const to = findIn(prev, over.id);
      if (!from || !to || from === to) return prev;
      const target = prev[to];
      const overIndex = target.indexOf(String(over.id));
      const translated = active.rect.current.translated;
      const below = !!translated && translated.top > over.rect.top + over.rect.height / 2;
      const index = isStage(over.id) || overIndex < 0 ? target.length : overIndex + (below ? 1 : 0);
      return {
        ...prev,
        [from]: prev[from].filter((x) => x !== id),
        [to]: [...target.slice(0, index), id, ...target.slice(index)],
      };
    });
  };

  const persist = async (cols: Columns, movedId: string) => {
    const moved = byId.get(movedId);
    const newStage = findIn(cols, movedId);
    const writes: Promise<unknown>[] = [];
    for (const stage of STAGE_IDS) {
      cols[stage].forEach((cid, index) => {
        const it = byId.get(cid);
        if (it && cid !== movedId && it.order !== index) writes.push(db.contents.update(cid, { order: index }));
      });
    }
    await Promise.all(writes);
    if (moved && newStage) {
      const order = cols[newStage].indexOf(movedId);
      if (newStage !== moved.stage) await setContentStage(moved, newStage, order);
      else if (moved.order !== order) await db.contents.update(movedId, { order, updatedAt: nowISO() });
    }
  };

  const onDragEnd = async ({ active, over }: DragEndEvent) => {
    const id = String(active.id);
    let cols = columnsRef.current;
    if (over) {
      const from = findIn(cols, id);
      const to = findIn(cols, over.id);
      if (from && to && from === to) {
        const oldIndex = cols[from].indexOf(id);
        const newIndex = isStage(over.id) ? cols[to].length - 1 : cols[to].indexOf(String(over.id));
        if (newIndex >= 0 && oldIndex !== newIndex) {
          cols = { ...cols, [to]: arrayMove(cols[to], oldIndex, newIndex) };
          setColumns(cols);
        }
      }
    }
    if (!over) {
      setActiveId(null);
      setColumns(build());
      return;
    }
    persisting.current = true;
    setActiveId(null);
    try {
      await persist(cols, id);
    } finally {
      persisting.current = false;
    }
  };

  const active = activeId ? byId.get(activeId) : undefined;

  return (
    <DndContext
      sensors={sensors}
      collisionDetection={closestCorners}
      onDragStart={onDragStart}
      onDragOver={onDragOver}
      onDragEnd={(e) => void onDragEnd(e)}
      onDragCancel={() => {
        setActiveId(null);
        setColumns(build());
      }}
    >
      <div className="scrollbar-thin -mx-3 flex gap-4 overflow-x-auto px-3 pb-4 sm:-mx-6 sm:px-6 lg:-mx-8 lg:px-8">
        {STAGE_IDS.map((stage, i) => (
          <motion.div key={stage} initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: i * 0.05, duration: 0.4 }}>
            <Column stage={stage} ids={columns[stage]} byId={byId} taskMap={taskMap} />
          </motion.div>
        ))}
      </div>
      <DragOverlay dropAnimation={{ duration: 220, easing: 'cubic-bezier(0.22, 1, 0.36, 1)' }}>
        {active ? <ContentCard item={active} tasks={taskMap.get(active.id)} overlay /> : null}
      </DragOverlay>
    </DndContext>
  );
}

// ───────────────────────── Editing desk ─────────────────────────
function EditingView({ items }: { items: ContentItem[] }) {
  const openContent = useUI((s) => s.openContent);
  const rows = items
    .filter((c) => ['shoot', 'edit', 'ready'].includes(c.stage))
    .sort((a, b) => (a.publishDate ?? '9').localeCompare(b.publishDate ?? '9'));
  if (!rows.length) return <EmptyState emoji="✂️" title="Edit bay is empty" description="Content in Shooting, Editing or Ready shows up here with its editing progress." />;
  return (
    <div className="space-y-3">
      {rows.map((c, i) => {
        const idx = EDIT_STEPS.findIndex((s) => s.id === c.editing.step);
        return (
          <motion.div key={c.id} initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: i * 0.04 }}>
            <Card className="p-4 sm:p-5">
              <div className="flex flex-col gap-4 lg:flex-row lg:items-center">
                <button type="button" onClick={() => openContent(c.id)} className="flex min-w-0 items-center gap-3 text-left lg:w-72">
                  <ContentThumb emoji={c.emoji} category={c.category} />
                  <div className="min-w-0">
                    <p className="truncate font-semibold">{c.title}</p>
                    <div className="mt-1 flex flex-wrap items-center gap-1.5">
                      <span className="text-[11px] font-semibold text-stone-500">{STAGE_MAP[c.stage].emoji} {STAGE_MAP[c.stage].label}</span>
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
                      📦 Move to Ready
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
  const rows = items.filter((c) => ['edit', 'ready', 'published'].includes(c.stage)).sort((a, b) => (b.publishDate ?? '').localeCompare(a.publishDate ?? ''));
  const used = PLATFORMS.filter((p) => rows.some((r) => r.platforms.includes(p.id)));
  const setState = (c: ContentItem, platform: string, state: UploadState) =>
    void updateContent(c.id, {
      uploads: c.uploads.map((u) => (u.platform === platform ? { ...u, state, publishedAt: state === 'live' ? u.publishedAt ?? nowISO() : u.publishedAt } : u)),
    });
  if (!rows.length) return <EmptyState emoji="🚀" title="Nothing to upload yet" description="Content in Editing, Ready or Published appears here with per-platform upload status." />;
  return (
    <Card className="overflow-hidden">
      <div className="scrollbar-thin overflow-x-auto">
        <table className="w-full min-w-[720px] text-sm">
          <thead>
            <tr className="hairline border-b text-left text-xs text-stone-500 dark:text-stone-400">
              <th className="px-5 py-3.5 font-semibold">Content</th>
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
  const [view, setView] = useState<View>('board');
  const [category, setCategory] = useState<Category | 'all'>('all');
  const [query, setQuery] = useState('');

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return contents.filter(
      (c) =>
        (category === 'all' || c.category === category) &&
        (!q || c.title.toLowerCase().includes(q) || c.tags.some((t) => t.toLowerCase().includes(q)) || (c.location ?? '').toLowerCase().includes(q)),
    );
  }, [contents, category, query]);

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

  const editingCount = contents.filter((c) => c.stage === 'edit').length;
  const readyCount = contents.filter((c) => c.stage === 'ready').length;

  return (
    <div>
      <PageHeader
        title="Content pipeline"
        emoji="🎬"
        subtitle={`${contents.length} pieces · ${editingCount} in editing · ${readyCount} ready to upload`}
        actions={
          <Button variant="primary" icon={<Plus className="h-4 w-4" />} onClick={() => openQuickAdd('content')}>
            New content
          </Button>
        }
      />

      <div className="mb-5 flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <Segmented<View>
          layoutId="pipeline-view"
          value={view}
          onChange={setView}
          options={[
            { value: 'board', label: 'Board', icon: <LayoutGrid className="h-4 w-4" /> },
            { value: 'editing', label: 'Editing desk', icon: <Scissors className="h-4 w-4" /> },
            { value: 'uploads', label: 'Upload tracker', icon: <UploadCloud className="h-4 w-4" /> },
          ]}
        />
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
          <div className="scrollbar-none flex gap-1.5 overflow-x-auto">
            <Chip active={category === 'all'} onClick={() => setCategory('all')}>
              All
            </Chip>
            {CATEGORIES.map((c) => (
              <Chip key={c.id} active={category === c.id} onClick={() => setCategory(c.id)}>
                {c.emoji} {c.label}
              </Chip>
            ))}
          </div>
          <div className="relative sm:w-56">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-stone-400" />
            <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search titles, tags…" className="input-base py-2 pl-9" />
          </div>
        </div>
      </div>

      {contents.length === 0 ? (
        <EmptyState
          emoji="🎬"
          title="Your pipeline is empty"
          description="Add your first piece of content and drag it from idea all the way to published."
          action={
            <Button variant="primary" icon={<Plus className="h-4 w-4" />} onClick={() => openQuickAdd('content')}>
              Add content
            </Button>
          }
        />
      ) : view === 'board' ? (
        <Board items={filtered} taskMap={taskMap} />
      ) : view === 'editing' ? (
        <EditingView items={filtered} />
      ) : (
        <UploadsView items={filtered} />
      )}
      {view === 'board' && contents.length > 0 && (
        <p className="muted mt-2 text-center text-xs">Tip: drag cards between columns — dropping into 🚀 Published throws confetti.</p>
      )}
    </div>
  );
}

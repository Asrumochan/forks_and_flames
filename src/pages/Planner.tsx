import { useEffect, useMemo, useRef, useState } from 'react';
import {
  DndContext,
  MouseSensor,
  TouchSensor,
  useDraggable,
  useDroppable,
  useSensor,
  useSensors,
  type DragEndEvent,
} from '@dnd-kit/core';
import { AnimatePresence, motion } from 'framer-motion';
import {
  addMonths,
  eachDayOfInterval,
  endOfMonth,
  endOfWeek,
  format,
  isSameMonth,
  isToday,
  parseISO,
  startOfMonth,
  startOfWeek,
  subMonths,
} from 'date-fns';
import { CalendarDays, ChevronLeft, ChevronRight, List, Plus } from 'lucide-react';
import { toast } from 'sonner';
import { EmptyState, PageHeader, Segmented } from '../components/ui/motion';
import { Button, Card } from '../components/ui/primitives';
import { updateContent } from '../lib/actions';
import { COLLAB_STATUS_MAP } from '../lib/constants';
import { db, patchRow } from '../lib/db';
import { useCollabs, useContents, useTasks } from '../lib/hooks';
import { addDaysStr, cn, friendlyDate, toDateStr, todayStr } from '../lib/utils';
import { useUI } from '../store/ui';

type Kind = 'shoot' | 'publish' | 'task' | 'deal';

interface CalEvent {
  id: string;
  kind: Kind;
  refId: string;
  date: string;
  title: string;
  emoji: string;
  done?: boolean;
  contentId?: string;
}

const KIND_META: Record<Kind, { label: string; emoji: string; chip: string }> = {
  shoot: { label: 'Shoot', emoji: '🎬', chip: 'bg-amber-500/15 text-amber-900 ring-amber-500/25 dark:text-amber-200' },
  publish: { label: 'Publish', emoji: '🚀', chip: 'bg-teal-500/15 text-teal-900 ring-teal-500/25 dark:text-teal-200' },
  task: { label: 'Task', emoji: '✅', chip: 'bg-stone-500/10 text-stone-700 ring-stone-500/20 dark:text-stone-200' },
  deal: { label: 'Brand deal', emoji: '💼', chip: 'bg-violet-500/15 text-violet-900 ring-violet-500/25 dark:text-violet-200' },
};

function EventChip({ ev, compact }: { ev: CalEvent; compact?: boolean }) {
  const openContent = useUI((s) => s.openContent);
  const { attributes, listeners, setNodeRef, transform, isDragging } = useDraggable({ id: ev.id, data: ev });
  const meta = KIND_META[ev.kind];
  // Browsers fire a click right after a drag ends on the same element — ignore that one.
  const wasDragging = useRef(false);
  useEffect(() => {
    if (isDragging) {
      wasDragging.current = true;
      return;
    }
    const t = window.setTimeout(() => (wasDragging.current = false), 150);
    return () => window.clearTimeout(t);
  }, [isDragging]);
  return (
    <div
      ref={setNodeRef}
      {...attributes}
      {...listeners}
      onClick={(e) => {
        e.stopPropagation();
        if (wasDragging.current) return;
        if (ev.contentId) openContent(ev.contentId);
      }}
      style={transform ? { transform: `translate3d(${transform.x}px, ${transform.y}px, 0)`, zIndex: 50 } : undefined}
      title={`${meta.label}: ${ev.title}`}
      className={cn(
        'flex cursor-grab touch-manipulation items-center gap-1 truncate rounded-lg px-1.5 py-0.5 text-[11px] font-semibold ring-1 ring-inset transition-shadow active:cursor-grabbing',
        meta.chip,
        ev.done && 'line-through opacity-50',
        isDragging && 'shadow-lift',
        compact && 'px-1',
      )}
    >
      <span aria-hidden className="shrink-0">
        {ev.emoji}
      </span>
      <span className="truncate">{ev.title}</span>
    </div>
  );
}

function DayCell({ day, events, inMonth, selected, onSelect }: { day: Date; events: CalEvent[]; inMonth: boolean; selected: boolean; onSelect: () => void }) {
  const date = toDateStr(day);
  const { setNodeRef, isOver } = useDroppable({ id: `day:${date}` });
  const today = isToday(day);
  return (
    <div
      ref={setNodeRef}
      onClick={onSelect}
      className={cn(
        'group relative flex min-h-[88px] cursor-pointer flex-col gap-1 rounded-2xl p-1.5 transition-all sm:min-h-[118px] sm:p-2',
        inMonth ? 'bg-white/55 dark:bg-white/[0.03]' : 'bg-transparent opacity-50',
        selected && 'ring-2 ring-brand/60',
        isOver && 'scale-[1.02] bg-brand/10 ring-2 ring-brand',
        !selected && !isOver && 'hover:bg-white/90 dark:hover:bg-white/[0.06]',
      )}
    >
      <div className="flex items-center justify-between">
        <span
          className={cn(
            'grid h-7 w-7 place-items-center rounded-full text-xs font-bold',
            today ? 'bg-brand-gradient text-white shadow-glow' : 'text-stone-600 dark:text-stone-300',
          )}
        >
          {format(day, 'd')}
        </span>
        {events.length > 0 && <span className="text-[10px] font-bold text-stone-400 sm:hidden">{events.length}</span>}
      </div>
      <div className="hidden flex-col gap-1 sm:flex">
        {events.slice(0, 3).map((ev) => (
          <EventChip key={ev.id} ev={ev} />
        ))}
        {events.length > 3 && <span className="px-1 text-[10px] font-semibold text-stone-500">+{events.length - 3} more</span>}
      </div>
      <div className="flex flex-wrap gap-0.5 sm:hidden">
        {events.slice(0, 4).map((ev) => (
          <span key={ev.id} className="text-[10px]" aria-label={ev.title}>
            {ev.emoji}
          </span>
        ))}
      </div>
    </div>
  );
}

export default function Planner() {
  const contents = useContents();
  const tasks = useTasks();
  const collabs = useCollabs();
  const openQuickAdd = useUI((s) => s.openQuickAdd);
  const openContent = useUI((s) => s.openContent);
  const [cursor, setCursor] = useState(() => startOfMonth(new Date()));
  const [direction, setDirection] = useState(0);
  const [view, setView] = useState<'month' | 'agenda'>('month');
  const [selected, setSelected] = useState(todayStr());
  const [hidden, setHidden] = useState<Kind[]>([]);

  const events = useMemo(() => {
    const list: CalEvent[] = [];
    for (const c of contents) {
      if (c.shootDate) list.push({ id: `shoot:${c.id}`, kind: 'shoot', refId: c.id, date: c.shootDate, title: c.title, emoji: '🎬', contentId: c.id });
      if (c.publishDate)
        list.push({ id: `publish:${c.id}`, kind: 'publish', refId: c.id, date: c.publishDate, title: c.title, emoji: c.stage === 'published' ? '✅' : '🚀', done: c.stage === 'published', contentId: c.id });
    }
    for (const t of tasks) if (t.dueDate) list.push({ id: `task:${t.id}`, kind: 'task', refId: t.id, date: t.dueDate, title: t.title, emoji: '☑️', done: t.done, contentId: t.contentId });
    for (const d of collabs) if (d.dueDate) list.push({ id: `deal:${d.id}`, kind: 'deal', refId: d.id, date: d.dueDate, title: d.brand, emoji: COLLAB_STATUS_MAP[d.status].emoji, done: d.status === 'paid' });
    return list.filter((e) => !hidden.includes(e.kind));
  }, [contents, tasks, collabs, hidden]);

  const byDate = useMemo(() => {
    const m = new Map<string, CalEvent[]>();
    for (const e of events) m.set(e.date, [...(m.get(e.date) ?? []), e]);
    for (const list of m.values()) list.sort((a, b) => Number(!!a.done) - Number(!!b.done) || a.kind.localeCompare(b.kind));
    return m;
  }, [events]);

  const days = useMemo(
    () => eachDayOfInterval({ start: startOfWeek(cursor, { weekStartsOn: 1 }), end: endOfWeek(endOfMonth(cursor), { weekStartsOn: 1 }) }),
    [cursor],
  );

  const sensors = useSensors(
    useSensor(MouseSensor, { activationConstraint: { distance: 6 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 200, tolerance: 6 } }),
  );

  const onDragEnd = async ({ active, over }: DragEndEvent) => {
    if (!over || !String(over.id).startsWith('day:')) return;
    const date = String(over.id).slice(4);
    const ev = active.data.current as CalEvent | undefined;
    if (!ev || ev.date === date) return;
    if (ev.kind === 'shoot') await updateContent(ev.refId, { shootDate: date });
    if (ev.kind === 'publish') await updateContent(ev.refId, { publishDate: date });
    if (ev.kind === 'task') await patchRow(db.tasks, ev.refId, { dueDate: date });
    if (ev.kind === 'deal') await patchRow(db.collabs, ev.refId, { dueDate: date });
    toast.success(`${KIND_META[ev.kind].emoji} Moved to ${format(parseISO(date), 'EEE d MMM')}`, { description: ev.title });
  };

  const go = (delta: number) => {
    setDirection(delta);
    setCursor((c) => (delta > 0 ? addMonths(c, 1) : subMonths(c, 1)));
  };

  const selectedEvents = byDate.get(selected) ?? [];
  const agenda = useMemo(() => {
    const from = todayStr();
    const to = addDaysStr(45);
    const dates = [...byDate.keys()].filter((d) => d >= from && d <= to).sort();
    return dates.map((d) => ({ date: d, events: byDate.get(d) ?? [] }));
  }, [byDate]);

  return (
    <div>
      <PageHeader
        title="Planner"
        emoji="🗓️"
        subtitle="Drag shoots, publishes, tasks and brand deadlines to reschedule them"
        actions={
          <>
            <Segmented<'month' | 'agenda'>
              layoutId="planner-view"
              value={view}
              onChange={setView}
              options={[
                { value: 'month', label: 'Month', icon: <CalendarDays className="h-4 w-4" /> },
                { value: 'agenda', label: 'Agenda', icon: <List className="h-4 w-4" /> },
              ]}
            />
            <Button variant="primary" icon={<Plus className="h-4 w-4" />} onClick={() => openQuickAdd('content', { date: selected })}>
              Plan content
            </Button>
          </>
        }
      />

      <div className="mb-4 flex flex-wrap items-center gap-2">
        {(Object.keys(KIND_META) as Kind[]).map((k) => {
          const on = !hidden.includes(k);
          return (
            <button
              key={k}
              type="button"
              aria-pressed={on}
              onClick={() => setHidden((h) => (on ? [...h, k] : h.filter((x) => x !== k)))}
              className={cn('inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-semibold ring-1 ring-inset transition', on ? KIND_META[k].chip : 'text-stone-400 ring-stone-200 line-through dark:ring-white/10')}
            >
              {KIND_META[k].emoji} {KIND_META[k].label}
            </button>
          );
        })}
      </div>

      {view === 'month' ? (
        <div className="grid gap-6 xl:grid-cols-[1fr_320px]">
          <Card className="overflow-hidden p-3 sm:p-5">
            <div className="mb-4 flex items-center justify-between px-1">
              <h2 className="font-display text-2xl font-semibold tracking-tight sm:text-3xl">
                {format(cursor, 'MMMM')} <span className="text-stone-400">{format(cursor, 'yyyy')}</span>
              </h2>
              <div className="flex items-center gap-1">
                <Button variant="ghost" size="icon-sm" aria-label="Previous month" onClick={() => go(-1)}>
                  <ChevronLeft className="h-4 w-4" />
                </Button>
                <Button
                  size="sm"
                  onClick={() => {
                    setDirection(0);
                    setCursor(startOfMonth(new Date()));
                    setSelected(todayStr());
                  }}
                >
                  Today
                </Button>
                <Button variant="ghost" size="icon-sm" aria-label="Next month" onClick={() => go(1)}>
                  <ChevronRight className="h-4 w-4" />
                </Button>
              </div>
            </div>
            <div className="mb-2 grid grid-cols-7 gap-1.5 text-center text-[11px] font-bold uppercase tracking-wider text-stone-400">
              {['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((d) => (
                <span key={d}>{d}</span>
              ))}
            </div>
            <DndContext sensors={sensors} onDragEnd={(e) => void onDragEnd(e)}>
              <AnimatePresence mode="wait" initial={false} custom={direction}>
                <motion.div
                  key={format(cursor, 'yyyy-MM')}
                  initial={{ opacity: 0, x: direction * 40 }}
                  animate={{ opacity: 1, x: 0 }}
                  exit={{ opacity: 0, x: direction * -40 }}
                  transition={{ duration: 0.25 }}
                  className="grid grid-cols-7 gap-1.5"
                >
                  {days.map((day) => {
                    const ds = toDateStr(day);
                    return (
                      <DayCell key={ds} day={day} events={byDate.get(ds) ?? []} inMonth={isSameMonth(day, cursor)} selected={selected === ds} onSelect={() => setSelected(ds)} />
                    );
                  })}
                </motion.div>
              </AnimatePresence>
            </DndContext>
          </Card>

          <Card className="h-fit p-5 xl:sticky xl:top-24">
            <p className="text-xs font-bold uppercase tracking-[0.18em] text-brand">{friendlyDate(selected)}</p>
            <h3 className="mt-1 font-display text-2xl font-semibold">{format(parseISO(selected), 'EEEE, d MMMM')}</h3>
            <div className="mt-4 space-y-2">
              <AnimatePresence initial={false} mode="popLayout">
                {selectedEvents.map((ev) => (
                  <motion.button
                    key={ev.id}
                    layout
                    initial={{ opacity: 0, y: 8 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, scale: 0.95 }}
                    type="button"
                    onClick={() => ev.contentId && openContent(ev.contentId)}
                    className={cn('flex w-full items-center gap-3 rounded-2xl p-3 text-left ring-1 ring-inset transition hover:brightness-105', KIND_META[ev.kind].chip)}
                  >
                    <span className="text-xl">{ev.emoji}</span>
                    <span className="min-w-0 flex-1">
                      <span className={cn('block truncate text-sm font-semibold', ev.done && 'line-through')}>{ev.title}</span>
                      <span className="block text-[11px] font-medium opacity-75">{KIND_META[ev.kind].label}</span>
                    </span>
                  </motion.button>
                ))}
              </AnimatePresence>
              {selectedEvents.length === 0 && <p className="muted py-6 text-center text-sm">Nothing planned — a free day! 🌤️</p>}
            </div>
            <div className="mt-5 grid grid-cols-2 gap-2">
              <Button size="sm" onClick={() => openQuickAdd('content', { date: selected })} icon={<Plus className="h-3.5 w-3.5" />}>
                Content
              </Button>
              <Button size="sm" onClick={() => openQuickAdd('task', { date: selected })} icon={<Plus className="h-3.5 w-3.5" />}>
                Task
              </Button>
            </div>
          </Card>
        </div>
      ) : agenda.length === 0 ? (
        <EmptyState emoji="🗓️" title="Nothing on the horizon" description="Add shoot or publish dates to your content and they'll line up here." />
      ) : (
        <div className="space-y-4">
          {agenda.map(({ date, events: list }, i) => (
            <motion.div key={date} initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: Math.min(i * 0.04, 0.4) }}>
              <Card className="flex flex-col gap-3 p-4 sm:flex-row sm:items-start">
                <div className="w-28 shrink-0">
                  <p className="text-xs font-bold uppercase tracking-wider text-brand">{friendlyDate(date)}</p>
                  <p className="font-display text-xl font-semibold">{format(parseISO(date), 'd MMM')}</p>
                </div>
                <div className="flex flex-1 flex-wrap gap-2">
                  {list.map((ev) => (
                    <button
                      key={ev.id}
                      type="button"
                      onClick={() => ev.contentId && openContent(ev.contentId)}
                      className={cn('inline-flex items-center gap-2 rounded-xl px-3 py-2 text-sm font-semibold ring-1 ring-inset', KIND_META[ev.kind].chip, ev.done && 'line-through opacity-60')}
                    >
                      {ev.emoji} {ev.title}
                    </button>
                  ))}
                </div>
              </Card>
            </motion.div>
          ))}
        </div>
      )}
    </div>
  );
}

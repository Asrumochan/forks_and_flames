import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { Flag, Pause, Play, Plus, RotateCcw, Trash2, Wand2 } from 'lucide-react';
import { toast } from 'sonner';
import { ContentThumb, DateChip } from '../components/ui/domain';
import { AnimatedCheck, EmptyState, PageHeader, ProgressRing, Segmented } from '../components/ui/motion';
import { Card, Chip, Kbd } from '../components/ui/primitives';
import { celebrate, createTask, deleteWithUndo, toggleTask } from '../lib/actions';
import { PRIORITY_MAP, TASK_TAGS, TASK_TAG_MAP } from '../lib/constants';
import { db, patchRow } from '../lib/db';
import { useContents, useTasks } from '../lib/hooks';
import type { ContentItem, Priority, Task, TaskTag } from '../lib/types';
import { addDaysStr, cn, friendlyDate, todayStr } from '../lib/utils';
import { useUI } from '../store/ui';

type Filter = 'today' | 'upcoming' | 'all' | 'done';

const WEEKDAYS = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];

function resolveDue(token: string): string {
  const t = token.toLowerCase();
  if (t === 'today' || t === 'tod') return todayStr();
  if (t === 'tomorrow' || t === 'tmr') return addDaysStr(1);
  if (/^\d{4}-\d{2}-\d{2}$/.test(t)) return t;
  const target = WEEKDAYS.indexOf(t.slice(0, 3));
  const diff = (target - new Date().getDay() + 7) % 7;
  return addDaysStr(diff);
}

/** "Edit biryani reel !high #edit @fri" → title + priority + tag + due date */
function parseQuick(input: string) {
  let priority = 'medium' as Priority;
  let tag = undefined as TaskTag | undefined;
  let due = undefined as string | undefined;
  let title = input.replace(/(^|\s)!(high|h|medium|med|m|low|l)\b/i, (_m, s: string, p: string) => {
    const c = p[0].toLowerCase();
    priority = c === 'h' ? 'high' : c === 'l' ? 'low' : 'medium';
    return s;
  });
  title = title.replace(/(^|\s)#([a-z]+)/i, (m, s: string, t: string) => {
    const hit = TASK_TAGS.find((x) => x.id === t.toLowerCase() || x.label.toLowerCase() === t.toLowerCase());
    if (!hit) return m;
    tag = hit.id;
    return s;
  });
  title = title.replace(/(^|\s)@(today|tod|tomorrow|tmr|mon\w*|tue\w*|wed\w*|thu\w*|fri\w*|sat\w*|sun\w*|\d{4}-\d{2}-\d{2})\b/i, (_m, s: string, d: string) => {
    due = resolveDue(d);
    return s;
  });
  return { title: title.replace(/\s+/g, ' ').trim(), priority, tag, due };
}

const NEXT_PRIORITY: Record<Priority, Priority> = { low: 'medium', medium: 'high', high: 'low' };

function TaskRow({ task, content }: { task: Task; content?: ContentItem }) {
  const openContent = useUI((s) => s.openContent);
  const tag = task.tag ? TASK_TAG_MAP[task.tag] : undefined;
  const p = PRIORITY_MAP[task.priority];
  return (
    <motion.li
      layout
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, x: 40, transition: { duration: 0.2 } }}
      className="group flex items-center gap-3 rounded-2xl px-3 py-2.5 transition-colors hover:bg-white/80 dark:hover:bg-white/[0.04]"
    >
      <AnimatedCheck checked={task.done} label={task.title} onToggle={(el) => void toggleTask(task, el)} />
      <div className="min-w-0 flex-1">
        <p className={cn('truncate text-sm font-medium transition-all', task.done && 'text-stone-400 line-through decoration-brand/60 decoration-2')}>{task.title}</p>
        <div className="mt-1 flex flex-wrap items-center gap-1.5">
          {tag && (
            <span className="rounded-full bg-stone-900/[0.05] px-2 py-0.5 text-[11px] font-semibold text-stone-600 dark:bg-white/[0.07] dark:text-stone-300">
              {tag.emoji} {tag.label}
            </span>
          )}
          <DateChip date={task.dueDate} done={task.done} />
          {content && (
            <button
              type="button"
              onClick={() => openContent(content.id)}
              className="inline-flex max-w-[220px] items-center gap-1 truncate rounded-full bg-brand/10 px-2 py-0.5 text-[11px] font-semibold text-stone-700 transition hover:bg-brand/20 dark:text-stone-200"
            >
              {content.emoji} <span className="truncate">{content.title}</span>
            </button>
          )}
        </div>
      </div>
      <button
        type="button"
        title={`Priority: ${p.label} (click to change)`}
        onClick={() => void patchRow(db.tasks, task.id, { priority: NEXT_PRIORITY[task.priority] })}
        className={cn('inline-flex items-center gap-1 rounded-full px-2 py-1 text-[11px] font-semibold ring-1 ring-inset transition', p.chip)}
      >
        <Flag className="h-3 w-3" /> <span className="hidden sm:inline">{p.label}</span>
      </button>
      <button
        type="button"
        aria-label={`Delete ${task.title}`}
        onClick={() => void deleteWithUndo(db.tasks, task, 'task')}
        className="rounded-lg p-1.5 text-stone-400 opacity-0 transition hover:bg-rose-500/10 hover:text-rose-600 group-hover:opacity-100 focus:opacity-100"
      >
        <Trash2 className="h-4 w-4" />
      </button>
    </motion.li>
  );
}

function Section({ title, emoji, tasks, contentMap, tone }: { title: string; emoji: string; tasks: Task[]; contentMap: Map<string, ContentItem>; tone?: string }) {
  if (!tasks.length) return null;
  return (
    <section>
      <h3 className={cn('mb-1 flex items-center gap-2 px-3 text-xs font-bold uppercase tracking-[0.16em] text-stone-500', tone)}>
        <span>{emoji}</span> {title} <span className="font-semibold opacity-70">· {tasks.length}</span>
      </h3>
      <ul>
        <AnimatePresence initial={false}>
          {tasks.map((t) => (
            <TaskRow key={t.id} task={t} content={t.contentId ? contentMap.get(t.contentId) : undefined} />
          ))}
        </AnimatePresence>
      </ul>
    </section>
  );
}

function FocusTimer() {
  const DUR = { focus: 25 * 60, break: 5 * 60 };
  const [mode, setMode] = useState<'focus' | 'break'>('focus');
  const [left, setLeft] = useState(DUR.focus);
  const [running, setRunning] = useState(false);
  const endAt = useRef(0);

  useEffect(() => {
    if (!running) return;
    endAt.current = Date.now() + left * 1000;
    const t = window.setInterval(() => setLeft(Math.max(0, Math.round((endAt.current - Date.now()) / 1000))), 250);
    return () => window.clearInterval(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [running]);

  useEffect(() => {
    if (left > 0 || !running) return;
    setRunning(false);
    celebrate();
    toast.success(mode === 'focus' ? 'Focus session done — take a chai break ☕' : 'Break over — back to creating 🎬');
    const next = mode === 'focus' ? 'break' : 'focus';
    setMode(next);
    setLeft(DUR[next]);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [left, running, mode]);

  const total = DUR[mode];
  const mm = String(Math.floor(left / 60)).padStart(2, '0');
  const ss = String(left % 60).padStart(2, '0');

  return (
    <Card className="p-5">
      <div className="flex items-center justify-between">
        <p className="text-[15px] font-bold">Focus timer</p>
        <Segmented<'focus' | 'break'>
          size="sm"
          layoutId="timer-mode"
          value={mode}
          onChange={(m) => {
            setRunning(false);
            setMode(m);
            setLeft(DUR[m]);
          }}
          options={[
            { value: 'focus', label: '🎬 Focus' },
            { value: 'break', label: '☕ Break' },
          ]}
        />
      </div>
      <div className="mt-5 flex flex-col items-center">
        <ProgressRing value={1 - left / total} size={170} stroke={12} label={`${mm}:${ss} remaining`}>
          <div className="text-center">
            <p className="tabular text-4xl font-semibold tracking-tight">
              {mm}:{ss}
            </p>
            <p className="muted text-xs font-semibold uppercase tracking-wider">{mode === 'focus' ? 'deep work' : 'recharge'}</p>
          </div>
        </ProgressRing>
        <div className="mt-5 flex items-center gap-2">
          <motion.button
            whileTap={{ scale: 0.92 }}
            type="button"
            onClick={() => setRunning((r) => !r)}
            className="inline-flex h-11 items-center gap-2 rounded-2xl bg-brand-gradient px-6 text-sm font-semibold text-white shadow-glow"
          >
            {running ? <Pause className="h-4 w-4 fill-white" /> : <Play className="h-4 w-4 fill-white" />}
            {running ? 'Pause' : 'Start'}
          </motion.button>
          <button
            type="button"
            aria-label="Reset timer"
            onClick={() => {
              setRunning(false);
              setLeft(DUR[mode]);
            }}
            className="grid h-11 w-11 place-items-center rounded-2xl bg-stone-900/[0.05] transition hover:bg-stone-900/10 dark:bg-white/[0.06] dark:hover:bg-white/10"
          >
            <RotateCcw className="h-4 w-4" />
          </button>
        </div>
        <p className="muted mt-3 text-center text-xs">Perfect for editing sprints — 25 minutes on, 5 off.</p>
      </div>
    </Card>
  );
}

export default function Tasks() {
  const tasks = useTasks();
  const contents = useContents();
  const [input, setInput] = useState('');
  const [filter, setFilter] = useState<Filter>('today');
  const [tagFilter, setTagFilter] = useState<TaskTag | 'all'>('all');
  const contentMap = useMemo(() => new Map(contents.map((c) => [c.id, c])), [contents]);
  const today = todayStr();
  const parsed = parseQuick(input);

  const add = async (e: FormEvent) => {
    e.preventDefault();
    if (!parsed.title) return;
    await createTask({ title: parsed.title, priority: parsed.priority, tag: parsed.tag, dueDate: parsed.due ?? (filter === 'today' ? today : undefined) });
    setInput('');
    toast.success('Task added ✅');
  };

  const scoped = tasks.filter((t) => tagFilter === 'all' || t.tag === tagFilter);
  const byPriority = (a: Task, b: Task) => {
    const rank: Record<Priority, number> = { high: 0, medium: 1, low: 2 };
    return rank[a.priority] - rank[b.priority] || a.order - b.order;
  };
  const open = scoped.filter((t) => !t.done);
  const overdue = open.filter((t) => t.dueDate && t.dueDate < today).sort(byPriority);
  const dueToday = open.filter((t) => t.dueDate === today).sort(byPriority);
  const upcoming = open.filter((t) => t.dueDate && t.dueDate > today).sort((a, b) => (a.dueDate ?? '').localeCompare(b.dueDate ?? '') || byPriority(a, b));
  const someday = open.filter((t) => !t.dueDate).sort(byPriority);
  const done = scoped.filter((t) => t.done).sort((a, b) => (b.completedAt ?? '').localeCompare(a.completedAt ?? ''));

  const todayAll = tasks.filter((t) => t.dueDate === today || (t.done && t.completedAt?.slice(0, 10) === today));
  const todayDone = todayAll.filter((t) => t.done).length;
  const ratio = todayAll.length ? todayDone / todayAll.length : 0;

  const groupedUpcoming = useMemo(() => {
    const m = new Map<string, Task[]>();
    for (const t of upcoming) m.set(t.dueDate as string, [...(m.get(t.dueDate as string) ?? []), t]);
    return [...m.entries()];
  }, [upcoming]);

  const empty =
    (filter === 'today' && !overdue.length && !dueToday.length) ||
    (filter === 'upcoming' && !upcoming.length) ||
    (filter === 'all' && !open.length) ||
    (filter === 'done' && !done.length);

  return (
    <div>
      <PageHeader title="Tasks" emoji="✅" subtitle="Small steps, delicious results — every completed task throws confetti." />
      <div className="grid gap-6 lg:grid-cols-[1fr_340px]">
        <div className="space-y-5">
          <Card className="p-4">
            <form onSubmit={add} className="flex items-center gap-2">
              <div className="relative flex-1">
                <Wand2 className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-brand" />
                <input
                  value={input}
                  onChange={(e) => setInput(e.target.value)}
                  placeholder="Add a task…  try: Edit biryani reel !high #edit @fri"
                  className="input-base py-3 pl-10 text-[15px]"
                />
              </div>
              <button type="submit" aria-label="Add task" className="grid h-12 w-12 shrink-0 place-items-center rounded-2xl bg-brand-gradient text-white shadow-glow transition active:scale-95">
                <Plus className="h-5 w-5" />
              </button>
            </form>
            <AnimatePresence>
              {input.trim() && (
                <motion.div initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: 'auto' }} exit={{ opacity: 0, height: 0 }} className="overflow-hidden">
                  <div className="flex flex-wrap items-center gap-1.5 px-1 pt-3 text-xs">
                    <span className="muted">Will add:</span>
                    <span className="font-semibold">{parsed.title || '…'}</span>
                    <span className={cn('rounded-full px-2 py-0.5 font-semibold ring-1 ring-inset', PRIORITY_MAP[parsed.priority].chip)}>{PRIORITY_MAP[parsed.priority].label}</span>
                    {parsed.tag && <span className="rounded-full bg-stone-900/5 px-2 py-0.5 font-semibold dark:bg-white/10">{TASK_TAG_MAP[parsed.tag].emoji} {TASK_TAG_MAP[parsed.tag].label}</span>}
                    {(parsed.due || filter === 'today') && <span className="rounded-full bg-brand/10 px-2 py-0.5 font-semibold">📅 {friendlyDate(parsed.due ?? today)}</span>}
                  </div>
                </motion.div>
              )}
            </AnimatePresence>
            <p className="muted mt-3 hidden px-1 text-[11px] sm:block">
              Shortcuts: <Kbd>!high</Kbd> <Kbd>!low</Kbd> priority · <Kbd>#shoot</Kbd> <Kbd>#edit</Kbd> <Kbd>#upload</Kbd> type · <Kbd>@today</Kbd> <Kbd>@tomorrow</Kbd> <Kbd>@fri</Kbd> due date
            </p>
          </Card>

          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <Segmented<Filter>
              layoutId="task-filter"
              value={filter}
              onChange={setFilter}
              options={[
                { value: 'today', label: `Today${overdue.length + dueToday.length ? ` · ${overdue.length + dueToday.length}` : ''}` },
                { value: 'upcoming', label: 'Upcoming' },
                { value: 'all', label: 'All open' },
                { value: 'done', label: 'Done' },
              ]}
            />
            <div className="scrollbar-none flex gap-1.5 overflow-x-auto">
              <Chip active={tagFilter === 'all'} onClick={() => setTagFilter('all')}>
                All
              </Chip>
              {TASK_TAGS.map((t) => (
                <Chip key={t.id} active={tagFilter === t.id} onClick={() => setTagFilter(t.id)} title={t.label}>
                  {t.emoji}
                  <span className="hidden xl:inline">{t.label}</span>
                </Chip>
              ))}
            </div>
          </div>

          <Card className="space-y-5 p-3 sm:p-4">
            {empty ? (
              <EmptyState
                emoji={filter === 'done' ? '🌱' : '🧁'}
                title={filter === 'done' ? 'Nothing completed yet' : 'All clear!'}
                description={filter === 'done' ? 'Tick something off — it feels great (and there is confetti).' : 'No tasks here. Add one above or enjoy the calm.'}
              />
            ) : filter === 'today' ? (
              <>
                <Section title="Overdue" emoji="⚠️" tasks={overdue} contentMap={contentMap} tone="text-rose-600 dark:text-rose-400" />
                <Section title="Today" emoji="☀️" tasks={dueToday} contentMap={contentMap} />
              </>
            ) : filter === 'upcoming' ? (
              groupedUpcoming.map(([date, list]) => <Section key={date} title={friendlyDate(date)} emoji="📅" tasks={list} contentMap={contentMap} />)
            ) : filter === 'all' ? (
              <>
                <Section title="Overdue" emoji="⚠️" tasks={overdue} contentMap={contentMap} tone="text-rose-600 dark:text-rose-400" />
                <Section title="Today" emoji="☀️" tasks={dueToday} contentMap={contentMap} />
                <Section title="Upcoming" emoji="📅" tasks={upcoming} contentMap={contentMap} />
                <Section title="Someday" emoji="🌈" tasks={someday} contentMap={contentMap} />
              </>
            ) : (
              <Section title="Completed" emoji="🎉" tasks={done} contentMap={contentMap} />
            )}
          </Card>
        </div>

        <div className="space-y-6">
          <Card className="p-5">
            <div className="flex items-center gap-4">
              <ProgressRing value={ratio} size={96} stroke={10} label={`${todayDone} of ${todayAll.length} done today`}>
                <span className="text-xl font-bold">{Math.round(ratio * 100)}%</span>
              </ProgressRing>
              <div>
                <p className="text-sm font-semibold text-stone-500 dark:text-stone-400">Today’s progress</p>
                <p className="font-display text-2xl font-semibold">
                  {todayDone}/{todayAll.length} done
                </p>
                <p className="muted text-xs">
                  {ratio === 1 && todayAll.length ? 'Chef’s kiss! Everything done 👩‍🍳' : ratio >= 0.5 ? 'Over halfway — keep simmering 🍲' : 'Warming up the pan 🔥'}
                </p>
              </div>
            </div>
            <div className="mt-5 space-y-2">
              {TASK_TAGS.map((t) => {
                const all = tasks.filter((x) => x.tag === t.id);
                if (!all.length) return null;
                const d = all.filter((x) => x.done).length;
                return (
                  <div key={t.id} className="flex items-center gap-3 text-xs">
                    <span className="w-24 shrink-0 font-semibold">
                      {t.emoji} {t.label}
                    </span>
                    <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-brand/[0.12]">
                      <motion.div className="h-full rounded-full bg-brand-gradient" initial={{ width: 0 }} animate={{ width: `${(d / all.length) * 100}%` }} />
                    </div>
                    <span className="tabular w-10 text-right text-stone-500">
                      {d}/{all.length}
                    </span>
                  </div>
                );
              })}
            </div>
          </Card>
          <FocusTimer />
          {contents.filter((c) => c.stage === 'shoot').length > 0 && (
            <Card className="p-5">
              <p className="text-[15px] font-bold">🎬 Upcoming shoots</p>
              <div className="mt-3 space-y-2">
                {contents
                  .filter((c) => c.stage === 'shoot')
                  .slice(0, 3)
                  .map((c) => (
                    <div key={c.id} className="flex items-center gap-3">
                      <ContentThumb emoji={c.emoji} category={c.category} size="sm" />
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-semibold">{c.title}</p>
                        <p className="muted text-xs">{c.shots.filter((s) => s.done).length}/{c.shots.length} shots planned done</p>
                      </div>
                      <DateChip date={c.shootDate} />
                    </div>
                  ))}
              </div>
            </Card>
          )}
        </div>
      </div>
    </div>
  );
}

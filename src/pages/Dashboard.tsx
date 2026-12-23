import { useMemo } from 'react';
import { Link } from 'react-router-dom';
import { useLiveQuery } from 'dexie-react-hooks';
import { AnimatePresence, motion } from 'framer-motion';
import { ArrowRight, Eye, Lightbulb, ListTodo, Plus, Sparkles, Zap } from 'lucide-react';
import { format, parseISO, subDays } from 'date-fns';
import { changeRatio, StatTile } from '../components/charts/StatTile';
import { DateChip } from '../components/ui/domain';
import { AnimatedCheck, fadeUp, ProgressBar, ProgressRing, stagger } from '../components/ui/motion';
import { Button, Card, CardHeader } from '../components/ui/primitives';
import { toggleTask } from '../lib/actions';
import { dailySeries, groupPairs, totalsBetween } from '../lib/analytics';
import { COLLAB_STATUS_MAP, STAGES } from '../lib/constants';
import { db } from '../lib/db';
import { useCollabs, useContents, useMetrics, useSettings, useTasks } from '../lib/hooks';
import type { Activity } from '../lib/types';
import { addDaysStr, cn, daysUntil, formatCount, friendlyDate, greeting, toDateStr, todayStr } from '../lib/utils';
import { useUI } from '../store/ui';

export default function Dashboard() {
  const settings = useSettings();
  const contents = useContents();
  const tasks = useTasks();
  const metrics = useMetrics();
  const collabs = useCollabs();
  const activity = useLiveQuery(() => db.activity.orderBy('createdAt').reverse().limit(60).toArray(), [], [] as Activity[]);
  const openContent = useUI((s) => s.openContent);
  const openQuickAdd = useUI((s) => s.openQuickAdd);
  const today = todayStr();

  // ───────── KPIs ─────────
  const pairs = useMemo(() => groupPairs(metrics), [metrics]);
  const kpi = useMemo(() => {
    const cur = totalsBetween(pairs, addDaysStr(-30), today);
    const prev = totalsBetween(pairs, addDaysStr(-60), addDaysStr(-30));
    const trend = dailySeries(pairs, 14).map((p) => p.views);
    return { cur, prev, trend };
  }, [pairs, today]);

  const inProduction = contents.filter((c) => ['script', 'shoot', 'edit', 'ready'].includes(c.stage)).length;
  const doneIn = (from: number, to: number) =>
    tasks.filter((t) => t.done && t.completedAt && t.completedAt.slice(0, 10) > addDaysStr(-from) && t.completedAt.slice(0, 10) <= addDaysStr(-to)).length;
  const doneThisWeek = doneIn(7, 0);
  const doneLastWeek = doneIn(14, 7);
  const taskTrend = Array.from({ length: 14 }, (_, i) => {
    const day = addDaysStr(i - 13);
    return tasks.filter((t) => t.completedAt?.slice(0, 10) === day).length;
  });

  // ───────── Lists ─────────
  const todayTasks = tasks
    .filter((t) => !t.done && t.dueDate && t.dueDate <= today)
    .sort((a, b) => (a.dueDate ?? '').localeCompare(b.dueDate ?? '') || (b.priority === 'high' ? 1 : 0) - (a.priority === 'high' ? 1 : 0));

  const upNext = useMemo(() => {
    const events: { key: string; date: string; emoji: string; label: string; title: string; contentId?: string }[] = [];
    for (const c of contents) {
      if (c.shootDate && (daysUntil(c.shootDate) ?? -1) >= 0 && (daysUntil(c.shootDate) ?? 99) <= 10)
        events.push({ key: `s${c.id}`, date: c.shootDate, emoji: '🎬', label: 'Shoot', title: c.title, contentId: c.id });
      if (c.stage !== 'published' && c.publishDate && (daysUntil(c.publishDate) ?? -1) >= 0 && (daysUntil(c.publishDate) ?? 99) <= 10)
        events.push({ key: `p${c.id}`, date: c.publishDate, emoji: '🚀', label: 'Publish', title: c.title, contentId: c.id });
    }
    for (const d of collabs) {
      if (d.dueDate && d.status !== 'paid' && (daysUntil(d.dueDate) ?? -1) >= 0 && (daysUntil(d.dueDate) ?? 99) <= 10)
        events.push({ key: `c${d.id}`, date: d.dueDate, emoji: COLLAB_STATUS_MAP[d.status].emoji, label: 'Brand deal', title: d.brand });
    }
    return events.sort((a, b) => a.date.localeCompare(b.date)).slice(0, 7);
  }, [contents, collabs]);

  // ───────── Streak & goal ─────────
  const streak = useMemo(() => {
    const days = new Set(activity.filter((a) => a.kind !== 'other').map((a) => toDateStr(parseISO(a.createdAt))));
    let n = 0;
    let cursor = new Date();
    if (!days.has(toDateStr(cursor))) cursor = subDays(cursor, 1);
    while (days.has(toDateStr(cursor))) {
      n++;
      cursor = subDays(cursor, 1);
    }
    return n;
  }, [activity]);

  const weekStart = addDaysStr(-((new Date().getDay() + 6) % 7));
  const publishedThisWeek = contents.filter((c) => c.stage === 'published' && (c.publishedAt?.slice(0, 10) ?? c.publishDate ?? '') >= weekStart).length;
  const goal = Math.max(1, settings.weeklyGoal);

  return (
    <motion.div variants={stagger} initial="hidden" animate="show" className="space-y-6">
      {/* ───────── Hero ───────── */}
      <div className="grid gap-6 xl:grid-cols-3">
        <motion.section variants={fadeUp} className="glass relative overflow-hidden rounded-[1.75rem] p-5 sm:p-8 xl:col-span-2">
          <div className="relative max-w-xl">
            <p className="text-sm font-semibold uppercase tracking-[0.18em] text-brand">{format(new Date(), 'EEEE · d MMMM')}</p>
            <h1 className="mt-2 font-display text-3xl font-semibold leading-[1.05] tracking-tight sm:text-5xl">
              {greeting()}, <span className="text-gradient">{settings.creatorName}</span>
            </h1>
            <p className="muted mt-3 text-[15px]">
              {todayTasks.length ? (
                <>
                  <b className="text-stone-800 dark:text-stone-100">{todayTasks.length}</b> task{todayTasks.length === 1 ? '' : 's'} on today’s menu
                </>
              ) : (
                <>Your plate is clear today</>
              )}
              {upNext[0] && (
                <>
                  {' '}· next up: {upNext[0].emoji} <b className="text-stone-800 dark:text-stone-100">{upNext[0].title}</b> {friendlyDate(upNext[0].date).toLowerCase()}
                </>
              )}
            </p>
            <div className="mt-6 flex flex-wrap gap-2">
              <Button variant="primary" icon={<Plus className="h-4 w-4" />} onClick={() => openQuickAdd('content')}>
                New content
              </Button>
              <Button icon={<ListTodo className="h-4 w-4" />} onClick={() => openQuickAdd('task')}>
                Add task
              </Button>
              <Button icon={<Lightbulb className="h-4 w-4" />} onClick={() => openQuickAdd('idea')}>
                Capture idea
              </Button>
            </div>
          </div>
        </motion.section>

        <motion.section variants={fadeUp} className="glass flex flex-col gap-5 rounded-[2rem] p-6">
          <div className="flex items-center gap-5">
            <ProgressRing value={publishedThisWeek / goal} size={104} stroke={10} label={`${publishedThisWeek} of ${goal} posts this week`}>
              <div className="text-center leading-none">
                <span className="text-2xl font-bold">{publishedThisWeek}</span>
                <span className="muted text-sm">/{goal}</span>
                <span className="muted mt-1 block text-[10px] font-semibold uppercase tracking-wider">posts</span>
              </div>
            </ProgressRing>
            <div>
              <p className="text-sm font-semibold text-stone-500 dark:text-stone-400">Weekly goal</p>
              <p className="mt-1 font-display text-2xl font-semibold leading-tight">
                {publishedThisWeek >= goal ? 'Goal smashed! 🎉' : `${goal - publishedThisWeek} to go`}
              </p>
              <p className="muted mt-1 text-xs">Change your goal in Settings</p>
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="rounded-2xl bg-gradient-to-br from-orange-400/15 to-rose-400/10 p-4 ring-1 ring-orange-400/20">
              <p className="text-2xl">🔥</p>
              <p className="mt-1 text-2xl font-bold">{streak} day{streak === 1 ? '' : 's'}</p>
              <p className="muted text-xs">creating streak</p>
            </div>
            <div className="rounded-2xl bg-gradient-to-br from-sky-400/15 to-teal-400/10 p-4 ring-1 ring-sky-400/20">
              <p className="text-2xl">🎬</p>
              <p className="mt-1 text-2xl font-bold">{inProduction}</p>
              <p className="muted text-xs">in production</p>
            </div>
          </div>
        </motion.section>
      </div>

      {/* ───────── KPI row ───────── */}
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <motion.div variants={fadeUp}>
          <StatTile
            label="Views · last 30 days"
            value={kpi.cur.views}
            format={formatCount}
            delta={changeRatio(kpi.cur.views, kpi.prev.views)}
            deltaLabel="vs prior 30 days"
            trend={kpi.trend}
            icon={<Eye className="h-4 w-4" />}
          />
        </motion.div>
        <motion.div variants={fadeUp}>
          <StatTile
            label="Engagement rate · 30 days"
            value={kpi.cur.rate * 100}
            format={(n) => `${n.toFixed(1)}%`}
            delta={changeRatio(kpi.cur.rate, kpi.prev.rate)}
            deltaLabel="vs prior 30 days"
            icon={<Zap className="h-4 w-4" />}
          />
        </motion.div>
        <motion.div variants={fadeUp}>
          <StatTile
            label="Interactions · 30 days"
            value={kpi.cur.interactions}
            format={formatCount}
            delta={changeRatio(kpi.cur.interactions, kpi.prev.interactions)}
            deltaLabel="vs prior 30 days"
            icon={<Sparkles className="h-4 w-4" />}
          />
        </motion.div>
        <motion.div variants={fadeUp}>
          <StatTile
            label="Tasks done · this week"
            value={doneThisWeek}
            format={(n) => Math.round(n).toString()}
            delta={changeRatio(doneThisWeek, doneLastWeek)}
            deltaLabel="vs last week"
            trend={taskTrend}
            icon={<ListTodo className="h-4 w-4" />}
          />
        </motion.div>
      </div>

      {/* ───────── Pipeline at a glance ───────── */}
      <motion.div variants={fadeUp}>
        <Card className="p-5">
          <div className="mb-4 flex items-center justify-between">
            <div>
              <h3 className="text-[15px] font-bold">Pipeline at a glance</h3>
              <p className="muted text-xs">{contents.length} pieces of content across every stage</p>
            </div>
            <Link to="/pipeline" className="inline-flex items-center gap-1 text-sm font-semibold text-brand hover:underline">
              Open board <ArrowRight className="h-4 w-4" />
            </Link>
          </div>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
            {STAGES.map((s) => {
              const count = contents.filter((c) => c.stage === s.id).length;
              const max = Math.max(1, ...STAGES.map((x) => contents.filter((c) => c.stage === x.id).length));
              return (
                <Link
                  key={s.id}
                  to="/pipeline"
                  className="group rounded-2xl bg-white/60 p-4 ring-1 ring-stone-200/60 transition-all hover:-translate-y-0.5 hover:bg-white hover:shadow-soft dark:bg-white/[0.03] dark:ring-white/[0.06] dark:hover:bg-white/[0.06]"
                >
                  <div className="flex items-center justify-between">
                    <span className="text-xl transition-transform group-hover:scale-125">{s.emoji}</span>
                    <span className="text-2xl font-bold">{count}</span>
                  </div>
                  <p className="mt-2 text-xs font-semibold text-stone-600 dark:text-stone-300">{s.label}</p>
                  <ProgressBar value={(count / max) * 100} className="mt-2 h-1" label={`${s.label}: ${count}`} />
                </Link>
              );
            })}
          </div>
        </Card>
      </motion.div>

      {/* ───────── Up next + Today ───────── */}
      <div className="grid gap-6 lg:grid-cols-2">
        <motion.div variants={fadeUp}>
          <Card className="h-full pb-4">
            <CardHeader title="Up next" subtitle="Shoots, publishes & brand deadlines — next 10 days" icon={<span>📆</span>} action={<Link to="/planner" className="text-xs font-semibold text-brand hover:underline">Planner →</Link>} />
            <ol className="relative mt-4 space-y-1 px-5">
              {upNext.length === 0 && <p className="muted py-6 text-center text-sm">Nothing scheduled. A perfect time to plan something tasty 🍲</p>}
              {upNext.map((e, i) => (
                <motion.li
                  key={e.key}
                  initial={{ opacity: 0, x: -10 }}
                  animate={{ opacity: 1, x: 0 }}
                  transition={{ delay: 0.1 + i * 0.05 }}
                  onClick={() => e.contentId && openContent(e.contentId)}
                  className={cn('flex items-center gap-3 rounded-2xl px-3 py-2.5', e.contentId && 'cursor-pointer transition-colors hover:bg-stone-900/[0.03] dark:hover:bg-white/[0.04]')}
                >
                  <div className="w-12 shrink-0 text-center">
                    <p className="text-[10px] font-bold uppercase tracking-wider text-brand">{format(parseISO(e.date), 'EEE')}</p>
                    <p className="text-xl font-bold leading-none">{format(parseISO(e.date), 'd')}</p>
                  </div>
                  <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-brand/10 text-lg">{e.emoji}</span>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-semibold">{e.title}</p>
                    <p className="muted text-xs">
                      {e.label} · {friendlyDate(e.date)}
                    </p>
                  </div>
                </motion.li>
              ))}
            </ol>
          </Card>
        </motion.div>

        <motion.div variants={fadeUp}>
          <Card className="h-full pb-4">
            <CardHeader
              title="Today’s menu"
              subtitle={todayTasks.length ? `${todayTasks.length} due today or overdue` : 'All caught up'}
              icon={<span>✅</span>}
              action={<Link to="/tasks" className="text-xs font-semibold text-brand hover:underline">All tasks →</Link>}
            />
            <ul className="mt-4 space-y-1 px-5">
              <AnimatePresence initial={false}>
                {todayTasks.slice(0, 7).map((t) => (
                  <motion.li
                    key={t.id}
                    layout
                    initial={{ opacity: 0, y: 6 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, x: 30 }}
                    className="flex items-center gap-3 rounded-2xl px-3 py-2.5 hover:bg-stone-900/[0.03] dark:hover:bg-white/[0.04]"
                  >
                    <AnimatedCheck checked={t.done} label={t.title} onToggle={(el) => void toggleTask(t, el)} />
                    <span className="flex-1 truncate text-sm font-medium">{t.title}</span>
                    <DateChip date={t.dueDate} />
                  </motion.li>
                ))}
              </AnimatePresence>
              {todayTasks.length === 0 && (
                <div className="py-6 text-center">
                  <p className="text-4xl">🧁</p>
                  <p className="muted mt-2 text-sm">Nothing due — treat yourself (or batch-film a reel).</p>
                </div>
              )}
            </ul>
          </Card>
        </motion.div>
      </div>
    </motion.div>
  );
}

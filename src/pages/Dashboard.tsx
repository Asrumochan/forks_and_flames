import { useMemo } from 'react';
import { Link } from 'react-router-dom';
import { useLiveQuery } from 'dexie-react-hooks';
import { AnimatePresence, motion } from 'framer-motion';
import { ArrowRight, Clapperboard, Eye, Lightbulb, ListTodo, Lock, MonitorPlay, Plus, Sparkles, Zap } from 'lucide-react';
import { format, getDayOfYear, parseISO, subDays } from 'date-fns';
import { changeRatio, StatTile } from '../components/charts/StatTile';
import { DateChip, PlatformIcon, UploadStateChip, ContentThumb } from '../components/ui/domain';
import { AnimatedCheck, fadeUp, ProgressBar, ProgressRing, stagger } from '../components/ui/motion';
import { Button, Card, CardHeader } from '../components/ui/primitives';
import { toggleTask } from '../lib/actions';
import { dailySeries, groupPairs, latestSnapshots, perContent, sumTotals, totalsBetween } from '../lib/analytics';
import { COLLAB_STATUS_MAP, EDIT_STEP_MAP, QUOTES, STAGES } from '../lib/constants';
import { db } from '../lib/db';
import { useAudio, useCollabs, useContents, useMetrics, useScripts, useSettings, useTasks, useTrips } from '../lib/hooks';
import type { Activity } from '../lib/types';
import { addDaysStr, cn, daysUntil, formatCount, friendlyDate, greeting, pct, timeAgo, toDateStr, todayStr } from '../lib/utils';
import { useUI } from '../store/ui';

export default function Dashboard() {
  const settings = useSettings();
  const contents = useContents();
  const tasks = useTasks();
  const metrics = useMetrics();
  const scripts = useScripts();
  const collabs = useCollabs();
  const trips = useTrips();
  const audio = useAudio();
  const activity = useLiveQuery(() => db.activity.orderBy('createdAt').reverse().limit(60).toArray(), [], [] as Activity[]);
  const openContent = useUI((s) => s.openContent);
  const openQuickAdd = useUI((s) => s.openQuickAdd);
  const openTeleprompter = useUI((s) => s.openTeleprompter);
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

  const editing = contents.filter((c) => c.stage === 'edit').sort((a, b) => (a.publishDate ?? '9').localeCompare(b.publishDate ?? '9'));
  const uploads = contents
    .filter((c) => c.stage === 'ready' || (c.stage === 'published' && (c.publishedAt ?? '') >= subDays(new Date(), 14).toISOString()))
    .slice(0, 5);
  const perf = useMemo(() => perContent(contents, latestSnapshots(metrics)), [contents, metrics]);
  const top = perf[0];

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

  const lifetime = sumTotals(latestSnapshots(metrics));
  const achievements = [
    { emoji: '🎬', label: 'First upload', done: contents.some((c) => c.stage === 'published') },
    { emoji: '🔥', label: '3-day streak', done: streak >= 3 },
    { emoji: '✅', label: '10 tasks done', done: tasks.filter((t) => t.done).length >= 10 },
    { emoji: '✍️', label: 'Wordsmith', done: scripts.length >= 3 },
    { emoji: '🌍', label: 'Globetrotter', done: trips.length >= 2 },
    { emoji: '💯', label: '100K views', done: lifetime.views >= 100000 },
    { emoji: '💰', label: 'Paid creator', done: collabs.some((c) => c.status === 'paid') },
    { emoji: '🎧', label: 'Sound curator', done: audio.length >= 5 },
  ];

  const quote = QUOTES[getDayOfYear(new Date()) % QUOTES.length];
  const latestScript = scripts[0];

  return (
    <motion.div variants={stagger} initial="hidden" animate="show" className="space-y-6">
      {/* ───────── Hero ───────── */}
      <div className="grid gap-6 xl:grid-cols-3">
        <motion.section variants={fadeUp} className="glass relative overflow-hidden rounded-[2rem] p-6 sm:p-8 xl:col-span-2">
          <div aria-hidden className="pointer-events-none absolute -right-4 top-4 hidden select-none sm:block">
            {['🍜', '✈️', '📸', '🌶️', '🏝️'].map((e, i) => (
              <span
                key={e}
                className="absolute animate-float text-5xl opacity-80"
                style={{ right: [20, 120, 60, 170, 0][i], top: [0, 40, 110, 150, 190][i], animationDelay: `${i * -0.9}s` }}
              >
                {e}
              </span>
            ))}
          </div>
          <div className="relative max-w-xl">
            <p className="text-sm font-semibold uppercase tracking-[0.18em] text-brand">{format(new Date(), 'EEEE · d MMMM')}</p>
            <h1 className="mt-2 font-display text-4xl font-semibold leading-[1.05] tracking-tight sm:text-5xl">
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
            <blockquote className="mt-5 border-l-4 border-brand/40 pl-4 font-hand text-2xl leading-snug text-stone-600 dark:text-stone-300">“{quote}”</blockquote>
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
              {latestScript && (
                <Button variant="ghost" icon={<MonitorPlay className="h-4 w-4" />} onClick={() => openTeleprompter(latestScript.id)}>
                  Teleprompter
                </Button>
              )}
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

      {/* ───────── Editing / Uploads / Top ───────── */}
      <div className="grid gap-6 lg:grid-cols-3">
        <motion.div variants={fadeUp}>
          <Card className="h-full pb-4">
            <CardHeader title="Editing desk" subtitle={`${editing.length} in the edit bay`} icon={<span>✂️</span>} />
            <div className="mt-4 space-y-3 px-5">
              {editing.length === 0 && <p className="muted py-4 text-sm">Nothing being edited right now.</p>}
              {editing.slice(0, 4).map((c) => (
                <button key={c.id} type="button" onClick={() => openContent(c.id)} className="w-full rounded-2xl p-3 text-left transition-colors hover:bg-stone-900/[0.03] dark:hover:bg-white/[0.04]">
                  <div className="flex items-center gap-3">
                    <ContentThumb emoji={c.emoji} category={c.category} size="sm" />
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-semibold">{c.title}</p>
                      <p className="muted text-xs">
                        {EDIT_STEP_MAP[c.editing.step].emoji} {EDIT_STEP_MAP[c.editing.step].label} · {c.editing.progress}%
                      </p>
                    </div>
                    <DateChip date={c.publishDate} />
                  </div>
                  <ProgressBar value={c.editing.progress} className="mt-2.5 h-1.5" label={`${c.title} editing progress`} />
                </button>
              ))}
            </div>
          </Card>
        </motion.div>

        <motion.div variants={fadeUp}>
          <Card className="h-full pb-4">
            <CardHeader title="Upload status" subtitle="Ready & recently published" icon={<span>🚀</span>} />
            <div className="mt-4 space-y-2 px-5">
              {uploads.length === 0 && <p className="muted py-4 text-sm">Nothing queued for upload.</p>}
              {uploads.map((c) => (
                <button key={c.id} type="button" onClick={() => openContent(c.id)} className="w-full rounded-2xl p-3 text-left transition-colors hover:bg-stone-900/[0.03] dark:hover:bg-white/[0.04]">
                  <p className="truncate text-sm font-semibold">
                    {c.emoji} {c.title}
                  </p>
                  <div className="mt-1.5 flex flex-wrap gap-1.5">
                    {c.uploads.map((u) => (
                      <span key={u.platform} className="inline-flex items-center gap-1">
                        <PlatformIcon platform={u.platform} className="text-xs" />
                        <UploadStateChip state={u.state} />
                      </span>
                    ))}
                  </div>
                </button>
              ))}
            </div>
          </Card>
        </motion.div>

        <motion.div variants={fadeUp}>
          <Card className="relative h-full overflow-hidden p-5">
            <div aria-hidden className="absolute -right-8 -top-8 text-[120px] opacity-10">🏆</div>
            <p className="text-sm font-semibold text-stone-500 dark:text-stone-400">Top performer</p>
            {top ? (
              <button type="button" onClick={() => openContent(top.item.id)} className="relative mt-3 block w-full text-left">
                <div className="flex items-center gap-3">
                  <ContentThumb emoji={top.item.emoji} category={top.item.category} size="lg" />
                  <p className="font-display text-xl font-semibold leading-tight">{top.item.title}</p>
                </div>
                <div className="mt-5 grid grid-cols-3 gap-2 text-center">
                  {[
                    { l: 'Views', v: formatCount(top.totals.views) },
                    { l: 'Saves', v: formatCount(top.totals.saves) },
                    { l: 'ER', v: pct(top.totals.rate) },
                  ].map((s) => (
                    <div key={s.l} className="rounded-2xl bg-stone-900/[0.04] py-3 dark:bg-white/[0.05]">
                      <p className="text-lg font-bold">{s.v}</p>
                      <p className="muted text-[11px] font-semibold uppercase tracking-wider">{s.l}</p>
                    </div>
                  ))}
                </div>
                <div className="mt-4 flex gap-1.5">
                  {top.platforms.map((p) => (
                    <PlatformIcon key={p} platform={p} className="text-base" />
                  ))}
                </div>
              </button>
            ) : (
              <p className="muted mt-4 text-sm">Log views on a published post to crown your first champion.</p>
            )}
          </Card>
        </motion.div>
      </div>

      {/* ───────── Activity + achievements ───────── */}
      <div className="grid gap-6 lg:grid-cols-3">
        <motion.div variants={fadeUp} className="lg:col-span-2">
          <Card className="h-full pb-4">
            <CardHeader title="Recent activity" subtitle="Your creative trail" icon={<Clapperboard className="h-4 w-4" />} />
            <ul className="mt-4 space-y-0.5 px-5">
              {activity.length === 0 && <p className="muted py-4 text-sm">Your activity will show up here.</p>}
              {activity.slice(0, 8).map((a) => (
                <li key={a.id} className="flex items-center gap-3 rounded-xl px-2 py-2">
                  <span className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-stone-900/[0.04] text-sm dark:bg-white/[0.06]">{a.emoji}</span>
                  <span className="flex-1 truncate text-sm">{a.text}</span>
                  <span className="muted shrink-0 text-xs">{timeAgo(a.createdAt)}</span>
                </li>
              ))}
            </ul>
          </Card>
        </motion.div>
        <motion.div variants={fadeUp}>
          <Card className="h-full p-5">
            <p className="text-[15px] font-bold">Achievements</p>
            <p className="muted text-xs">
              {achievements.filter((a) => a.done).length} of {achievements.length} unlocked
            </p>
            <div className="mt-4 grid grid-cols-4 gap-2">
              {achievements.map((a, i) => (
                <motion.div
                  key={a.label}
                  initial={{ scale: 0.6, opacity: 0 }}
                  animate={{ scale: 1, opacity: 1 }}
                  transition={{ delay: 0.2 + i * 0.05, type: 'spring', stiffness: 300 }}
                  title={`${a.label}${a.done ? ' — unlocked' : ' — locked'}`}
                  className={cn(
                    'relative flex aspect-square flex-col items-center justify-center rounded-2xl text-2xl',
                    a.done ? 'bg-gradient-to-br from-brand/20 to-brand-2/20 ring-1 ring-brand/30' : 'bg-stone-900/[0.04] grayscale dark:bg-white/[0.04]',
                  )}
                >
                  <span className={cn(!a.done && 'opacity-40')}>{a.emoji}</span>
                  {!a.done && <Lock className="absolute bottom-1.5 right-1.5 h-3 w-3 text-stone-400" />}
                  <span className="mt-1 px-1 text-center text-[9px] font-semibold leading-tight text-stone-600 dark:text-stone-300">{a.label}</span>
                </motion.div>
              ))}
            </div>
          </Card>
        </motion.div>
      </div>
    </motion.div>
  );
}

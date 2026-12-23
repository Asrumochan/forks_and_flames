import { useMemo, useState, type FormEvent } from 'react';
import { motion } from 'framer-motion';
import { differenceInCalendarDays, parseISO } from 'date-fns';
import { Area, AreaChart, Bar, BarChart, CartesianGrid, Cell, LabelList, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { ArrowDownRight, ArrowUpRight, Bookmark, Heart, Lightbulb, MessageCircle, PenLine, RefreshCw, Repeat2, UserPlus, Zap } from 'lucide-react';
import { toast } from 'sonner';
import { ChartCard, ChartTooltip, Legend, MeterList, SegmentedBar, useChartTheme } from '../components/charts/ChartKit';
import { changeRatio, StatTile } from '../components/charts/StatTile';
import { PlatformIcon } from '../components/ui/domain';
import { AnimatedNumber, EmptyState, fadeUp, PageHeader, Segmented, stagger } from '../components/ui/motion';
import { Modal } from '../components/ui/overlays';
import { Button, Card, Field, Input, Select } from '../components/ui/primitives';
import {
  buildInsights,
  dailySeries,
  firstMetricDate,
  followerSeries,
  groupPairs,
  latestSnapshots,
  perCategory,
  perContent,
  perPlatform,
  perWeekday,
  totalsBetween,
} from '../lib/analytics';
import { CATEGORIES, CATEGORY_MAP, PLATFORMS, PLATFORM_MAP, PLATFORM_SLOT } from '../lib/constants';
import { db } from '../lib/db';
import { useContents, useFollowers, useMetrics, useSettings } from '../lib/hooks';
import type { Category, Platform } from '../lib/types';
import { addDaysStr, cn, formatCount, pct, todayStr, uid } from '../lib/utils';
import { syncYouTubeStats } from '../lib/youtube';
import { useUI } from '../store/ui';

type Range = '7' | '30' | '90' | 'all';

function LogStatsModal({ open, onOpenChange }: { open: boolean; onOpenChange: (o: boolean) => void }) {
  const contents = useContents();
  const [mode, setMode] = useState<'post' | 'followers'>('post');
  const [contentId, setContentId] = useState('');
  const [platform, setPlatform] = useState<Platform>('instagram');
  const [date, setDate] = useState(todayStr());
  const [v, setV] = useState({ views: '', likes: '', comments: '', shares: '', saves: '', followers: '' });
  const content = contents.find((c) => c.id === contentId);

  const save = async (e: FormEvent) => {
    e.preventDefault();
    const n = (k: keyof typeof v) => Math.max(0, Number(v[k]) || 0);
    if (mode === 'followers') {
      if (!n('followers')) return void toast.error('Enter your follower count');
      const existing = (await db.followers.where('platform').equals(platform).toArray()).find((f) => f.date === date);
      await db.followers.put({ id: existing?.id ?? uid(), platform, date, count: n('followers') });
    } else {
      if (!contentId || !n('views')) return void toast.error('Pick the content and enter at least views');
      const existing = (await db.metrics.where('contentId').equals(contentId).toArray()).find((m) => m.platform === platform && m.date === date);
      await db.metrics.put({ id: existing?.id ?? uid(), contentId, platform, date, views: n('views'), likes: n('likes'), comments: n('comments'), shares: n('shares'), saves: n('saves') });
    }
    setV({ views: '', likes: '', comments: '', shares: '', saves: '', followers: '' });
    onOpenChange(false);
    toast.success('Numbers logged 📈');
  };

  return (
    <Modal
      open={open}
      onOpenChange={onOpenChange}
      title="Log your numbers"
      description="Copy the current totals from each app's insights screen — trends are worked out for you."
      footer={
        <>
          <Button variant="ghost" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button variant="primary" type="submit" form="log-form">
            Save
          </Button>
        </>
      }
    >
      <form id="log-form" onSubmit={save} className="space-y-4">
        <Segmented<'post' | 'followers'>
          layoutId="log-mode"
          value={mode}
          onChange={setMode}
          options={[
            { value: 'post', label: '🎬 Post stats' },
            { value: 'followers', label: '👥 Followers' },
          ]}
        />
        {mode === 'post' && (
          <Field label="Content">
            <Select
              value={contentId}
              onChange={(e) => {
                setContentId(e.target.value);
                const c = contents.find((x) => x.id === e.target.value);
                if (c?.platforms[0]) setPlatform(c.platforms[0]);
              }}
            >
              <option value="">Choose a post…</option>
              {contents
                .filter((c) => c.stage === 'published' || c.stage === 'ready')
                .map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.emoji} {c.title}
                  </option>
                ))}
            </Select>
          </Field>
        )}
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Platform">
            <Select value={platform} onChange={(e) => setPlatform(e.target.value as Platform)}>
              {(mode === 'post' && content ? content.platforms : PLATFORMS.map((p) => p.id)).map((p) => (
                <option key={p} value={p}>
                  {PLATFORM_MAP[p].label}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="As of">
            <Input type="date" value={date} max={todayStr()} onChange={(e) => setDate(e.target.value)} />
          </Field>
        </div>
        {mode === 'post' ? (
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
            {(['views', 'likes', 'comments', 'shares', 'saves'] as const).map((k) => (
              <Field key={k} label={k}>
                <Input type="number" min={0} inputMode="numeric" value={v[k]} onChange={(e) => setV({ ...v, [k]: e.target.value })} placeholder="0" />
              </Field>
            ))}
          </div>
        ) : (
          <Field label="Total followers">
            <Input type="number" min={0} inputMode="numeric" value={v.followers} onChange={(e) => setV({ ...v, followers: e.target.value })} placeholder="24800" />
          </Field>
        )}
      </form>
    </Modal>
  );
}

export default function Analytics() {
  const contents = useContents();
  const metrics = useMetrics();
  const followers = useFollowers();
  const settings = useSettings();
  const openContent = useUI((s) => s.openContent);
  const { series, ink, isDark } = useChartTheme();
  const [range, setRange] = useState<Range>('30');
  const [category, setCategory] = useState<Category | 'all'>('all');
  const [platform, setPlatform] = useState<Platform | 'all'>('all');
  const [logOpen, setLogOpen] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [sortBy, setSortBy] = useState<'views' | 'rate' | 'saves'>('views');

  // ───────── Filter scope (one row, scopes everything below) ─────────
  const contentMap = useMemo(() => new Map(contents.map((c) => [c.id, c])), [contents]);
  const scoped = useMemo(
    () => metrics.filter((m) => (platform === 'all' || m.platform === platform) && (category === 'all' || contentMap.get(m.contentId)?.category === category)),
    [metrics, platform, category, contentMap],
  );
  const pairs = useMemo(() => groupPairs(scoped), [scoped]);
  const first = firstMetricDate(scoped);
  const days = range === 'all' ? Math.min(365, Math.max(7, first ? differenceInCalendarDays(new Date(), parseISO(first)) + 1 : 30)) : Number(range);

  const today = todayStr();
  const cur = useMemo(() => totalsBetween(pairs, addDaysStr(-days), today), [pairs, days, today]);
  const prev = useMemo(() => totalsBetween(pairs, addDaysStr(-days * 2), addDaysStr(-days)), [pairs, days]);
  const daily = useMemo(() => dailySeries(pairs, days), [pairs, days]);
  const latest = useMemo(() => latestSnapshots(scoped), [scoped]);
  const perf = useMemo(() => perContent(contents, latest), [contents, latest]);
  const platforms = useMemo(() => perPlatform(latest), [latest]);
  const cats = useMemo(() => perCategory(perf), [perf]);
  const weekdays = useMemo(() => perWeekday(perf), [perf]);
  const insights = useMemo(() => buildInsights(perf), [perf]);
  const bestDay = weekdays.reduce((b, d) => (d.avgViews > b.avgViews ? d : b), weekdays[0]);

  const followerData = useMemo(() => {
    const logs = followers.filter((f) => platform === 'all' || f.platform === platform);
    return followerSeries(logs);
  }, [followers, platform]);
  const followersGained = useMemo(() => {
    const start = addDaysStr(-days);
    return followerData.platforms.reduce((sum, p) => {
      const rows = followerData.rows.filter((r) => typeof r[p] === 'number');
      const before = [...rows].reverse().find((r) => String(r.date) <= start) ?? rows[0];
      const last = rows[rows.length - 1];
      return sum + (last && before ? Number(last[p]) - Number(before[p]) : 0);
    }, 0);
  }, [followerData, days]);

  const sortedPerf = [...perf].sort((a, b) => (sortBy === 'views' ? b.totals.views - a.totals.views : sortBy === 'rate' ? b.totals.rate - a.totals.rate : b.totals.saves - a.totals.saves));

  const sync = async () => {
    if (!settings.youtubeApiKey) return;
    setSyncing(true);
    try {
      const r = await syncYouTubeStats(settings.youtubeApiKey, contents);
      toast.success(r.updated ? `Synced ${r.updated} YouTube video${r.updated > 1 ? 's' : ''} ▶️` : 'No YouTube URLs found on your uploads yet');
    } catch (err) {
      toast.error('YouTube sync failed', { description: String((err as Error).message ?? err) });
    } finally {
      setSyncing(false);
    }
  };

  const heroDelta = changeRatio(cur.views, prev.views);
  const rangeLabel = range === 'all' ? 'all time' : `last ${range} days`;
  const prevLabel = range === 'all' ? '' : `vs prior ${range} days`;
  const slot1 = series[0];
  const engagementParts = [
    { label: 'Likes', value: cur.likes, color: series[0] },
    { label: 'Comments', value: cur.comments, color: series[1] },
    { label: 'Shares', value: cur.shares, color: series[2] },
    // near-black label on yellow in light mode, white in dark mode (per the palette spec)
    { label: 'Saves', value: cur.saves, color: series[3], dark: !isDark },
  ];

  if (metrics.length === 0) {
    return (
      <div>
        <PageHeader title="Analytics" emoji="📈" subtitle="Views, interactions and what is working." />
        <EmptyState
          emoji="📊"
          title="No numbers yet"
          description="Log views, likes, shares and saves for your published posts — or connect a YouTube API key in Settings to sync automatically."
          action={
            <Button variant="primary" icon={<PenLine className="h-4 w-4" />} onClick={() => setLogOpen(true)}>
              Log your first stats
            </Button>
          }
        />
        <LogStatsModal open={logOpen} onOpenChange={setLogOpen} />
      </div>
    );
  }

  return (
    <div>
      <PageHeader
        title="Analytics"
        emoji="📈"
        subtitle="Views, interactions and what is actually working."
        actions={
          <>
            {settings.youtubeApiKey && (
              <Button icon={<RefreshCw className={cn('h-4 w-4', syncing && 'animate-spin')} />} onClick={() => void sync()} disabled={syncing}>
                Sync YouTube
              </Button>
            )}
            <Button variant="primary" icon={<PenLine className="h-4 w-4" />} onClick={() => setLogOpen(true)}>
              Log stats
            </Button>
          </>
        }
      />

      {/* Filters — one row above everything they scope */}
      <div className="mb-6 flex flex-col gap-3 md:flex-row md:items-center">
        <Segmented<Range>
          layoutId="analytics-range"
          value={range}
          onChange={setRange}
          options={[
            { value: '7', label: '7 days' },
            { value: '30', label: '30 days' },
            { value: '90', label: '90 days' },
            { value: 'all', label: 'All time' },
          ]}
        />
        <Select value={category} onChange={(e) => setCategory(e.target.value as Category | 'all')} wrapperClassName="md:w-48" className="py-2">
          <option value="all">All categories</option>
          {CATEGORIES.map((c) => (
            <option key={c.id} value={c.id}>
              {c.emoji} {c.label}
            </option>
          ))}
        </Select>
        <Select value={platform} onChange={(e) => setPlatform(e.target.value as Platform | 'all')} wrapperClassName="md:w-48" className="py-2">
          <option value="all">All platforms</option>
          {PLATFORMS.map((p) => (
            <option key={p.id} value={p.id}>
              {p.label}
            </option>
          ))}
        </Select>
      </div>

      <motion.div variants={stagger} initial="hidden" animate="show" className="space-y-6">
        {/* Hero + KPIs */}
        <div className="grid gap-4 lg:grid-cols-[1.1fr_2fr]">
          <motion.div variants={fadeUp} className="glass relative overflow-hidden rounded-3xl p-6">
            <div aria-hidden className="absolute -right-10 -top-10 h-40 w-40 rounded-full bg-brand/20 blur-2xl" />
            <p className="text-sm font-semibold text-stone-500 dark:text-stone-400">Views · {rangeLabel}</p>
            <AnimatedNumber value={cur.views} format={formatCount} className="mt-2 block text-[56px] font-semibold leading-none tracking-tight" />
            {heroDelta !== null && range !== 'all' && (
              <p className={cn('mt-3 inline-flex items-center gap-1 text-sm font-semibold', heroDelta >= 0 ? 'text-emerald-700 dark:text-emerald-400' : 'text-rose-700 dark:text-rose-400')}>
                {heroDelta >= 0 ? <ArrowUpRight className="h-4 w-4" /> : <ArrowDownRight className="h-4 w-4" />}
                {heroDelta >= 0 ? '+' : '−'}
                {Math.abs(heroDelta * 100).toFixed(0)}% <span className="font-medium text-stone-500 dark:text-stone-400">{prevLabel}</span>
              </p>
            )}
            <p className="muted mt-4 text-xs">
              Across {perf.length} posts on {platforms.length} platform{platforms.length === 1 ? '' : 's'}
            </p>
          </motion.div>
          <div className="grid grid-cols-2 gap-4 md:grid-cols-3">
            {[
              { label: 'Likes', value: cur.likes, p: prev.likes, icon: <Heart className="h-4 w-4" /> },
              { label: 'Comments', value: cur.comments, p: prev.comments, icon: <MessageCircle className="h-4 w-4" /> },
              { label: 'Shares', value: cur.shares, p: prev.shares, icon: <Repeat2 className="h-4 w-4" /> },
              { label: 'Saves', value: cur.saves, p: prev.saves, icon: <Bookmark className="h-4 w-4" /> },
              { label: 'Engagement rate', value: cur.rate * 100, p: prev.rate * 100, icon: <Zap className="h-4 w-4" />, fmt: (n: number) => `${n.toFixed(1)}%` },
              { label: 'Followers gained', value: followersGained, p: 0, icon: <UserPlus className="h-4 w-4" />, noDelta: true },
            ].map((k) => (
              <motion.div key={k.label} variants={fadeUp}>
                <StatTile
                  label={k.label}
                  value={k.value}
                  format={k.fmt ?? formatCount}
                  delta={k.noDelta || range === 'all' ? undefined : changeRatio(k.value, k.p)}
                  deltaLabel={prevLabel}
                  icon={k.icon}
                  className="h-full p-4"
                />
              </motion.div>
            ))}
          </div>
        </div>

        {/* Views trend */}
        <motion.div variants={fadeUp}>
          <ChartCard
            id="views"
            title="New views per day"
            subtitle={`${rangeLabel} · single series`}
            table={{ columns: ['Date', 'Views', 'Interactions'], rows: daily.map((d) => [d.date, formatCount(d.views), formatCount(d.interactions)]), numeric: [1, 2] }}
          >
            <div className="h-[280px]">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={daily} margin={{ top: 8, right: 12, left: 0, bottom: 0 }}>
                  <CartesianGrid vertical={false} stroke={ink.grid} />
                  <XAxis dataKey="label" tick={{ fill: ink.text, fontSize: 11 }} tickLine={false} axisLine={{ stroke: ink.axis }} minTickGap={28} interval="preserveStartEnd" />
                  <YAxis tick={{ fill: ink.text, fontSize: 11 }} tickLine={false} axisLine={false} width={48} tickFormatter={(v: number) => formatCount(v)} allowDecimals={false} />
                  <Tooltip cursor={{ stroke: ink.axis, strokeWidth: 1 }} content={<ChartTooltip format={formatCount} names={{ views: 'views' }} />} />
                  <Area type="monotone" dataKey="views" stroke={slot1} strokeWidth={2} fill={slot1} fillOpacity={0.1} activeDot={{ r: 5, stroke: ink.surface, strokeWidth: 2, fill: slot1 }} animationDuration={900} />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          </ChartCard>
        </motion.div>

        <div className="grid gap-6 lg:grid-cols-2">
          {/* Platform split — ranked bars, one hue */}
          <motion.div variants={fadeUp}>
            <ChartCard
              id="platforms"
              title="Views by platform"
              subtitle="Lifetime views of posts in this filter, ranked"
              table={{ columns: ['Platform', 'Views', 'Engagement'], rows: platforms.map((p) => [p.label, formatCount(p.views), pct(p.rate)]), numeric: [1, 2] }}
            >
              <div style={{ height: Math.max(120, platforms.length * 44 + 16) }}>
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={platforms} layout="vertical" margin={{ top: 4, right: 56, left: 0, bottom: 4 }}>
                    <XAxis type="number" hide />
                    <YAxis type="category" dataKey="label" width={86} tick={{ fill: ink.text, fontSize: 12 }} tickLine={false} axisLine={{ stroke: ink.axis }} />
                    <Tooltip cursor={false} content={<ChartTooltip format={formatCount} names={{ views: 'views' }} />} />
                    <Bar dataKey="views" fill={slot1} barSize={18} radius={[0, 4, 4, 0]} activeBar={{ fillOpacity: 0.85 }} animationDuration={800}>
                      <LabelList dataKey="views" position="right" formatter={(v: unknown) => formatCount(Number(v))} style={{ fill: ink.strong, fontSize: 12, fontWeight: 600 }} />
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </ChartCard>
          </motion.div>

          {/* Engagement mix — tall segmented bar */}
          <motion.div variants={fadeUp}>
            <ChartCard
              id="mix"
              title="What people do after watching"
              subtitle={`Interactions · ${rangeLabel}`}
              table={{ columns: ['Interaction', 'Count', 'Share'], rows: engagementParts.map((p) => [p.label, formatCount(p.value), pct(cur.interactions ? p.value / cur.interactions : 0)]), numeric: [1, 2] }}
            >
              <SegmentedBar parts={engagementParts} format={formatCount} />
              <div className="mt-6 grid grid-cols-2 gap-3">
                <div className="rounded-2xl bg-stone-900/[0.03] p-4 dark:bg-white/[0.04]">
                  <p className="muted text-xs font-semibold">Save rate</p>
                  <p className="mt-1 text-xl font-semibold">{pct(cur.views ? cur.saves / cur.views : 0)}</p>
                  <p className="muted text-[11px]">of viewers saved — recipes & guides drive this</p>
                </div>
                <div className="rounded-2xl bg-stone-900/[0.03] p-4 dark:bg-white/[0.04]">
                  <p className="muted text-xs font-semibold">Share rate</p>
                  <p className="mt-1 text-xl font-semibold">{pct(cur.views ? cur.shares / cur.views : 0)}</p>
                  <p className="muted text-[11px]">of viewers sent it to someone</p>
                </div>
              </div>
            </ChartCard>
          </motion.div>
        </div>

        <div className="grid gap-6 lg:grid-cols-2">
          {/* Best day — emphasis: one highlighted, rest de-emphasised */}
          <motion.div variants={fadeUp}>
            <ChartCard
              id="weekday"
              title="Best day to post"
              subtitle={bestDay?.avgViews ? `${bestDay.day} leads — average lifetime views per post by publish day` : 'Average views per post by publish day'}
              table={{ columns: ['Day', 'Avg views', 'Posts'], rows: weekdays.map((d) => [d.day, formatCount(d.avgViews), d.count]), numeric: [1, 2] }}
            >
              <div className="h-[240px]">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={weekdays} margin={{ top: 22, right: 8, left: 0, bottom: 0 }}>
                    <CartesianGrid vertical={false} stroke={ink.grid} />
                    <XAxis dataKey="day" tick={{ fill: ink.text, fontSize: 11 }} tickLine={false} axisLine={{ stroke: ink.axis }} />
                    <YAxis tick={{ fill: ink.text, fontSize: 11 }} tickLine={false} axisLine={false} width={44} tickFormatter={(v: number) => formatCount(v)} />
                    <Tooltip cursor={false} content={<ChartTooltip format={formatCount} names={{ avgViews: 'avg views / post' }} />} />
                    <Bar dataKey="avgViews" barSize={24} radius={[4, 4, 0, 0]} activeBar={{ fillOpacity: 0.85 }} animationDuration={800}>
                      {weekdays.map((d) => (
                        <Cell key={d.day} fill={bestDay && d.day === bestDay.day && d.avgViews > 0 ? slot1 : ink.muted} />
                      ))}
                      <LabelList
                        dataKey="avgViews"
                        position="top"
                        content={(props) => {
                          const { x, y, width, value, index } = props as { x?: number; y?: number; width?: number; value?: number; index?: number };
                          if (index === undefined || weekdays[index]?.day !== bestDay?.day || !value) return null;
                          return (
                            <text x={Number(x) + Number(width) / 2} y={Number(y) - 6} textAnchor="middle" fill={ink.strong} fontSize={12} fontWeight={600}>
                              {formatCount(Number(value))}
                            </text>
                          );
                        }}
                      />
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </ChartCard>
          </motion.div>

          {/* Category performance — meter list */}
          <motion.div variants={fadeUp}>
            <ChartCard
              id="categories"
              title="Cooking vs travel"
              subtitle="Average lifetime views per post · engagement rate"
              table={{ columns: ['Category', 'Posts', 'Avg views', 'Engagement', 'Save rate'], rows: cats.map((c) => [c.label, c.count, formatCount(c.avgViews), pct(c.rate), pct(c.saveRate)]), numeric: [1, 2, 3, 4] }}
            >
              {cats.length ? (
                <MeterList
                  color={slot1}
                  rows={cats.map((c) => ({ key: c.category, label: `${c.emoji} ${c.label}`, value: c.avgViews, figure: formatCount(c.avgViews), sub: `${pct(c.rate)} ER` }))}
                />
              ) : (
                <p className="muted text-sm">No posts in this filter.</p>
              )}
              <div className="mt-6 rounded-2xl bg-brand/[0.07] p-4 ring-1 ring-brand/15">
                <p className="mb-2 flex items-center gap-1.5 text-sm font-bold">
                  <Lightbulb className="h-4 w-4 text-brand" /> Insights
                </p>
                <ul className="space-y-1.5 text-sm">
                  {insights.slice(0, 4).map((i) => (
                    <li key={i}>{i}</li>
                  ))}
                  {insights.length === 0 && <li className="muted">Log a few more posts to unlock insights.</li>}
                </ul>
              </div>
            </ChartCard>
          </motion.div>
        </div>

        {/* Followers */}
        {followerData.rows.length > 1 && (
          <motion.div variants={fadeUp}>
            <ChartCard
              id="followers"
              title="Follower growth"
              subtitle="Logged follower counts per platform"
              table={{ columns: ['Date', ...followerData.platforms.map((p) => PLATFORM_MAP[p].label)], rows: followerData.rows.map((r) => [String(r.date), ...followerData.platforms.map((p) => (typeof r[p] === 'number' ? formatCount(Number(r[p])) : '—'))]), numeric: followerData.platforms.map((_, i) => i + 1) }}
            >
              <div className="h-[280px]">
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={followerData.rows} margin={{ top: 8, right: 64, left: 0, bottom: 0 }}>
                    <CartesianGrid vertical={false} stroke={ink.grid} />
                    <XAxis dataKey="label" tick={{ fill: ink.text, fontSize: 11 }} tickLine={false} axisLine={{ stroke: ink.axis }} minTickGap={24} />
                    <YAxis tick={{ fill: ink.text, fontSize: 11 }} tickLine={false} axisLine={false} width={48} tickFormatter={(v: number) => formatCount(v)} />
                    <Tooltip
                      cursor={{ stroke: ink.axis, strokeWidth: 1 }}
                      content={<ChartTooltip format={formatCount} names={Object.fromEntries(followerData.platforms.map((p) => [p, PLATFORM_MAP[p].label]))} />}
                    />
                    {followerData.platforms.map((p) => {
                      const color = series[PLATFORM_SLOT[p]];
                      return (
                        <Line key={p} type="monotone" dataKey={p} stroke={color} strokeWidth={2} dot={false} activeDot={{ r: 5, stroke: ink.surface, strokeWidth: 2, fill: color }} connectNulls animationDuration={900}>
                          {followerData.platforms.length <= 4 && (
                            <LabelList
                              dataKey={p}
                              content={(props) => {
                                const { x, y, index, value } = props as { x?: number; y?: number; index?: number; value?: number };
                                if (index !== followerData.rows.length - 1 || value === undefined) return null;
                                return (
                                  <text x={Number(x) + 8} y={Number(y) + 4} fill={ink.strong} fontSize={11} fontWeight={600}>
                                    {formatCount(Number(value))}
                                  </text>
                                );
                              }}
                            />
                          )}
                        </Line>
                      );
                    })}
                  </LineChart>
                </ResponsiveContainer>
              </div>
              <Legend kind="line" items={followerData.platforms.map((p) => ({ label: PLATFORM_MAP[p].label, color: series[PLATFORM_SLOT[p]] }))} />
            </ChartCard>
          </motion.div>
        )}

        {/* Top content */}
        <motion.div variants={fadeUp}>
          <Card className="overflow-hidden">
            <div className="flex flex-col gap-3 px-5 pt-5 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <h3 className="text-[15px] font-bold">Top content</h3>
                <p className="muted text-xs">Lifetime totals · click a row for details</p>
              </div>
              <Segmented<'views' | 'rate' | 'saves'>
                size="sm"
                layoutId="top-sort"
                value={sortBy}
                onChange={setSortBy}
                options={[
                  { value: 'views', label: 'Views' },
                  { value: 'rate', label: 'Engagement' },
                  { value: 'saves', label: 'Saves' },
                ]}
              />
            </div>
            <div className="scrollbar-thin mt-4 overflow-x-auto">
              <table className="w-full min-w-[640px] text-sm">
                <thead>
                  <tr className="hairline border-b text-left text-xs text-stone-500 dark:text-stone-400">
                    <th className="px-5 py-2.5 font-semibold">#</th>
                    <th className="px-2 py-2.5 font-semibold">Content</th>
                    <th className="px-2 py-2.5 font-semibold">Platforms</th>
                    <th className="px-2 py-2.5 text-right font-semibold">Views</th>
                    <th className="px-2 py-2.5 text-right font-semibold">Engagement</th>
                    <th className="px-5 py-2.5 text-right font-semibold">Saves</th>
                  </tr>
                </thead>
                <tbody className="tabular">
                  {sortedPerf.slice(0, 10).map((p, i) => (
                    <tr key={p.item.id} onClick={() => openContent(p.item.id)} className="cursor-pointer border-b border-stone-200/50 transition-colors last:border-0 hover:bg-stone-900/[0.02] dark:border-white/5 dark:hover:bg-white/[0.03]">
                      <td className="px-5 py-3 font-bold text-stone-400">{i + 1}</td>
                      <td className="px-2 py-3">
                        <span className="flex items-center gap-2">
                          <span className="text-lg">{p.item.emoji}</span>
                          <span className="max-w-[300px] truncate font-semibold">{p.item.title}</span>
                          <span className="muted hidden text-xs md:inline">{CATEGORY_MAP[p.item.category].label}</span>
                        </span>
                      </td>
                      <td className="px-2 py-3">
                        <span className="flex gap-1.5">
                          {p.platforms.map((pl) => (
                            <PlatformIcon key={pl} platform={pl} />
                          ))}
                        </span>
                      </td>
                      <td className="px-2 py-3 text-right font-semibold">{formatCount(p.totals.views)}</td>
                      <td className="px-2 py-3 text-right">{pct(p.totals.rate)}</td>
                      <td className="px-5 py-3 text-right">{formatCount(p.totals.saves)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>
        </motion.div>
      </motion.div>

      <LogStatsModal open={logOpen} onOpenChange={setLogOpen} />
    </div>
  );
}

import { eachDayOfInterval, format, getDay, parseISO, subDays } from 'date-fns';
import { CATEGORY_MAP, PLATFORM_MAP } from './constants';
import type { Category, ContentItem, FollowerLog, MetricSnapshot, Platform } from './types';
import { toDateStr } from './utils';

export type MetricField = 'views' | 'likes' | 'comments' | 'shares' | 'saves';
export const METRIC_FIELDS: MetricField[] = ['views', 'likes', 'comments', 'shares', 'saves'];

export interface Totals {
  views: number;
  likes: number;
  comments: number;
  shares: number;
  saves: number;
  interactions: number;
  rate: number;
}

const emptyTotals = (): Totals => ({ views: 0, likes: 0, comments: 0, shares: 0, saves: 0, interactions: 0, rate: 0 });

function finish(t: Totals): Totals {
  t.interactions = t.likes + t.comments + t.shares + t.saves;
  t.rate = t.views > 0 ? t.interactions / t.views : 0;
  return t;
}

const pairKey = (m: { contentId: string; platform: Platform }) => `${m.contentId}|${m.platform}`;

/** Group snapshots by content+platform, each list sorted by date. */
export function groupPairs(metrics: MetricSnapshot[]): Map<string, MetricSnapshot[]> {
  const map = new Map<string, MetricSnapshot[]>();
  for (const m of metrics) {
    const k = pairKey(m);
    const list = map.get(k);
    if (list) list.push(m);
    else map.set(k, [m]);
  }
  for (const list of map.values()) list.sort((a, b) => a.date.localeCompare(b.date));
  return map;
}

/** Latest snapshot per content+platform = current lifetime totals. */
export function latestSnapshots(metrics: MetricSnapshot[]): MetricSnapshot[] {
  return [...groupPairs(metrics).values()].map((list) => list[list.length - 1]);
}

export function sumTotals(snaps: Pick<MetricSnapshot, MetricField>[]): Totals {
  const t = emptyTotals();
  for (const s of snaps) {
    t.views += s.views;
    t.likes += s.likes;
    t.comments += s.comments;
    t.shares += s.shares;
    t.saves += s.saves;
  }
  return finish(t);
}

/** Cumulative value of one pair on a given day, linearly interpolated between snapshots. */
function valueAt(list: MetricSnapshot[], day: string, field: MetricField): number {
  if (!list.length || day < list[0].date) return 0;
  const last = list[list.length - 1];
  if (day >= last.date) return last[field];
  for (let i = 0; i < list.length - 1; i++) {
    const a = list[i];
    const b = list[i + 1];
    if (day >= a.date && day < b.date) {
      const span = (parseISO(b.date).getTime() - parseISO(a.date).getTime()) / 86400000;
      const pos = (parseISO(day).getTime() - parseISO(a.date).getTime()) / 86400000;
      return a[field] + ((b[field] - a[field]) * pos) / (span || 1);
    }
  }
  return last[field];
}

export function totalsAt(pairs: Map<string, MetricSnapshot[]>, day: string): Totals {
  const t = emptyTotals();
  for (const list of pairs.values()) {
    for (const f of METRIC_FIELDS) t[f] += valueAt(list, day, f);
  }
  return finish(t);
}

/** Totals gained between two days (exclusive start, inclusive end). */
export function totalsBetween(pairs: Map<string, MetricSnapshot[]>, startExclusive: string, endInclusive: string): Totals {
  const a = totalsAt(pairs, startExclusive);
  const b = totalsAt(pairs, endInclusive);
  const t = emptyTotals();
  for (const f of METRIC_FIELDS) t[f] = Math.max(0, b[f] - a[f]);
  return finish(t);
}

export interface DailyPoint {
  date: string;
  label: string;
  views: number;
  interactions: number;
}

/** New views & interactions per day for the last `days` days (or since first data). */
export function dailySeries(pairs: Map<string, MetricSnapshot[]>, days: number, end = new Date()): DailyPoint[] {
  const range = eachDayOfInterval({ start: subDays(end, days - 1), end });
  let prev = totalsAt(pairs, toDateStr(subDays(range[0], 1)));
  return range.map((d) => {
    const date = toDateStr(d);
    const cur = totalsAt(pairs, date);
    const point: DailyPoint = {
      date,
      label: format(d, days > 45 ? 'd MMM' : 'EEE d'),
      views: Math.max(0, Math.round(cur.views - prev.views)),
      interactions: Math.max(0, Math.round(cur.interactions - prev.interactions)),
    };
    prev = cur;
    return point;
  });
}

export function firstMetricDate(metrics: MetricSnapshot[]): string | undefined {
  return metrics.reduce<string | undefined>((min, m) => (!min || m.date < min ? m.date : min), undefined);
}

// ───────────────────────── Breakdowns (lifetime of the filtered set) ─────────────────────────
export interface ContentPerf {
  item: ContentItem;
  totals: Totals;
  platforms: Platform[];
}

export function perContent(contents: ContentItem[], latest: MetricSnapshot[]): ContentPerf[] {
  const byContent = new Map<string, MetricSnapshot[]>();
  for (const s of latest) {
    const list = byContent.get(s.contentId) ?? [];
    list.push(s);
    byContent.set(s.contentId, list);
  }
  return contents
    .filter((c) => byContent.has(c.id))
    .map((item) => {
      const snaps = byContent.get(item.id) ?? [];
      return { item, totals: sumTotals(snaps), platforms: snaps.map((s) => s.platform) };
    })
    .sort((a, b) => b.totals.views - a.totals.views);
}

export function perPlatform(latest: MetricSnapshot[]): { platform: Platform; label: string; views: number; rate: number }[] {
  const map = new Map<Platform, MetricSnapshot[]>();
  for (const s of latest) map.set(s.platform, [...(map.get(s.platform) ?? []), s]);
  return [...map.entries()]
    .map(([platform, snaps]) => {
      const t = sumTotals(snaps);
      return { platform, label: PLATFORM_MAP[platform].label, views: t.views, rate: t.rate };
    })
    .sort((a, b) => b.views - a.views);
}

export function perCategory(perf: ContentPerf[]): { category: Category; label: string; emoji: string; avgViews: number; rate: number; count: number; saveRate: number }[] {
  const map = new Map<Category, ContentPerf[]>();
  for (const p of perf) map.set(p.item.category, [...(map.get(p.item.category) ?? []), p]);
  return [...map.entries()]
    .map(([category, list]) => {
      const t = sumTotals(list.map((l) => l.totals));
      return {
        category,
        label: CATEGORY_MAP[category].label,
        emoji: CATEGORY_MAP[category].emoji,
        avgViews: t.views / list.length,
        rate: t.rate,
        saveRate: t.views ? t.saves / t.views : 0,
        count: list.length,
      };
    })
    .sort((a, b) => b.avgViews - a.avgViews);
}

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

export function perWeekday(perf: ContentPerf[]): { day: string; avgViews: number; count: number }[] {
  const buckets = WEEKDAYS.map((day) => ({ day, total: 0, count: 0 }));
  for (const p of perf) {
    const date = p.item.publishDate ?? p.item.publishedAt?.slice(0, 10);
    if (!date) continue;
    const b = buckets[getDay(parseISO(date))];
    b.total += p.totals.views;
    b.count += 1;
  }
  // Monday-first reads more naturally for a posting schedule.
  return [...buckets.slice(1), buckets[0]].map((b) => ({ day: b.day, avgViews: b.count ? b.total / b.count : 0, count: b.count }));
}

// ───────────────────────── Followers ─────────────────────────
export function followerSeries(logs: FollowerLog[]): { platforms: Platform[]; rows: Record<string, number | string>[] } {
  const platforms = Array.from(new Set(logs.map((l) => l.platform)));
  const dates = Array.from(new Set(logs.map((l) => l.date))).sort();
  const last: Partial<Record<Platform, number>> = {};
  const rows = dates.map((date) => {
    const row: Record<string, number | string> = { date, label: format(parseISO(date), 'd MMM') };
    for (const p of platforms) {
      const hit = logs.find((l) => l.date === date && l.platform === p);
      if (hit) last[p] = hit.count;
      if (last[p] !== undefined) row[p] = last[p] as number;
    }
    return row;
  });
  return { platforms, rows };
}

// ───────────────────────── Insights ─────────────────────────
export function buildInsights(perf: ContentPerf[]): string[] {
  const out: string[] = [];
  if (perf.length === 0) return out;
  const cats = perCategory(perf);
  if (cats.length >= 2) {
    const [top, second] = cats;
    const ratio = second.avgViews ? top.avgViews / second.avgViews : 0;
    if (ratio >= 1.15) out.push(`${top.emoji} ${top.label} posts average ${ratio.toFixed(1)}× the views of ${second.label.toLowerCase()} posts.`);
    const bestSaves = [...cats].sort((a, b) => b.saveRate - a.saveRate)[0];
    out.push(`💾 ${bestSaves.label} content gets saved the most (${(bestSaves.saveRate * 100).toFixed(1)}% of viewers) — lean into recipe & guide formats there.`);
  }
  const days = perWeekday(perf).filter((d) => d.count > 0);
  if (days.length >= 2) {
    const best = [...days].sort((a, b) => b.avgViews - a.avgViews)[0];
    out.push(`📅 ${best.day} has been your strongest posting day so far.`);
  }
  const short = perf.filter((p) => ['reel', 'short'].includes(p.item.format));
  const long = perf.filter((p) => p.item.format === 'long');
  if (short.length && long.length) {
    const s = sumTotals(short.map((p) => p.totals)).views / short.length;
    const l = sumTotals(long.map((p) => p.totals)).views / long.length;
    if (s > l * 1.2) out.push(`⚡ Short-form averages ${(s / l).toFixed(1)}× more views — use reels as trailers for your long videos.`);
    else if (l > s * 1.2) out.push(`🎬 Long-form is outperforming short-form — your audience wants depth.`);
  }
  const top = perf[0];
  if (top) out.push(`🏆 “${top.item.title}” is your top performer with ${Math.round(top.totals.views).toLocaleString('en-US')} views. Consider a part 2!`);
  return out;
}

import { format, parseISO } from 'date-fns';
import { COLLAB_STATUS_MAP, STAGE_MAP } from './constants';
import type { AppSettings, Channel, Collab, ContentItem, Contacts, Task } from './types';
import { daysUntil, formatCount, friendlyDate, todayStr } from './utils';
import type { Totals } from './analytics';
import { authHeaders } from './auth';

export interface ServerHealth {
  online: boolean;
  channels: Record<Channel, boolean>;
  scheduler?: { dailyDigest: boolean; nextDigestAt?: string | null; lastSyncAt?: string | null };
}

export interface SendResult {
  channel: Channel;
  ok: boolean;
  id?: string;
  error?: string;
}

// The live site talks to the Render API unless Settings points somewhere else; locally, '' goes through the Vite /api proxy.
const DEFAULT_API = import.meta.env.PROD ? 'https://cook-api-atci.onrender.com' : '';

export const apiBase = (s: Pick<AppSettings, 'serverUrl'>) => (s.serverUrl || DEFAULT_API).replace(/\/+$/, '');

export interface ServerConfig {
  base: string;
  key?: string;
}

export const serverOf = (s: Pick<AppSettings, 'serverUrl' | 'serverKey'>): ServerConfig => ({
  base: apiBase(s),
  key: s.serverKey?.trim() || undefined,
});

async function fetchJSON<T>(url: string, init: RequestInit = {}, timeoutMs = 8000, key?: string): Promise<T> {
  const ctrl = new AbortController();
  const timer = window.setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const headers: Record<string, string> = { 'Content-Type': 'application/json', ...authHeaders() };
    if (key) headers['x-api-key'] = key;
    const res = await fetch(url, { ...init, signal: ctrl.signal, headers });
    const body = (await res.json().catch(() => ({}))) as T & { error?: string };
    if (!res.ok) throw new Error(body?.error || `Server responded ${res.status}`);
    return body;
  } finally {
    window.clearTimeout(timer);
  }
}

export async function checkServer(server: ServerConfig): Promise<ServerHealth> {
  try {
    const data = await fetchJSON<Omit<ServerHealth, 'online'>>(`${server.base}/api/health`, {}, 4000, server.key);
    if (!data?.channels) throw new Error('Not the studio server');
    return { online: true, channels: data.channels, scheduler: data.scheduler };
  } catch {
    return { online: false, channels: { email: false, sms: false, whatsapp: false } };
  }
}

export async function sendViaServer(
  server: ServerConfig,
  payload: { channels: Channel[]; to: Contacts; subject: string; message: string },
): Promise<SendResult[]> {
  const data = await fetchJSON<{ results: SendResult[] }>(
    `${server.base}/api/notify`,
    { method: 'POST', body: JSON.stringify(payload) },
    20000,
    server.key,
  );
  return data.results;
}

export interface SyncPayload {
  creatorName: string;
  contacts: Contacts;
  channels: Record<Channel, boolean>;
  automation: AppSettings['automation'];
  timezoneOffset: number;
  snapshot: {
    tasks: { id: string; title: string; dueDate?: string; done: boolean }[];
    contents: { id: string; title: string; stage: string; shootDate?: string; publishDate?: string }[];
    collabs: { id: string; brand: string; status: string; dueDate?: string }[];
  };
}

export async function syncToServer(server: ServerConfig, payload: SyncPayload) {
  return fetchJSON<{ ok: boolean; nextDigestAt?: string }>(
    `${server.base}/api/sync`,
    { method: 'POST', body: JSON.stringify(payload) },
    8000,
    server.key,
  );
}

// ───────────────────────── No-server fallbacks ─────────────────────────
const digits = (s: string) => s.replace(/[^\d]/g, '');

export const whatsappLink = (number: string, text: string) =>
  `https://wa.me/${digits(number)}?text=${encodeURIComponent(text)}`;

export const smsLink = (number: string, text: string) =>
  `sms:${number.replace(/[^\d+]/g, '')}?&body=${encodeURIComponent(text)}`;

export const mailtoLink = (email: string, subject: string, body: string) =>
  `mailto:${email}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;

// ───────────────────────── Message builders ─────────────────────────
export function buildDailyDigest(
  name: string,
  data: { tasks: Task[]; contents: ContentItem[]; collabs: Collab[] },
): { subject: string; message: string } {
  const today = todayStr();
  const open = data.tasks.filter((t) => !t.done);
  const dueToday = open.filter((t) => t.dueDate === today);
  const overdue = open.filter((t) => t.dueDate && t.dueDate < today);
  const soon = data.contents
    .filter((c) => c.stage !== 'published')
    .flatMap((c) => [
      c.shootDate ? { when: c.shootDate, text: `🎬 Shoot: ${c.title}` } : null,
      c.publishDate ? { when: c.publishDate, text: `🚀 Publish: ${c.title}` } : null,
    ])
    .filter((x): x is { when: string; text: string } => !!x)
    .filter((x) => {
      const d = daysUntil(x.when);
      return d !== undefined && d >= 0 && d <= 3;
    })
    .sort((a, b) => a.when.localeCompare(b.when));
  const editing = data.contents.filter((c) => c.stage === 'edit');
  const deals = data.collabs.filter((c) => c.dueDate && c.status !== 'paid' && (daysUntil(c.dueDate) ?? 99) <= 5);

  const lines: string[] = [];
  lines.push(`☀️ Good morning ${name}! Here's your studio digest for ${format(new Date(), 'EEE, d MMM')}.`);
  lines.push('');
  lines.push(`✅ Today: ${dueToday.length} task${dueToday.length === 1 ? '' : 's'}`);
  dueToday.slice(0, 6).forEach((t) => lines.push(`   • ${t.title}`));
  if (overdue.length) {
    lines.push(`⚠️ Overdue: ${overdue.length}`);
    overdue.slice(0, 4).forEach((t) => lines.push(`   • ${t.title} (${friendlyDate(t.dueDate)})`));
  }
  if (soon.length) {
    lines.push('');
    lines.push('📆 Next 3 days');
    soon.slice(0, 6).forEach((s) => lines.push(`   • ${friendlyDate(s.when)} — ${s.text}`));
  }
  if (editing.length) {
    lines.push('');
    lines.push('✂️ On the editing desk');
    editing.slice(0, 4).forEach((c) => lines.push(`   • ${c.title} — ${c.editing.progress}%`));
  }
  if (deals.length) {
    lines.push('');
    lines.push('💼 Brand deadlines');
    deals.forEach((d) => lines.push(`   • ${d.brand} (${COLLAB_STATUS_MAP[d.status].label}) — ${friendlyDate(d.dueDate)}`));
  }
  lines.push('');
  lines.push('Have a delicious day of creating! 🍳✈️');
  return { subject: `Your studio digest — ${format(new Date(), 'd MMM')}`, message: lines.join('\n') };
}

export function buildWeeklyReport(
  name: string,
  week: Totals,
  prev: Totals,
  published: ContentItem[],
  topTitle?: string,
): { subject: string; message: string } {
  const delta = (a: number, b: number) => (b > 0 ? `${a >= b ? '▲' : '▼'} ${Math.abs(((a - b) / b) * 100).toFixed(0)}%` : '—');
  const lines = [
    `📊 Weekly report for ${name}`,
    '',
    `👀 Views: ${formatCount(week.views)} (${delta(week.views, prev.views)} vs last week)`,
    `❤️ Likes: ${formatCount(week.likes)}`,
    `💬 Comments: ${formatCount(week.comments)}`,
    `🔁 Shares: ${formatCount(week.shares)}`,
    `💾 Saves: ${formatCount(week.saves)}`,
    `⚡ Engagement rate: ${(week.rate * 100).toFixed(1)}%`,
    '',
    `🚀 Published this week: ${published.length}`,
    ...published.slice(0, 5).map((c) => `   • ${c.title}`),
  ];
  if (topTitle) lines.push('', `🏆 Top performer: ${topTitle}`);
  lines.push('', 'Keep cooking, keep wandering! ✨');
  return { subject: `Weekly creator report — ${format(new Date(), 'd MMM')}`, message: lines.join('\n') };
}

export function buildDeadlineAlert(contents: ContentItem[]): { subject: string; message: string } {
  const upcoming = contents
    .filter((c) => c.stage !== 'published' && c.publishDate)
    .sort((a, b) => (a.publishDate ?? '').localeCompare(b.publishDate ?? ''))
    .slice(0, 5);
  const lines = ['⏰ Upcoming publish deadlines', ''];
  if (!upcoming.length) lines.push('Nothing scheduled — time to plan something tasty!');
  upcoming.forEach((c) =>
    lines.push(`• ${friendlyDate(c.publishDate)} (${format(parseISO(c.publishDate as string), 'd MMM')}) — ${c.title} [${STAGE_MAP[c.stage].label}]`),
  );
  return { subject: 'Upcoming deadlines', message: lines.join('\n') };
}

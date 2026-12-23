import { clsx, type ClassValue } from 'clsx';
import { twMerge } from 'tailwind-merge';
import {
  differenceInCalendarDays,
  format,
  formatDistanceToNowStrict,
  isToday,
  isTomorrow,
  isYesterday,
  parseISO,
} from 'date-fns';

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

/** Random id — falls back when crypto.randomUUID is unavailable (non-HTTPS LAN access). */
export function uid(): string {
  if (typeof crypto !== 'undefined' && 'randomUUID' in crypto) {
    return crypto.randomUUID();
  }
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

export const nowISO = () => new Date().toISOString();
export const toDateStr = (d: Date) => format(d, 'yyyy-MM-dd');
export const todayStr = () => toDateStr(new Date());

export function addDaysStr(days: number, from: Date = new Date()): string {
  const d = new Date(from);
  d.setDate(d.getDate() + days);
  return toDateStr(d);
}

/** "Today", "Tomorrow", "Friday", "12 Jan" … */
export function friendlyDate(s?: string): string {
  if (!s) return '';
  const d = parseISO(s);
  if (isToday(d)) return 'Today';
  if (isTomorrow(d)) return 'Tomorrow';
  if (isYesterday(d)) return 'Yesterday';
  const diff = differenceInCalendarDays(d, new Date());
  if (diff > 0 && diff < 7) return format(d, 'EEEE');
  return format(d, 'd MMM');
}

export function daysUntil(s?: string): number | undefined {
  return s ? differenceInCalendarDays(parseISO(s), new Date()) : undefined;
}

export function isOverdue(s?: string): boolean {
  const d = daysUntil(s);
  return d !== undefined && d < 0;
}

export function timeAgo(iso: string): string {
  try {
    return formatDistanceToNowStrict(parseISO(iso), { addSuffix: true });
  } catch {
    return '';
  }
}

/** Display alias for who updated a row (requested account nicknames). */
export function actorAlias(name?: string): string {
  const raw = String(name || '').trim();
  if (!raw) return '';
  const key = raw.toLowerCase();
  if (key === 'sital') return 'bubu';
  if (key === 'asrumochan') return 'dudu';
  return raw;
}

/** 1,284 / 12.9K / 4.2M — full under 10,000, compact above. */
export function formatCount(n: number): string {
  if (!Number.isFinite(n)) return '0';
  if (Math.abs(n) < 10000) return Math.round(n).toLocaleString('en-US');
  return new Intl.NumberFormat('en', { notation: 'compact', maximumFractionDigits: 1 }).format(n);
}

export function formatMoney(n: number, symbol = '₹'): string {
  const abs = Math.abs(n);
  const body =
    abs < 100000
      ? Math.round(abs).toLocaleString('en-IN')
      : new Intl.NumberFormat('en', { notation: 'compact', maximumFractionDigits: 1 }).format(abs);
  return `${n < 0 ? '−' : ''}${symbol}${body}`;
}

export function pct(n: number, digits = 1): string {
  if (!Number.isFinite(n)) return '0%';
  return `${(n * 100).toFixed(digits)}%`;
}

export function bytes(n?: number): string {
  if (!n) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB'];
  let i = 0;
  let v = n;
  while (v >= 1024 && i < units.length - 1) {
    v /= 1024;
    i++;
  }
  return `${v.toFixed(v < 10 && i > 0 ? 1 : 0)} ${units[i]}`;
}

export function clamp(n: number, min: number, max: number) {
  return Math.min(max, Math.max(min, n));
}

export function sumBy<T>(arr: T[], fn: (t: T) => number): number {
  return arr.reduce((acc, t) => acc + (fn(t) || 0), 0);
}

export function greeting(): string {
  const h = new Date().getHours();
  if (h < 5) return 'Burning the midnight oil';
  if (h < 12) return 'Good morning';
  if (h < 17) return 'Good afternoon';
  return 'Good evening';
}

export function wordCount(text: string): number {
  const t = text.trim();
  return t ? t.split(/\s+/).length : 0;
}

/** Spoken duration of a script at a given words-per-minute pace → "1:24". */
export function speakTime(words: number, wpm = 150): string {
  const secs = Math.round((words / wpm) * 60);
  return `${Math.floor(secs / 60)}:${String(secs % 60).padStart(2, '0')}`;
}

export function youtubeId(url?: string): string | null {
  if (!url) return null;
  const m = url.match(/(?:youtube\.com\/(?:watch\?(?:.*&)?v=|shorts\/|embed\/|live\/)|youtu\.be\/)([A-Za-z0-9_-]{11})/);
  return m ? m[1] : null;
}

export const isImageUrl = (url: string) => /\.(png|jpe?g|gif|webp|avif|svg)(\?.*)?$/i.test(url);
export const isVideoFileUrl = (url: string) => /\.(mp4|webm|mov|m4v|ogv)(\?.*)?$/i.test(url);
export const isAudioFileUrl = (url: string) => /\.(mp3|wav|m4a|aac|ogg|flac)(\?.*)?$/i.test(url);

/** What a pasted link points to, for the media vault. */
export function linkKind(url: string): 'image' | 'video' | 'link' {
  if (isImageUrl(url)) return 'image';
  if (youtubeId(url) || isVideoFileUrl(url) || /vimeo\.com|instagram\.com\/(reel|p)\//i.test(url)) return 'video';
  return 'link';
}

export function hostname(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, '');
  } catch {
    return url;
  }
}

export function isValidUrl(url: string): boolean {
  try {
    const u = new URL(url);
    return u.protocol === 'http:' || u.protocol === 'https:';
  } catch {
    return false;
  }
}

export async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    const ok = document.execCommand('copy');
    ta.remove();
    return ok;
  }
}

export function downloadBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1500);
}

export function shuffle<T>(arr: T[]): T[] {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

export function pick<T>(arr: T[]): T {
  return arr[Math.floor(Math.random() * arr.length)];
}

/** Read a "R G B" CSS variable (e.g. --brand) and return #rrggbb. */
export function cssVarHex(name: string, fallback = '#ee7c36'): string {
  if (typeof window === 'undefined') return fallback;
  const raw = getComputedStyle(document.documentElement).getPropertyValue(name).trim();
  const parts = raw.split(/\s+/).map(Number);
  if (parts.length < 3 || parts.some((p) => Number.isNaN(p))) return fallback;
  return `#${parts
    .slice(0, 3)
    .map((p) => p.toString(16).padStart(2, '0'))
    .join('')}`;
}

/** Deterministic PRNG so demo data looks the same on every load. */
export function mulberry32(seed: number) {
  let a = seed;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Strip scripts, embeds and inline handlers before rendering stored HTML. */
export function sanitizeHtml(html: string): string {
  if (typeof DOMParser === 'undefined') return '';
  const doc = new DOMParser().parseFromString(html, 'text/html');
  doc.querySelectorAll('script, style, iframe, object, embed, link, meta').forEach((el) => el.remove());
  doc.body.querySelectorAll('*').forEach((el) => {
    for (const attr of [...el.attributes]) {
      const name = attr.name.toLowerCase();
      const value = attr.value.trim().toLowerCase();
      if (name.startsWith('on') || ((name === 'href' || name === 'src') && value.startsWith('javascript:'))) {
        el.removeAttribute(attr.name);
      }
    }
  });
  return doc.body.innerHTML;
}

export function initials(name: string): string {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase() ?? '')
    .join('');
}

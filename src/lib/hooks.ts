import { useEffect, useMemo, useRef, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { useAuth } from './auth';
import { db, defaultSettings } from './db';
import type {
  AppSettings,
  AudioTrack,
  Collab,
  ContentItem,
  FollowerLog,
  Idea,
  MediaAsset,
  MetricSnapshot,
  Script,
  Task,
  Trip,
} from './types';

// ───────────────────────── Live queries ─────────────────────────
const EMPTY: never[] = [];

export const useContents = () => useLiveQuery(() => db.contents.toArray(), [], EMPTY as ContentItem[]);
export const useTasks = () => useLiveQuery(() => db.tasks.toArray(), [], EMPTY as Task[]);
export const useScripts = () => useLiveQuery(() => db.scripts.orderBy('updatedAt').reverse().toArray(), [], EMPTY as Script[]);
export const useAudio = () => useLiveQuery(() => db.audio.orderBy('createdAt').reverse().toArray(), [], EMPTY as AudioTrack[]);
export const useMedia = () => useLiveQuery(() => db.media.orderBy('createdAt').reverse().toArray(), [], EMPTY as MediaAsset[]);
export const useMetrics = () => useLiveQuery(() => db.metrics.toArray(), [], EMPTY as MetricSnapshot[]);
export const useFollowers = () => useLiveQuery(() => db.followers.orderBy('date').toArray(), [], EMPTY as FollowerLog[]);
export const useIdeas = () => useLiveQuery(() => db.ideas.orderBy('createdAt').reverse().toArray(), [], EMPTY as Idea[]);
export const useCollabs = () => useLiveQuery(() => db.collabs.toArray(), [], EMPTY as Collab[]);
export const useTrips = () => useLiveQuery(() => db.trips.orderBy('createdAt').toArray(), [], EMPTY as Trip[]);

/** `undefined` while loading, `null` if the user hasn't onboarded yet. */
export function useSettingsRow() {
  return useLiveQuery(async () => (await db.settings.get('app')) ?? null, []);
}

/** Always returns usable settings (defaults until loaded). While signed in, the account name is the creator name. */
export function useSettings(): AppSettings {
  const row = useSettingsRow();
  const fallback = useRef(defaultSettings());
  const accountName = useAuth((s) => s.user?.name);
  const settings = row ?? fallback.current;
  return useMemo(() => (accountName ? { ...settings, creatorName: accountName } : settings), [settings, accountName]);
}

// ───────────────────────── Blob URLs ─────────────────────────
// IndexedDB hands back a new Blob object on every query; caching by id keeps
// thumbnails from flickering whenever an unrelated field changes.
const urlCache = new Map<string, string>();

export function blobUrl(key: string, blob?: Blob): string | undefined {
  if (!blob) return undefined;
  const cached = urlCache.get(key);
  if (cached) return cached;
  const url = URL.createObjectURL(blob);
  urlCache.set(key, url);
  return url;
}

export function releaseBlobUrl(key: string) {
  const url = urlCache.get(key);
  if (url) {
    URL.revokeObjectURL(url);
    urlCache.delete(key);
  }
}

// ───────────────────────── Misc hooks ─────────────────────────
export function useDebouncedCallback<A extends unknown[]>(fn: (...args: A) => void, delay = 500) {
  const fnRef = useRef(fn);
  const timer = useRef<number>();
  fnRef.current = fn;
  useEffect(() => () => window.clearTimeout(timer.current), []);
  return (...args: A) => {
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => fnRef.current(...args), delay);
  };
}

export function useNow(intervalMs = 60_000) {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const t = window.setInterval(() => setNow(new Date()), intervalMs);
    return () => window.clearInterval(t);
  }, [intervalMs]);
  return now;
}

export function useMediaQuery(query: string) {
  const [matches, setMatches] = useState(() =>
    typeof window !== 'undefined' ? window.matchMedia(query).matches : false,
  );
  useEffect(() => {
    const mq = window.matchMedia(query);
    const onChange = () => setMatches(mq.matches);
    onChange();
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, [query]);
  return matches;
}

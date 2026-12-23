import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useAuth } from './auth';
import { DEFAULT_STAGES, STAGE_COLORS } from './constants';
import { db, defaultSettings } from './db';
import { useLiveQuery } from './live';
import type {
  AppSettings,
  AudioTrack,
  ContentItem,
  Idea,
  MediaAsset,
  PipelineStage,
  Script,
  Stage,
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
export const useIdeas = () => useLiveQuery(() => db.ideas.orderBy('createdAt').reverse().toArray(), [], EMPTY as Idea[]);
export const useTrips = () => useLiveQuery(() => db.trips.orderBy('createdAt').toArray(), [], EMPTY as Trip[]);

// ───────────────────────── Pipeline stages ─────────────────────────
export type StageView = PipelineStage & { dot: string; chip: string };

// Only the colour classes come from the palette: its `label` is the colour's name ("Violet"), not the stage's.
const withColors = (s: PipelineStage): StageView => {
  const { dot, chip } = STAGE_COLORS[s.color] ?? STAGE_COLORS.stone;
  return { ...s, dot, chip };
};
const DEFAULT_VIEWS = DEFAULT_STAGES.map((s) => withColors({ ...s, createdAt: '' }));

/** This account's pipeline stages in order (the defaults until they've loaded). */
export function useStages(): StageView[] {
  const rows = useLiveQuery(() => db.pipeline.orderBy('order').toArray(), [], EMPTY as PipelineStage[]);
  return useMemo(() => (rows.length ? rows.map(withColors) : DEFAULT_VIEWS), [rows]);
}

/** Looks up a stage by id; a stage that no longer exists shows as "Unknown stage". */
export function useStageLookup(): (id: Stage) => StageView {
  const stages = useStages();
  return useMemo(() => {
    const byId = new Map(stages.map((s) => [s.id, s]));
    return (id: Stage) => byId.get(id) ?? withColors({ id, label: 'Unknown stage', emoji: '❔', color: 'stone', order: 999, createdAt: '' });
  }, [stages]);
}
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
// Object URLs for files that are still uploading (cached by id so previews don't flicker on every change).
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
/**
 * Calls `fn` once calls stop for `delay` ms. A call still waiting runs right away when the component unmounts
 * or the app goes to the background, so the last edit is never dropped.
 */
export function useDebouncedCallback<A extends unknown[]>(fn: (...args: A) => void, delay = 500) {
  const fnRef = useRef(fn);
  const timer = useRef<number>();
  const waiting = useRef<A | null>(null);
  fnRef.current = fn;

  const runNow = useCallback(() => {
    window.clearTimeout(timer.current);
    const args = waiting.current;
    waiting.current = null;
    if (args) fnRef.current(...args);
  }, []);

  useEffect(() => {
    const onHide = () => {
      if (document.visibilityState === 'hidden') runNow();
    };
    document.addEventListener('visibilitychange', onHide);
    return () => {
      document.removeEventListener('visibilitychange', onHide);
      runNow();
    };
  }, [runNow]);

  return (...args: A) => {
    waiting.current = args;
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(runNow, delay);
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

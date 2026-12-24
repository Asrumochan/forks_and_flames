import { ensurePipeline } from './actions';
import { CLIENT_ID, abortStaleRequests, api } from './api';
import { authHeaders, useAuth } from './auth';
import { API_BASE } from './config';
import {
  applyRemoteChange,
  currentWriteSeq,
  db,
  discardPending,
  flush,
  forgetWritesUpTo,
  hasUnsavedChanges,
  idsWrittenSince,
  onChangesSaved,
  remoteName,
  restoreUnsavedChanges,
  isSaveFailing,
  resumeUploads,
  sendStuckChanges,
  setLive,
  trackFetch,
  unsavedIds,
  useSyncStatus,
  type Row,
} from './db';
import { migrateLegacyData } from './legacy';

/** How often an open studio checks for changes made on other devices when the live connection is down. */
const REFRESH_EVERY_MS = 60_000;
/** With the live connection up, changes arrive on their own; a full check this often is just a safety net. */
const SAFETY_CHECK_MS = 5 * 60_000;
/** How often changes that couldn't be saved are tried again. */
const RETRY_EVERY_MS = 20_000;
/** The server sends a heartbeat every 25 s; a live connection silent for longer than this is dead. */
const LIVE_SILENT_MS = 35_000;

let loaded = false;
let loading: Promise<void> | null = null;

type DataResponse = Record<string, unknown> & {
  _meta?: { serverTime: number; full: boolean };
  changes?: Record<string, Row[]>;
  deleted?: Record<string, string[]>;
};
type CollectionResponse = { rows: Row[]; _meta?: { serverTime?: number; collection?: string } };

/** Server time of the data in memory: the next fetch asks only for what changed after it. */
let lastServerTime: number | null = null;

/**
 * Brings the data in memory up to date with MongoDB: just the changes since the last fetch, or everything the
 * first time. Changes made on this device after `since` stay as they are on screen.
 */
async function pullAll(since = currentWriteSeq()) {
  const data = lastServerTime
    ? await api<DataResponse>('GET', `/data?since=${lastServerTime}`)
    : null;
  const meta = data?._meta;
  let fullRows: Record<string, Row[]> | null = null;
  const fullFetch = !lastServerTime;
  if (fullFetch) {
    const responses = await Promise.all(
      db.tables.map(async (table) => {
        const name = remoteName(table.name);
        const payload = await api<Row[] | CollectionResponse>('GET', `/${name}?withMeta=1`);
        if (Array.isArray(payload)) return [name, payload, null] as const;
        return [name, payload.rows, payload._meta?.serverTime ?? null] as const;
      }),
    );
    fullRows = Object.fromEntries(responses.map(([name, rows]) => [name, rows]));
    const knownTimes = responses.map(([, , t]) => t).filter((t): t is number => Number.isFinite(t));
    if (knownTimes.length) lastServerTime = Math.max(...knownTimes);
  }
  for (const table of db.tables) {
    const name = remoteName(table.name);
    const keep = new Set([...unsavedIds(table.name), ...idsWrittenSince(table.name, since)]);
    if (fullFetch) table.load((fullRows?.[name] as Row[] | undefined) ?? [], [...keep]);
    else if (!meta || meta.full) table.load((data?.[name] as Row[] | undefined) ?? [], [...keep]);
    else table.applyRemote(data.changes?.[name] ?? [], data.deleted?.[name] ?? [], keep);
  }
  if (meta?.serverTime) lastServerTime = meta.serverTime;
  else if (!lastServerTime) lastServerTime = null; // a server without `_meta` always sends everything
  forgetWritesUpTo(since);
}

/** Loads the signed-in account's studio from MongoDB into memory. Nothing is kept on the device. */
export function loadStudio(): Promise<void> {
  if (!loading) {
    loading = (async () => {
      await migrateLegacyData();
      await trackFetch(() => pullAll(), true);
      // Changes the phone closed the app on before they reached the server go out now.
      restoreUnsavedChanges();
      await ensurePipeline();
      loaded = true;
      startLive();
    })().finally(() => {
      loading = null;
    });
  }
  return loading;
}

let running: Promise<boolean> | null = null;
let fetchStarted = false;
let queued: Promise<boolean> | null = null;
let queuedQuiet = true;
let queuedFresh = false;

async function runSync(quiet: boolean, mustFetch: boolean): Promise<boolean> {
  fetchStarted = false;
  // Counted before saving, so anything edited from here on stays on screen when the fresh data arrives.
  const since = currentWriteSeq();
  try {
    // A save cancelled on coming back to the app is resent at once (see db.flush): wait for that attempt too.
    let saved = await flush();
    if (!saved && !isSaveFailing()) saved = await flush();
    if (!saved) return false;
    // While live updates are on, a routine automatic check only needs to save: other devices' changes arrive on
    // their own. Catching up after a gap (reconnecting, coming back to the app) always fetches.
    if (quiet && !mustFetch && useSyncStatus.getState().live) return true;
    fetchStarted = true;
    await trackFetch(() => pullAll(since), quiet);
    return true;
  } catch {
    return false; // offline or the server is asleep: keep what's on screen (the sync button says so)
  } finally {
    running = null;
    fetchStarted = false;
  }
}

/**
 * Saves this device's changes, then fetches the latest data (so edits from other devices show up).
 * Resolves true when everything is in sync. `quiet` runs (the automatic ones) don't show "Syncing...".
 * `fresh` guarantees a run that starts from now (coming back to the app, when a running one may be stuck).
 */
export function syncNow(quiet = false, fresh = false): Promise<boolean> {
  if (!loaded || !useAuth.getState().token) return Promise.resolve(false);
  if (!running) return (running = runSync(quiet, fresh));
  // The running sync hasn't fetched yet, so what it fetches will already include this request's changes.
  if (!fetchStarted && !fresh) return running;
  // It's mid-fetch: run once more afterwards, so the result is never older than this request.
  queuedQuiet = queued ? queuedQuiet && quiet : quiet;
  queuedFresh = queued ? queuedFresh || fresh : fresh;
  if (!queued) {
    queued = running.then(() => {
      queued = null;
      return syncNow(queuedQuiet, queuedFresh);
    });
  }
  return queued;
}

// A local save is already confirmed by db.flush(); live events (or periodic checks) keep the rest up to date.
onChangesSaved(() => undefined);

// ───────────────────────── Live updates from the account's other devices ─────────────────────────
type LiveEvent =
  | { type: 'hello' }
  | { type: 'refresh'; from?: string | null }
  | { type: 'change'; collection: string; put?: Row[]; delete?: string[]; from?: string | null };

let liveCtrl: AbortController | null = null;
let liveRetry: number | undefined;
let liveFailures = 0;
let lastLiveActivity = 0;

function onLiveEvent(event: LiveEvent) {
  if ('from' in event && event.from && event.from === CLIENT_ID) return; // this device's own change
  if (event.type === 'hello') {
    liveFailures = 0;
    setLive(true);
    // Catch up on anything saved elsewhere while this device wasn't listening.
    const { checkedAt } = useSyncStatus.getState();
    if (!running && (!checkedAt || Date.now() - checkedAt > 5_000)) void syncNow(true, true);
    return;
  }
  if (event.type === 'change' && applyRemoteChange(event.collection, event.put ?? [], event.delete ?? [])) return;
  void syncNow(true); // "refresh" (a big change) or something this version doesn't know: fetch everything
}

/** Reads the server's event stream (GET /api/events) until it ends. */
async function listen(signal: AbortSignal) {
  const res = await fetch(`${API_BASE}/api/events`, {
    headers: { ...authHeaders(), 'X-Client-Id': CLIENT_ID, Accept: 'text/event-stream' },
    cache: 'no-store',
    signal,
  });
  if (!res.ok || !res.body) throw Object.assign(new Error(`Live updates unavailable (${res.status})`), { status: res.status });
  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  lastLiveActivity = Date.now();
  for (;;) {
    const { value, done } = await reader.read();
    if (done) return;
    lastLiveActivity = Date.now(); // events and heartbeats both count
    buffer += decoder.decode(value, { stream: true });
    let end = buffer.indexOf('\n\n');
    while (end >= 0) {
      const data = buffer
        .slice(0, end)
        .split('\n')
        .filter((line) => line.startsWith('data:'))
        .map((line) => line.slice(5).trimStart())
        .join('\n');
      buffer = buffer.slice(end + 2);
      end = buffer.indexOf('\n\n');
      if (!data) continue; // heartbeat
      try {
        onLiveEvent(JSON.parse(data) as LiveEvent);
      } catch (err) {
        console.error('Could not apply a live update', err);
      }
    }
  }
}

/** Opens the live connection (signed in, loaded and on screen) and reopens it whenever it drops. */
function startLive() {
  if (liveCtrl || !loaded || !useAuth.getState().token || document.visibilityState !== 'visible') return;
  window.clearTimeout(liveRetry);
  const ctrl = new AbortController();
  liveCtrl = ctrl;
  listen(ctrl.signal)
    .then(
      () => undefined,
      (err: { status?: number }) => err,
    )
    .then((err) => {
      if (liveCtrl === ctrl) liveCtrl = null;
      setLive(false);
      if (ctrl.signal.aborted) return;
      liveFailures += 1;
      // A server without live updates answers 404: check back rarely. Otherwise retry after 2 s, 4 s, ... up to 30 s.
      const delay = err?.status === 404 ? 5 * 60_000 : Math.min(30_000, 2_000 * 2 ** Math.min(liveFailures - 1, 4));
      liveRetry = window.setTimeout(startLive, delay);
    });
}

function stopLive() {
  window.clearTimeout(liveRetry);
  liveCtrl?.abort();
  liveCtrl = null;
  setLive(false);
}

/**
 * Replaces a live connection that has gone silent (phones drop them while the app is in the background).
 * `now` also opens one right away if there is none (instead of waiting for the next retry).
 */
function reviveLive(now = false) {
  if (liveCtrl && Date.now() - lastLiveActivity > LIVE_SILENT_MS) {
    stopLive();
    startLive();
  } else if (now) startLive();
}

/**
 * The app is back on screen (or back online): cancel requests the phone left hanging, reconnect live updates and
 * fetch whatever changed while it was away.
 */
function onResume() {
  abortStaleRequests();
  reviveLive(true);
  resumeUploads();
  void syncNow(true, true);
}

/** Clears the studio from memory (signing out). */
export function resetStudio() {
  stopLive();
  loaded = false;
  lastServerTime = null;
  discardPending();
  for (const table of db.tables) table.reset();
}

useAuth.subscribe((state, prev) => {
  if (prev.token && !state.token) resetStudio();
});

if (typeof window !== 'undefined') {
  // Keep an open studio current, and keep trying to save changes the server didn't get.
  window.setInterval(() => {
    if (document.visibilityState !== 'visible') return;
    const { live, checkedAt } = useSyncStatus.getState();
    if (!live) void syncNow(true);
    else if (!checkedAt || Date.now() - checkedAt > SAFETY_CHECK_MS) void syncNow(true, true); // safety check
  }, REFRESH_EVERY_MS);
  window.setInterval(() => {
    if (useSyncStatus.getState().phase === 'unsaved') void flush();
    else sendStuckChanges();
    if (document.visibilityState === 'visible') reviveLive();
  }, RETRY_EVERY_MS);

  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') onResume();
    // Going to the background: send everything in one go, after open text fields have handed over their typing.
    else queueMicrotask(() => void flush());
  });
  window.addEventListener('online', onResume);
  window.addEventListener('beforeunload', (event) => {
    if (!hasUnsavedChanges()) return;
    event.preventDefault();
    event.returnValue = '';
  });
}

import { ensurePipeline } from './actions';
import { CLIENT_ID, api } from './api';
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

let loaded = false;
let loading: Promise<void> | null = null;

/** Replaces the data in memory with the server's, keeping changes made on this device after `since`. */
async function pullAll(since = currentWriteSeq()) {
  const data = await api<Record<string, Row[]>>('GET', '/data');
  for (const table of db.tables) {
    const keep = new Set([...unsavedIds(table.name), ...idsWrittenSince(table.name, since)]);
    table.load(data[remoteName(table.name)] ?? [], [...keep]);
  }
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

async function runSync(quiet: boolean): Promise<boolean> {
  fetchStarted = false;
  // Counted before saving, so anything edited from here on stays on screen when the fresh data arrives.
  const since = currentWriteSeq();
  try {
    if (!(await flush())) return false;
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
 * Resolves true when everything is in sync. `quiet` runs (the automatic ones) don't show "Syncing…".
 */
export function syncNow(quiet = false): Promise<boolean> {
  if (!loaded || !useAuth.getState().token) return Promise.resolve(false);
  if (!running) return (running = runSync(quiet));
  // The running sync hasn't fetched yet, so what it fetches will already include this request's changes.
  if (!fetchStarted) return running;
  // It's mid-fetch: run once more afterwards, so the result is never older than this request.
  queuedQuiet = queued ? queuedQuiet && quiet : quiet;
  if (!queued) {
    queued = running.then(() => {
      queued = null;
      return syncNow(queuedQuiet);
    });
  }
  return queued;
}

// Every update syncs: once a change has been saved, fetch the latest data too.
onChangesSaved(() => void syncNow());

// ───────────────────────── Live updates from the account's other devices ─────────────────────────
type LiveEvent =
  | { type: 'hello' }
  | { type: 'refresh'; from?: string | null }
  | { type: 'change'; collection: string; put?: Row[]; delete?: string[]; from?: string | null };

let liveCtrl: AbortController | null = null;
let liveRetry: number | undefined;
let liveFailures = 0;

function onLiveEvent(event: LiveEvent) {
  if ('from' in event && event.from && event.from === CLIENT_ID) return; // this device's own change
  if (event.type === 'hello') {
    liveFailures = 0;
    setLive(true);
    // Catch up on anything saved elsewhere while this device wasn't listening.
    const { checkedAt } = useSyncStatus.getState();
    if (!running && (!checkedAt || Date.now() - checkedAt > 5_000)) void syncNow(true);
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
  for (;;) {
    const { value, done } = await reader.read();
    if (done) return;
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
      // A server without live updates answers 404: check back rarely. Otherwise retry after 2 s, 4 s, … up to 30 s.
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

/** Clears the studio from memory (signing out). */
export function resetStudio() {
  stopLive();
  loaded = false;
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
    if (!live || !checkedAt || Date.now() - checkedAt > SAFETY_CHECK_MS) void syncNow(true);
  }, REFRESH_EVERY_MS);
  window.setInterval(() => {
    if (useSyncStatus.getState().phase === 'unsaved') void flush();
  }, RETRY_EVERY_MS);

  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') {
      startLive();
      void syncNow(true);
    }
    // Going to the background: send everything in one go, after open text fields have handed over their typing.
    else queueMicrotask(() => void flush());
  });
  window.addEventListener('online', () => {
    startLive();
    void syncNow(true);
  });
  window.addEventListener('beforeunload', (event) => {
    if (!hasUnsavedChanges()) return;
    event.preventDefault();
    event.returnValue = '';
  });
}

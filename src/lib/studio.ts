import { ensurePipeline } from './actions';
import { CLIENT_ID, abortStaleRequests } from './api';
import { authHeaders, useAuth } from './auth';
import { API_BASE } from './config';
import {
  closeStudio,
  hasPendingChanges,
  hasUnsavedFiles,
  isSyncRunning,
  openStudio,
  resumeUploads,
  saveLocalCopyNow,
  setLive,
  syncNow,
  useSyncStatus,
} from './db';
import { migrateLegacyData } from './legacy';

export { syncNow };

/** How often an open studio syncs, like Swad (live updates make changes from other devices instant in between). */
const REFRESH_EVERY_MS = 60_000;
/** How often changes that couldn't be saved are tried again. */
const RETRY_EVERY_MS = 20_000;
/** The server sends a heartbeat every 25 s; a live connection silent for longer than this is dead. */
const LIVE_SILENT_MS = 35_000;

let loaded = false;
let loading: Promise<void> | null = null;

/**
 * Opens the signed-in account's studio. Like Swad, the copy kept on this device shows straight away and syncs in
 * the background; only the first time on a device (no copy yet) does it wait for the server.
 */
export function loadStudio(): Promise<void> {
  if (!loading) {
    loading = (async () => {
      const hasCopy = await openStudio(useAuth.getState().user?.id ?? null);
      if (hasCopy) {
        void migrateLegacyData()
          .catch(() => undefined)
          .then(() => syncNow({ full: true }));
      } else {
        await migrateLegacyData();
        let ok = await syncNow({ full: true });
        // Cancelled because the app came back on screen (no error): a fresh attempt follows, so wait for it.
        if (!ok && !useSyncStatus.getState().error) ok = await syncNow({ full: true });
        if (!ok) throw new Error(useSyncStatus.getState().error ?? "Can't reach the server. Check your connection.");
      }
      await ensurePipeline();
      loaded = true;
      startLive();
    })().finally(() => {
      loading = null;
    });
  }
  return loading;
}

// ───────────────────────── Live updates from the account's other devices ─────────────────────────
// They don't carry data into the app any more: a message just means "something changed", and the same sync
// as everywhere else fetches it. One way in for every change keeps all devices consistent.
type LiveEvent = { type?: string; from?: string | null };

let liveCtrl: AbortController | null = null;
let liveRetry: number | undefined;
let liveFailures = 0;
let lastLiveActivity = 0;

function onLiveEvent(event: LiveEvent) {
  if (event.from && event.from === CLIENT_ID) return; // this device's own change
  if (event.type === 'hello') {
    liveFailures = 0;
    setLive(true);
    // Just connected: catch up on anything saved elsewhere meanwhile (unless a sync has only just done that).
    const { checkedAt } = useSyncStatus.getState();
    if (checkedAt && Date.now() - checkedAt < 5_000) return;
  }
  void syncNow({ quiet: true });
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
        console.error('Could not read a live update', err);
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
 * sync (sends what's waiting, fetches what changed while it was away).
 */
function onResume() {
  abortStaleRequests();
  reviveLive(true);
  resumeUploads();
  void syncNow({ quiet: true });
}

/** Clears the studio from memory and from this device (signing out). */
export function resetStudio() {
  stopLive();
  loaded = false;
  closeStudio();
}

useAuth.subscribe((state, prev) => {
  if (prev.token && !state.token) resetStudio();
});

if (typeof window !== 'undefined') {
  // Like Swad: sync once a minute while the app is on screen.
  window.setInterval(() => {
    if (document.visibilityState === 'visible') void syncNow({ quiet: true });
  }, REFRESH_EVERY_MS);
  // Keep trying to send changes the server didn't get, and replace a live connection that went silent.
  window.setInterval(() => {
    if (hasPendingChanges() && !isSyncRunning()) void syncNow({ quiet: true });
    if (document.visibilityState === 'visible') reviveLive();
  }, RETRY_EVERY_MS);

  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') onResume();
    // Going to the background: once open text fields have handed over their typing, send what's waiting and
    // update this device's copy.
    else {
      window.setTimeout(() => {
        if (hasPendingChanges()) void syncNow({ quiet: true });
        saveLocalCopyNow();
      }, 0);
    }
  });
  window.addEventListener('online', onResume);
  window.addEventListener('beforeunload', (event) => {
    // Changes are safe on this device; only files still uploading would be lost.
    if (!hasUnsavedFiles()) return;
    event.preventDefault();
    event.returnValue = '';
  });
}

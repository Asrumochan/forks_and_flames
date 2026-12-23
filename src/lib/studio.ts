import { ensurePipeline } from './actions';
import { api } from './api';
import { useAuth } from './auth';
import {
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
  trackFetch,
  unsavedIds,
  useSyncStatus,
  type Row,
} from './db';
import { migrateLegacyData } from './legacy';

/** How often an open studio checks for changes made on other devices. */
const REFRESH_EVERY_MS = 60_000;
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

/** Clears the studio from memory (signing out). */
export function resetStudio() {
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
    if (document.visibilityState === 'visible') void syncNow(true);
  }, REFRESH_EVERY_MS);
  window.setInterval(() => {
    if (useSyncStatus.getState().phase === 'unsaved') void flush();
  }, RETRY_EVERY_MS);

  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') void syncNow(true);
    // Going to the background: send everything in one go, after open text fields have handed over their typing.
    else queueMicrotask(() => void flush());
  });
  window.addEventListener('online', () => void syncNow(true));
  window.addEventListener('beforeunload', (event) => {
    if (!hasUnsavedChanges()) return;
    event.preventDefault();
    event.returnValue = '';
  });
}

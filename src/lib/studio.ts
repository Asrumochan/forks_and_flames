import { ensurePipeline } from './actions';
import { api } from './api';
import { useAuth } from './auth';
import { db, discardPending, flush, hasUnsavedChanges, remoteName, unsavedIds, type Row } from './db';
import { migrateLegacyData } from './legacy';

let loaded = false;
let loading: Promise<void> | null = null;

async function pullAll() {
  const data = await api<Record<string, Row[]>>('GET', '/data');
  for (const table of db.tables) table.load(data[remoteName(table.name)] ?? [], unsavedIds(table.name));
}

/** Loads the signed-in account's studio from MongoDB into memory. Nothing is kept on the device. */
export function loadStudio(): Promise<void> {
  if (!loading) {
    loading = (async () => {
      await migrateLegacyData();
      await pullAll();
      await ensurePipeline();
      loaded = true;
    })().finally(() => {
      loading = null;
    });
  }
  return loading;
}

let refreshing = false;

/** Picks up changes made on other devices (after saving this device's changes first). */
async function refreshStudio() {
  if (!loaded || refreshing || !useAuth.getState().token) return;
  refreshing = true;
  try {
    if (await flush()) await pullAll();
  } catch {
    /* offline or the server is asleep: keep what's on screen */
  } finally {
    refreshing = false;
  }
}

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
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') void refreshStudio();
    else void flush();
  });
  window.addEventListener('online', () => void refreshStudio());
  window.addEventListener('beforeunload', (event) => {
    if (!hasUnsavedChanges()) return;
    event.preventDefault();
    event.returnValue = '';
  });
}
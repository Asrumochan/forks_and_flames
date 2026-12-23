import Dexie, { type Table } from 'dexie';
import { authHeaders, useAuth } from './auth';
import { db } from './db';
import { apiBase } from './notify';

/**
 * Keeps this device's IndexedDB in step with the user's MongoDB collections.
 * Every local write is captured by Dexie hooks and queued (persisted, so offline edits survive a reload),
 * then sent in batches to /api/<collection>/bulk. Opening or refocusing the app pulls the latest data.
 */

type Row = Record<string, unknown> & { id: string };
type Op = { table: string; id: string; row?: Row }; // no row = delete

// Fields that never leave the device: uploaded files and this device's own server connection.
const LOCAL_ONLY: Record<string, string[]> = { media: ['blob'], audio: ['fileBlob'], settings: ['serverUrl', 'serverKey'] };

const PENDING_KEY = 'ww-sync-pending';
// Set once this device has done its first sync with the account.
const SYNCED_KEY = 'ww-synced';
const FROM_SERVER = '__wwFromServer';
// Render's free plan sleeps when idle, so the first request can take close to a minute.
const TIMEOUT_MS = 70_000;
const BATCH_SIZE = 500;

const tables = () => db.tables as unknown as Table<Row, string>[];

function toServer(table: string, row: Row): Row {
  const fields = LOCAL_ONLY[table];
  if (!fields) return row;
  const copy = { ...row };
  for (const f of fields) delete copy[f];
  return copy;
}

function keepLocalFields(table: string, remote: Row, local?: Row): Row {
  const fields = LOCAL_ONLY[table];
  if (!fields || !local) return remote;
  const merged = { ...remote };
  for (const f of fields) if (local[f] !== undefined) merged[f] = local[f];
  return merged;
}

// ───────────────────────── Pending queue ─────────────────────────
let pending: Record<string, Op> = (() => {
  try {
    return JSON.parse(localStorage.getItem(PENDING_KEY) || '{}') as Record<string, Op>;
  } catch {
    return {};
  }
})();

// Writes made in the same tick (a bulk add, a multi-table save) are saved and sent together.
let saveQueued = false;
function savePending() {
  if (saveQueued) return;
  saveQueued = true;
  queueMicrotask(() => {
    saveQueued = false;
    try {
      localStorage.setItem(PENDING_KEY, JSON.stringify(pending));
    } catch {
      /* storage full: the queue still lives in memory until it is sent */
    }
  });
}

let flushQueued = false;
function requestFlush() {
  if (flushQueued) return;
  flushQueued = true;
  queueMicrotask(() => {
    flushQueued = false;
    void flush();
  });
}

function queue(op: Op) {
  pending[`${op.table}/${op.id}`] = op;
  savePending();
  requestFlush();
}

function dropSent(ops: Op[]) {
  for (const op of ops) {
    const key = `${op.table}/${op.id}`;
    if (pending[key] === op) delete pending[key];
  }
  savePending();
}

// ───────────────────────── Capture local writes ─────────────────────────
const isFromServer = (trans: unknown) => Boolean(trans && (trans as Record<string, unknown>)[FROM_SERVER]);

for (const table of tables()) {
  const name = table.name;
  table.hook('creating', function (key, obj, trans) {
    if (isFromServer(trans) || isFromServer(Dexie.currentTransaction)) return;
    this.onsuccess = (createdKey) => {
      const id = String(obj.id ?? createdKey);
      queue({ table: name, id, row: toServer(name, { ...obj, id }) });
    };
  });
  table.hook('updating', function (_mods, _key, _obj, trans) {
    if (isFromServer(trans) || isFromServer(Dexie.currentTransaction)) return;
    this.onsuccess = (updated) => queue({ table: name, id: updated.id, row: toServer(name, updated) });
  });
  table.hook('deleting', function (key, _obj, trans) {
    if (isFromServer(trans) || isFromServer(Dexie.currentTransaction)) return;
    this.onsuccess = () => queue({ table: name, id: String(key) });
  });
}

/** Runs `fn` in a transaction whose writes are not sent back to the server. */
function fromServer(fn: () => Promise<void>) {
  return db.transaction('rw', db.tables, async () => {
    (Dexie.currentTransaction as unknown as Record<string, unknown>)[FROM_SERVER] = true;
    await fn();
  });
}

// ───────────────────────── Server calls ─────────────────────────
async function api<T>(method: string, path: string, body?: unknown): Promise<T> {
  const settings = await db.settings.get('app');
  const ctrl = new AbortController();
  const timer = window.setTimeout(() => ctrl.abort(), TIMEOUT_MS);
  try {
    const res = await fetch(`${apiBase({ serverUrl: settings?.serverUrl ?? '' })}/api${path}`, {
      method,
      signal: ctrl.signal,
      headers: { 'Content-Type': 'application/json', ...authHeaders() },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const data = (await res.json().catch(() => ({}))) as T & { error?: string };
    if (res.status === 401) useAuth.getState().signOut();
    if (!res.ok) throw new Error(data?.error || `Server responded ${res.status}`);
    return data;
  } finally {
    window.clearTimeout(timer);
  }
}

async function sendPending() {
  const byTable = new Map<string, Op[]>();
  for (const op of Object.values(pending)) byTable.set(op.table, [...(byTable.get(op.table) ?? []), op]);
  for (const [table, ops] of byTable) {
    for (let i = 0; i < ops.length; i += BATCH_SIZE) {
      const batch = ops.slice(i, i + BATCH_SIZE);
      await api('POST', `/${table}/bulk`, {
        put: batch.filter((o) => o.row).map((o) => o.row),
        delete: batch.filter((o) => !o.row).map((o) => o.id),
      });
      dropSent(batch);
    }
  }
}

let flushing: Promise<boolean> | null = null;

/**
 * Sends queued changes. Resolves true once nothing is left to send.
 * If the server can't be reached, the queue waits for the next change, for the connection to return,
 * or for the app to be reopened.
 */
export function flush(): Promise<boolean> {
  if (!useAuth.getState().token) return Promise.resolve(false);
  if (!flushing) {
    flushing = (async () => {
      try {
        // Changes made while a batch is in flight go out in the next round.
        while (Object.keys(pending).length) await sendPending();
        return true;
      } catch {
        return false;
      } finally {
        flushing = null;
      }
    })();
  }
  return flushing;
}

async function applyServerData(data: Record<string, Row[]>) {
  await fromServer(async () => {
    for (const table of tables()) {
      const rows = data[table.name];
      if (!Array.isArray(rows)) continue;
      // Rows with unsent local changes win until those changes reach the server.
      const unsent = new Set(Object.values(pending).filter((o) => o.table === table.name).map((o) => o.id));
      const local = new Map((await table.toArray()).map((r) => [r.id, r]));
      const incoming = new Set(rows.map((r) => r.id));
      const stale = [...local.keys()].filter((id) => !incoming.has(id) && !unsent.has(id));
      const changed = rows
        .filter((r) => !unsent.has(r.id))
        .filter((r) => {
          const mine = local.get(r.id);
          return !mine || JSON.stringify(toServer(table.name, mine)) !== JSON.stringify(r);
        })
        .map((r) => keepLocalFields(table.name, r, local.get(r.id)));
      if (stale.length) await table.bulkDelete(stale);
      if (changed.length) await table.bulkPut(changed);
    }
  });
}

/** Replaces everything this account has on the server with this device's data (after a reset or restore). */
export async function pushAll() {
  const sent = Object.values(pending);
  const body: Record<string, Row[]> = {};
  for (const table of tables()) body[table.name] = (await table.toArray()).map((r) => toServer(table.name, r));
  await api('PUT', '/data', body);
  dropSent(sent);
}

// ───────────────────────── Public API ─────────────────────────
/** True when this device already holds the account's data (no need to wait for the first download). */
export const isSyncedDevice = () => localStorage.getItem(SYNCED_KEY) === '1';

let pulling: Promise<void> | null = null;

/** Sends local changes, then brings in changes made on other devices. */
export function pull(): Promise<void> {
  if (!useAuth.getState().token || !isSyncedDevice()) return Promise.resolve();
  if (!pulling) {
    pulling = (async () => {
      try {
        if (!(await flush())) return;
        await applyServerData(await api<Record<string, Row[]>>('GET', '/data'));
      } catch {
        /* offline or the server is asleep: try again when the app is reopened */
      } finally {
        pulling = null;
      }
    })();
  }
  return pulling;
}

/**
 * First sync on this device: uploads this device's data when the account has none yet
 * (moving an existing studio online), otherwise downloads the account's data.
 */
export async function startSync() {
  if (isSyncedDevice()) {
    void pull();
    return;
  }
  const data = await api<Record<string, Row[]>>('GET', '/data');
  if (Object.values(data).every((rows) => !rows?.length)) {
    await pushAll();
  } else {
    pending = {};
    savePending();
    await applyServerData(data);
  }
  localStorage.setItem(SYNCED_KEY, '1');
}

if (typeof window !== 'undefined') {
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') void pull();
    else void flush();
  });
  window.addEventListener('online', () => void pull());
}

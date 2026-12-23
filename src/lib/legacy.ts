import { api, listFiles, uploadFile } from './api';
import { uploadProblem } from './config';
import { db, remoteName, type Row } from './db';

/**
 * Earlier versions kept the studio on the device (IndexedDB) and synced it in the background.
 * This moves anything that only existed on this device to the server, then deletes the local copy.
 */

const LEGACY_DB = 'whisk-and-wander';
const PENDING_KEY = 'ww-sync-pending';
const LEGACY_KEYS = [PENDING_KEY, 'ww-synced', 'ww-sync-owner', 'ww-notified'];
// Set while a full upload is under way, so an interrupted one is redone instead of skipped.
const MIGRATING_KEY = 'ww-migrating';
// Uploaded files lived on the row; now they go to Cloudinary and the row keeps the URL.
const FILES: Record<string, { file: string; url: string }> = {
  media: { file: 'blob', url: 'url' },
  audio: { file: 'fileBlob', url: 'fileUrl' },
};
// Device-only fields of the old settings row.
const LOCAL_ONLY_FIELDS = ['serverUrl', 'serverKey'];
const BATCH_SIZE = 200;

type LegacyRow = Row & Record<string, unknown>;
type LegacyOp = { table: string; id: string; row?: LegacyRow };

function openLegacy(): Promise<IDBDatabase | null> {
  return new Promise((resolve) => {
    if (typeof indexedDB === 'undefined') return resolve(null);
    let existed = true;
    const req = indexedDB.open(LEGACY_DB);
    req.onupgradeneeded = () => {
      // It didn't exist: cancel rather than create an empty database.
      existed = false;
      req.transaction?.abort();
    };
    req.onsuccess = () => {
      if (existed) return resolve(req.result);
      req.result.close();
      resolve(null);
    };
    req.onerror = () => resolve(null);
    req.onblocked = () => resolve(null);
  });
}

function readAll(idb: IDBDatabase, store: string): Promise<LegacyRow[]> {
  return new Promise((resolve, reject) => {
    if (!idb.objectStoreNames.contains(store)) return resolve([]);
    const req = idb.transaction(store, 'readonly').objectStore(store).getAll();
    req.onsuccess = () => resolve(req.result as LegacyRow[]);
    req.onerror = () => reject(req.error);
  });
}

function deleteLegacy(): Promise<void> {
  return new Promise((resolve) => {
    const req = indexedDB.deleteDatabase(LEGACY_DB);
    req.onsuccess = () => resolve();
    req.onerror = () => resolve();
    req.onblocked = () => resolve();
  });
}

function forServer(table: string, row: LegacyRow): LegacyRow {
  const copy: LegacyRow = { ...row };
  const field = FILES[table]?.file;
  if (field) delete copy[field];
  if (table === 'settings') for (const key of LOCAL_ONLY_FIELDS) delete copy[key];
  return copy;
}

async function send(table: string, put: LegacyRow[], del: string[] = []) {
  for (let i = 0; i < Math.max(put.length, del.length); i += BATCH_SIZE) {
    await api('POST', `/${remoteName(table)}/bulk`, {
      put: put.slice(i, i + BATCH_SIZE).map((row) => forServer(table, row)),
      delete: del.slice(i, i + BATCH_SIZE),
    });
  }
}

function readPendingOps(): LegacyOp[] {
  try {
    return Object.values(JSON.parse(localStorage.getItem(PENDING_KEY) || '{}') as Record<string, LegacyOp>);
  } catch {
    return [];
  }
}

/** Uploads files that only existed on this device and saves their URL on the row. False if any failed. */
async function moveFiles(local: Record<string, LegacyRow[]>): Promise<boolean> {
  try {
    const uploaded = new Set((await listFiles()).map((f) => f.id));
    const latest = await api<Record<string, LegacyRow[]>>('GET', '/data');
    for (const [name, spec] of Object.entries(FILES)) {
      const onServer = new Map((latest[remoteName(name)] ?? []).map((row) => [row.id, row]));
      for (const row of local[name] ?? []) {
        const blob = row[spec.file];
        const target = onServer.get(row.id);
        if (!(blob instanceof Blob) || uploadProblem(blob) || uploaded.has(row.id) || !target) continue;
        const { url } = await uploadFile(row.id, blob, typeof row.name === 'string' ? row.name : undefined);
        await send(name, [{ ...target, [spec.url]: url }]);
      }
    }
    return true;
  } catch {
    return false;
  }
}

export async function migrateLegacyData() {
  const idb = await openLegacy();
  if (!idb) {
    for (const key of [...LEGACY_KEYS, MIGRATING_KEY]) localStorage.removeItem(key);
    return;
  }
  let filesMoved = false;
  try {
    const names = db.tables.map((t) => t.name);
    const local = Object.fromEntries(await Promise.all(names.map(async (name) => [name, await readAll(idb, name)] as const)));
    const server = await api<Record<string, unknown[]>>('GET', '/data');
    const serverEmpty = Object.values(server).every((rows) => !rows?.length);
    if (serverEmpty || localStorage.getItem(MIGRATING_KEY) === '1') {
      // This device's studio never reached the server: upload all of it.
      localStorage.setItem(MIGRATING_KEY, '1');
      for (const name of names) if (local[name].length) await send(name, local[name]);
    } else {
      // It was synced already: send only the changes that were still waiting to go out.
      const ops = readPendingOps();
      for (const name of names) {
        const mine = ops.filter((o) => o.table === name);
        if (mine.length) await send(name, mine.flatMap((o) => (o.row ? [o.row] : [])), mine.filter((o) => !o.row).map((o) => o.id));
      }
    }
    // The rows are on the server now; a retry must not send them again.
    localStorage.removeItem(MIGRATING_KEY);
    localStorage.removeItem(PENDING_KEY);
    filesMoved = await moveFiles(local);
  } finally {
    idb.close();
  }
  // If a file couldn't be uploaded (e.g. uploads aren't set up yet), keep the old copy and try again next time.
  if (!filesMoved) return;
  await deleteLegacy();
  for (const key of LEGACY_KEYS) localStorage.removeItem(key);
}
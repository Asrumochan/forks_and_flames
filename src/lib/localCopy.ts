import type { Row } from './db';

/**
 * The copy of the studio kept on this device (like Swad by Sagarika's localStorage copy), one record per account.
 * It lives in IndexedDB rather than localStorage: every app on the same site shares localStorage's ~5 MB.
 * If IndexedDB isn't available (some private modes), the studio simply loads from the server each time.
 */
const DB_NAME = 'forks-and-flames'; // not 'whisk-and-wander': legacy.ts deletes that one
const STORE = 'studio';

export interface LocalCopy {
  savedAt: number;
  tables: Record<string, Row[]>;
}

let opening: Promise<IDBDatabase | null> | null = null;

function open(): Promise<IDBDatabase | null> {
  opening ??= new Promise((resolve) => {
    if (typeof indexedDB === 'undefined') return resolve(null);
    try {
      const req = indexedDB.open(DB_NAME, 1);
      req.onupgradeneeded = () => req.result.createObjectStore(STORE);
      req.onsuccess = () => {
        const idb = req.result;
        idb.onversionchange = () => idb.close();
        resolve(idb);
      };
      req.onerror = () => resolve(null);
      req.onblocked = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
  return opening;
}

/** Runs one request in its own transaction; resolves with its result, or `fallback` if anything goes wrong. */
async function run<T>(mode: IDBTransactionMode, fallback: T, make: (store: IDBObjectStore) => IDBRequest): Promise<T> {
  const idb = await open();
  if (!idb) return fallback;
  return new Promise((resolve) => {
    try {
      const tx = idb.transaction(STORE, mode);
      const req = make(tx.objectStore(STORE));
      tx.oncomplete = () => resolve((req.result as T | undefined) ?? fallback);
      tx.onerror = () => resolve(fallback);
      tx.onabort = () => resolve(fallback);
    } catch {
      resolve(fallback);
    }
  });
}

export const readLocalCopy = (userId: string) =>
  run<LocalCopy | null>('readonly', null, (store) => store.get(userId));

export const writeLocalCopy = (userId: string, copy: LocalCopy) =>
  run<unknown>('readwrite', null, (store) => store.put(copy, userId)).then(() => undefined);

export const deleteLocalCopy = (userId: string) =>
  run<unknown>('readwrite', null, (store) => store.delete(userId)).then(() => undefined);

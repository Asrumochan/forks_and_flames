import { setSaveWaiter, toast } from './toast';
import { create } from 'zustand';
import { ApiError, api, deleteFile, uploadFile } from './api';
import { useAuth } from './auth';
import { uploadProblem } from './config';
import type {
  AppSettings,
  AudioTrack,
  ContentItem,
  HashtagSet,
  Idea,
  MediaAsset,
  PipelineStage,
  Script,
  Task,
  Trip,
} from './types';
import { nowISO } from './utils';

/**
 * The studio's database is MongoDB. While you're signed in, your data is held in memory only
 * (nothing is written to the device): reads come from memory and every write is sent to the server
 * straight away. studio.ts loads the data after sign-in and refreshes it when the app is reopened.
 */

export type Row = { id: string };
/** One unsaved change; `at` is when it was made (ms). */
type Op = { table: string; id: string; row?: Row; at?: number };

// The videos table keeps its original name in the app; on the server it's the `videos` collection.
const REMOTE_NAMES: Record<string, string> = { contents: 'videos' };
export const remoteName = (table: string) => REMOTE_NAMES[table] ?? table;
const localName = (collection: string) => Object.keys(REMOTE_NAMES).find((t) => REMOTE_NAMES[t] === collection) ?? collection;

// Uploaded files go to Cloudinary (via the API's `files` routes); the row keeps the file's URL. The picked
// file stays on the row in memory, so it shows straight away while it uploads.
const FILES: Record<string, { file: string; url: string }> = {
  media: { file: 'blob', url: 'url' },
  audio: { file: 'fileBlob', url: 'fileUrl' },
};
const BATCH_SIZE = 500;
const UPLOAD_CONCURRENCY = 3;

// ───────────────────────── Change notifications ─────────────────────────
const listeners = new Set<() => void>();
let notifyQueued = false;

function notify() {
  if (notifyQueued) return;
  notifyQueued = true;
  queueMicrotask(() => {
    notifyQueued = false;
    for (const listener of [...listeners]) listener();
  });
}

/** Calls `listener` after any change to the data; returns the unsubscribe function. */
export function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

// ───────────────────────── Saving to the server ─────────────────────────
type FileJob = { table: string; id: string; blob: Blob };
const pending = new Map<string, Op>();
const pendingFiles = new Map<string, FileJob>();
const failedFiles = new Map<string, string>();
/** Files uploading right now, and when files whose upload failed may be tried again (see startUploads). */
const activeUploads = new Set<string>();
const retryUploadAt = new Map<string, number>();
let flushing: Promise<boolean> | null = null;
let flushQueued = false;
let failing = false;

// ───────────────────────── Sync status (the Synced / Syncing button) ─────────────────────────
/** synced: everything saved · syncing: talking to the server · unsaved: changes still waiting · offline: server unreachable. */
export type SyncPhase = 'synced' | 'syncing' | 'unsaved' | 'offline';

interface SyncStatus {
  phase: SyncPhase;
  /** When this device's changes were last all saved. */
  savedAt: number | null;
  /** When the latest data was last fetched from the server. */
  checkedAt: number | null;
  error: string | null;
  /** True while the live connection is open: changes from other devices arrive the moment they're saved. */
  live: boolean;
  /** Files waiting to upload to Cloudinary (uploading now, queued, or waiting to retry). */
  pendingUploads: number;
  /** Files uploading right now. */
  activeUploads: number;
}

export const useSyncStatus = create<SyncStatus>(() => ({
  phase: 'synced',
  savedAt: null,
  checkedAt: null,
  error: null,
  live: false,
  pendingUploads: 0,
  activeUploads: 0,
}));

export const setLive = (live: boolean) => {
  if (useSyncStatus.getState().live !== live) useSyncStatus.setState({ live });
};

let syncJobs = 0;
let syncError: string | null = null;

function updateSyncStatus() {
  // Only changes count here; files have their own queue (pendingUploads / activeUploads below).
  const waiting = pending.size > 0;
  // Changes on their way to the server show as "Syncing…" until it answers; "Not saved" only after a save failed.
  const phase: SyncPhase =
    syncJobs > 0 || (waiting && !failing) ? 'syncing' : waiting ? 'unsaved' : syncError ? 'offline' : 'synced';
  useSyncStatus.setState({ phase, error: syncError, pendingUploads: pendingFiles.size, activeUploads: activeUploads.size });
}

/** Runs a fetch from the server and records the outcome. `quiet` fetches (background refreshes) don't show "Syncing…". */
export async function trackFetch<T>(job: () => Promise<T>, quiet = false): Promise<T> {
  if (!quiet) syncJobs += 1;
  updateSyncStatus();
  try {
    const result = await job();
    syncError = null;
    useSyncStatus.setState({ checkedAt: Date.now() });
    return result;
  } catch (err) {
    // Cancelled because the app came back on screen: a fresh fetch follows, so it isn't an error.
    if (!(err as ApiError).cancelled) syncError = (err as Error).message;
    throw err;
  } finally {
    if (!quiet) syncJobs -= 1;
    updateSyncStatus();
  }
}

// Every local write gets a number, so a refresh that was already on its way can't put an older copy back on screen.
let writeSeq = 0;
const writtenAt = new Map<string, number>();

export const currentWriteSeq = () => writeSeq;

/** Ids in `table` written on this device after `seq`. */
export function idsWrittenSince(table: string, seq: number): string[] {
  const prefix = `${table}/`;
  const ids: string[] = [];
  for (const [key, at] of writtenAt) if (at > seq && key.startsWith(prefix)) ids.push(key.slice(prefix.length));
  return ids;
}

/** Drops the numbers of writes up to `seq` (a refresh that started after them already has the server's copy). */
export function forgetWritesUpTo(seq: number) {
  for (const [key, at] of writtenAt) if (at <= seq) writtenAt.delete(key);
}

const savedListeners = new Set<() => void>();

/** Calls `listener` each time changes made on this device reach the server; returns the unsubscribe function. */
export function onChangesSaved(listener: () => void): () => void {
  savedListeners.add(listener);
  return () => {
    savedListeners.delete(listener);
  };
}

// ───────────────────────── Unsaved changes survive the app closing ─────────────────────────
// Phones freeze or close a backgrounded app without warning. Until the server confirms a change, it's also kept
// in localStorage (only the waiting changes, never the whole studio) and sent again the next time the app opens.
const UNSAVED_KEY = 'ff-unsaved';
/** Older waiting changes are dropped rather than replayed over a week of edits made elsewhere. */
const UNSAVED_MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000;

const unsavedKey = () => {
  const userId = useAuth.getState().user?.id;
  return userId ? `${UNSAVED_KEY}:${userId}` : null;
};

let backupQueued = false;

function backUpPending() {
  if (backupQueued) return;
  backupQueued = true;
  queueMicrotask(() => {
    backupQueued = false;
    const key = unsavedKey();
    if (!key) return; // signed out: keep the copy, it's sent after the next sign-in
    try {
      if (pending.size) localStorage.setItem(key, JSON.stringify([...pending.values()]));
      else localStorage.removeItem(key);
    } catch {
      /* storage full or blocked: changes still save normally while the app stays open */
    }
  });
}

/**
 * Re-applies changes that were still waiting to be saved when the app last closed (call after loading the
 * server's data). A row changed elsewhere since then (newer `updatedAt` on the server) keeps the server's copy.
 */
export function restoreUnsavedChanges(): number {
  const key = unsavedKey();
  if (!key) return 0;
  let ops: Op[] = [];
  try {
    const parsed: unknown = JSON.parse(localStorage.getItem(key) || '[]');
    if (Array.isArray(parsed)) ops = parsed as Op[];
  } catch {
    /* unreadable: nothing to restore */
  }
  let restored = 0;
  for (const op of ops) {
    const table = tableByName(op.table);
    if (!table || typeof op.id !== 'string' || !op.at || Date.now() - op.at > UNSAVED_MAX_AGE_MS) continue;
    const onServer = table.peek(op.id) as unknown as { updatedAt?: unknown } | undefined;
    const serverTime = typeof onServer?.updatedAt === 'string' ? Date.parse(onServer.updatedAt) : NaN;
    if (serverTime > op.at) continue;
    if (op.row) void table.put(op.row);
    else void table.delete(op.id);
    restored += 1;
  }
  if (!restored) localStorage.removeItem(key);
  else toast.success(`Saved ${restored} change${restored === 1 ? '' : 's'} from your last visit ✅`);
  return restored;
}

function queueOp(op: Op) {
  const key = `${op.table}/${op.id}`;
  pending.set(key, { ...op, at: Date.now() });
  writtenAt.set(key, ++writeSeq);
  backUpPending();
  updateSyncStatus();
  scheduleFlush();
}

function queueFile(table: string, id: string, blob: Blob) {
  const problem = uploadProblem(blob);
  if (problem) {
    toast.error('That file is too big to upload', { description: `${problem} Add bigger ones as a link instead.` });
    return;
  }
  pendingFiles.set(id, { table, id, blob });
  failedFiles.delete(`${table}/${id}`);
  retryUploadAt.delete(id);
  updateSyncStatus();
  scheduleFlush();
}

// Changes made in the same moment (a bulk add, several fields) go to the server together.
function scheduleFlush() {
  if (flushQueued) return;
  flushQueued = true;
  queueMicrotask(() => {
    flushQueued = false;
    void flush();
  });
}

type Changes = Record<string, { put: Row[]; delete: string[] }>;

// Servers from before POST /changes answer 404: then each list is saved with its own /bulk request.
let changesEndpoint = true;

/** Sends one batch of changes (all lists together) to the server. */
async function sendChanges(changes: Changes) {
  // In the background a phone may freeze the app any moment: let the request finish without it.
  const keepalive = typeof document !== 'undefined' && document.visibilityState === 'hidden';
  if (changesEndpoint) {
    try {
      await api('POST', '/changes', { changes }, { keepalive });
      return;
    } catch (err) {
      if (!(err instanceof ApiError && err.status === 404)) throw err;
      changesEndpoint = false;
    }
  }
  for (const [collection, { put, delete: del }] of Object.entries(changes)) {
    await api('POST', `/${collection}/bulk`, { put, delete: del }, { keepalive });
  }
}

async function sendPending() {
  const ops = [...pending.values()];
  for (let i = 0; i < ops.length; i += BATCH_SIZE) {
    const batch = ops.slice(i, i + BATCH_SIZE);
    const changes: Changes = {};
    for (const op of batch) {
      const entry = (changes[remoteName(op.table)] ??= { put: [], delete: [] });
      if (op.row) entry.put.push(op.row);
      else entry.delete.push(op.id);
    }
    await sendChanges(changes);
    for (const op of batch) {
      const key = `${op.table}/${op.id}`;
      if (pending.get(key) === op) pending.delete(key);
    }
    backUpPending();
  }
}

// ───────────────────────── Uploads (their own queue) ─────────────────────────
// Files upload separately from saving: a big video never holds up other changes, and a failed upload is retried
// on its own. A file only goes up once its row is on the server.
const UPLOAD_RETRY_MS = 20_000;
let uploadTimer: number | undefined;

function startUploads() {
  window.clearTimeout(uploadTimer);
  const now = Date.now();
  for (const [id, job] of pendingFiles) {
    if (activeUploads.size >= UPLOAD_CONCURRENCY) break;
    if (activeUploads.has(id) || pending.has(`${job.table}/${id}`) || (retryUploadAt.get(id) ?? 0) > now) continue;
    activeUploads.add(id);
    void sendFile(id, job)
      .then(() => retryUploadAt.delete(id))
      .catch((err: Error) => {
        // Connection trouble or a server hiccup: keep the file and try again in a little while.
        const key = `${job.table}/${id}`;
        if (!failedFiles.has(key)) toast.error('Upload paused', { description: `${err.message} Trying again shortly.` });
        failedFiles.set(key, err.message);
        retryUploadAt.set(id, Date.now() + UPLOAD_RETRY_MS);
      })
      .finally(() => {
        activeUploads.delete(id);
        updateSyncStatus();
        startUploads();
      });
  }
  updateSyncStatus();
  // Wake up for the next retry, if one is waiting.
  const waits = [...pendingFiles.keys()].filter((id) => !activeUploads.has(id)).map((id) => retryUploadAt.get(id) ?? 0).filter((t) => t > now);
  if (waits.length) uploadTimer = window.setTimeout(startUploads, Math.min(...waits) - now + 50);
}

async function sendFile(id: string, job: FileJob) {
  const table = tableByName(job.table);
  const row = table?.peek(id) as unknown as Record<string, unknown> | undefined;
  const name = job.blob instanceof File ? job.blob.name : String(row?.name ?? row?.title ?? 'file');
  const toastId = toast.loading(`Uploading ${name}…`);
  let url: string;
  try {
    ({ url } = await uploadFile(id, job.blob, name));
  } catch (err) {
    toast.dismiss(toastId);
    // Too big, or uploads not set up on the server: retrying won't help, so say why and move on.
    const status = err instanceof ApiError ? err.status : undefined;
    if (status === undefined || status >= 500 && status !== 503) throw err;
    if (pendingFiles.get(id) === job) pendingFiles.delete(id);
    failedFiles.set(`${job.table}/${id}`, (err as Error).message);
    toast.error(`Couldn't upload ${name}`, { description: (err as Error).message });
    return;
  }
  if (pendingFiles.get(id) !== job) {
    toast.dismiss(toastId); // replaced or removed while uploading
    return;
  }
  pendingFiles.delete(id);
  failedFiles.delete(`${job.table}/${id}`);
  if (!table?.peek(id)) {
    toast.dismiss(toastId);
    await deleteFile(id); // the row was deleted during the upload
    return;
  }
  await table.update(id, { [FILES[job.table].url]: url } as Partial<Row>);
  toast.success(`${name} uploaded`, { id: toastId });
}

/** Sends every unsaved change to the server. Resolves true once everything is saved. */
export function flush(): Promise<boolean> {
  if (!flushing) {
    flushing = (async () => {
      syncJobs += 1;
      updateSyncStatus();
      let sent = false;
      try {
        while (pending.size) {
          await sendPending();
          sent = true;
        }
        if (failing) toast.success('All changes saved ✅');
        failing = false;
        syncError = null;
        useSyncStatus.setState({ savedAt: Date.now() });
        // Rows are on the server now, so their files can go up (in the background).
        if (pendingFiles.size) queueMicrotask(startUploads);
        // Runs once this save has fully finished (after `finally`), so listeners can start the next step.
        if (sent) queueMicrotask(() => savedListeners.forEach((listener) => listener()));
        return true;
      } catch (err) {
        // Cancelled because the app came back on screen (the phone had left the request hanging): send the
        // changes again straight away, once this attempt has finished. Not an error, so nothing is shown.
        if ((err as ApiError).cancelled) {
          queueMicrotask(() => void flush());
          return false;
        }
        if (!failing) {
          toast.error("Couldn't save your changes", {
            description: `${(err as Error).message} They'll be saved once the server is reachable.`,
            action: { label: 'Retry', onClick: () => void flush() },
          });
        }
        failing = true;
        syncError = (err as Error).message;
        return false;
      } finally {
        flushing = null;
        syncJobs -= 1;
        updateSyncStatus();
      }
    })();
  }
  return flushing;
}

export const hasUnsavedChanges = () => pending.size > 0 || pendingFiles.size > 0 || flushing !== null;
/**
 * Safety net: changes waiting with no save running get sent now. Whatever left them behind, the sync button can't
 * stay on "Syncing…" with nothing actually happening.
 */
export function sendStuckChanges() {
  if (pending.size && !flushing) void flush();
}

/** Whether a save failed and its changes are waiting for a retry ("Not saved"). */
export const isSaveFailing = () => failing;

/** Retries paused uploads right away (the app came back on screen, or back online). */
export function resumeUploads() {
  retryUploadAt.clear();
  if (pendingFiles.size) startUploads();
}

/** Whether this row's file is still uploading. */
export const isFileUploading = (table: string, id: string) => {
  const job = pendingFiles.get(id);
  return !!job && job.table === table;
};
/** Why the upload failed (if it did). */
export const fileUploadError = (table: string, id: string) => failedFiles.get(`${table}/${id}`);
/** Tries the upload again for this row's current picked file. */
export const retryFileUpload = (table: string, id: string) => {
  const field = FILES[table]?.file;
  const row = tableByName(table)?.peek(id) as unknown as Record<string, unknown> | undefined;
  const file = field ? row?.[field] : undefined;
  if (!(file instanceof Blob)) return false;
  queueFile(table, id, file);
  return true;
};

// Success messages ("Task added") wait until the server has confirmed the changes (see toast.ts). Uploads aren't
// waited for: they show their own "Uploading…" → "uploaded" message.
setSaveWaiter(() => (pending.size > 0 || flushing !== null ? flush() : null));

/** Ids in `table` with changes that haven't reached the server yet. */
export const unsavedIds = (table: string) => [...pending.values()].filter((o) => o.table === table).map((o) => o.id);

/** Forgets unsaved changes (signing out). */
export function discardPending() {
  pending.clear();
  pendingFiles.clear();
  writtenAt.clear();
  failedFiles.clear();
  retryUploadAt.clear();
  window.clearTimeout(uploadTimer);
  failing = false;
  syncError = null;
  useSyncStatus.setState({ savedAt: null, checkedAt: null, pendingUploads: 0 });
  updateSyncStatus();
}

function withoutFile(table: string, row: Row): Row {
  const field = FILES[table]?.file;
  if (!field || !(field in row)) return row;
  const { [field]: _file, ...rest } = row as unknown as Record<string, unknown>;
  return rest as unknown as Row;
}

const isPlainObject = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && Object.getPrototypeOf(v) === Object.prototype;

/** Deep equality for JSON-like rows (a missing field and an undefined one count as the same). */
function sameValue(a: unknown, b: unknown): boolean {
  if (Object.is(a, b)) return true;
  if (Array.isArray(a) || Array.isArray(b)) {
    return Array.isArray(a) && Array.isArray(b) && a.length === b.length && a.every((x, i) => sameValue(x, b[i]));
  }
  if (!isPlainObject(a) || !isPlainObject(b)) return false;
  for (const key of new Set([...Object.keys(a), ...Object.keys(b)])) if (!sameValue(a[key], b[key])) return false;
  return true;
}

// ───────────────────────── Tables (a small Dexie-style API) ─────────────────────────
function compare(a: unknown, b: unknown): number {
  if (a === b) return 0;
  if (a === undefined || a === null) return 1;
  if (b === undefined || b === null) return -1;
  return (a as string | number) < (b as string | number) ? -1 : 1;
}

class Query<T> {
  constructor(private readonly source: () => T[]) {}
  reverse() {
    return new Query(() => this.source().reverse());
  }
  limit(n: number) {
    return new Query(() => this.source().slice(0, n));
  }
  filter(fn: (row: T) => boolean) {
    return new Query(() => this.source().filter(fn));
  }
  async toArray(): Promise<T[]> {
    return this.source();
  }
  async first(): Promise<T | undefined> {
    return this.source()[0];
  }
  async count(): Promise<number> {
    return this.source().length;
  }
}

export class Table<T extends Row> {
  private rows = new Map<string, T>();
  constructor(readonly name: string) {}

  private list(): T[] {
    return [...this.rows.values()];
  }

  // Reads
  async get(id: string): Promise<T | undefined> {
    return this.rows.get(id);
  }
  async toArray(): Promise<T[]> {
    return this.list();
  }
  async count(): Promise<number> {
    return this.rows.size;
  }
  where<K extends keyof T & string>(field: K) {
    return { equals: (value: T[K]) => new Query(() => this.list().filter((row) => row[field] === value)) };
  }
  orderBy<K extends keyof T & string>(field: K) {
    return new Query(() => this.list().sort((a, b) => compare(a[field], b[field])));
  }

  // Writes (saved to the server)
  async put(row: T): Promise<string> {
    this.write([row], []);
    return row.id;
  }
  async add(row: T): Promise<string> {
    this.assertNew([row]);
    this.write([row], []);
    return row.id;
  }
  async bulkPut(rows: T[]): Promise<void> {
    this.write(rows, []);
  }
  async bulkAdd(rows: T[]): Promise<void> {
    this.assertNew(rows);
    this.write(rows, []);
  }
  async update(id: string, changes: Partial<T>): Promise<number> {
    const current = this.rows.get(id);
    if (!current) return 0;
    this.write([{ ...current, ...changes }], []);
    return 1;
  }
  async delete(id: string): Promise<void> {
    this.write([], [id]);
  }
  async bulkDelete(ids: string[]): Promise<void> {
    this.write([], ids);
  }
  async clear(): Promise<void> {
    this.write([], [...this.rows.keys()]);
  }

  private assertNew(rows: T[]) {
    for (const row of rows) if (this.rows.has(row.id)) throw new Error(`${this.name}: "${row.id}" already exists`);
  }

  private write(puts: T[], deletes: string[]) {
    const fileField = FILES[this.name]?.file;
    for (const row of puts) {
      const before = this.rows.get(row.id) as unknown as Record<string, unknown> | undefined;
      const copy = { ...row };
      this.rows.set(row.id, copy);
      queueOp({ table: this.name, id: row.id, row: withoutFile(this.name, copy) });
      if (fileField) {
        const file = (copy as unknown as Record<string, unknown>)[fileField];
        if (file instanceof Blob && file !== before?.[fileField]) queueFile(this.name, row.id, file);
      }
    }
    for (const id of deletes) {
      if (!this.rows.delete(id)) continue;
      queueOp({ table: this.name, id });
      pendingFiles.delete(id);
    }
    if (puts.length || deletes.length) notify();
  }

  // ── Used by studio.ts: changes that come from the server, so nothing is sent back ──

  /** Replaces the table with the server's rows, keeping picked files still in memory and changes not saved yet. */
  load(rows: T[], unsaved: string[]) {
    const fileField = FILES[this.name]?.file;
    const next = new Map<string, T>();
    for (const row of rows) {
      const current = this.rows.get(row.id);
      let value = row;
      if (fileField) {
        const file = (current as unknown as Record<string, unknown> | undefined)?.[fileField];
        if (file instanceof Blob && !(row as unknown as Record<string, unknown>)[fileField]) value = { ...row, [fileField]: file };
      }
      // Keep the same object when nothing changed, so screens don't re-render on every refresh.
      next.set(row.id, current && sameValue(current, value) ? current : value);
    }
    for (const id of unsaved) {
      const current = this.rows.get(id);
      if (current) next.set(id, current);
      else next.delete(id);
    }
    const changed = next.size !== this.rows.size || [...next].some(([id, row]) => this.rows.get(id) !== row);
    this.rows = next;
    if (changed) notify();
  }

  /** Applies rows changed on another device (a live update), leaving alone the rows in `skip`. */
  applyRemote(puts: T[], deletes: string[], skip: Set<string>) {
    const fileField = FILES[this.name]?.file;
    let changed = false;
    for (const row of puts) {
      if (!row || typeof row.id !== 'string' || skip.has(row.id)) continue;
      const current = this.rows.get(row.id);
      let value = row;
      if (fileField) {
        const file = (current as unknown as Record<string, unknown> | undefined)?.[fileField];
        if (file instanceof Blob && !(row as unknown as Record<string, unknown>)[fileField]) value = { ...row, [fileField]: file };
      }
      if (current && sameValue(current, value)) continue;
      this.rows.set(row.id, value);
      changed = true;
    }
    for (const id of deletes) {
      if (!skip.has(id) && this.rows.delete(id)) changed = true;
    }
    if (changed) notify();
  }

  /** The row in memory, right away. */
  peek(id: string): T | undefined {
    return this.rows.get(id);
  }

  /** Empties the table in memory only (signing out). */
  reset() {
    this.rows.clear();
    notify();
  }
}

const tables = {
  contents: new Table<ContentItem>('contents'),
  tasks: new Table<Task>('tasks'),
  pipeline: new Table<PipelineStage>('pipeline'),
  scripts: new Table<Script>('scripts'),
  ideas: new Table<Idea>('ideas'),
  hashtags: new Table<HashtagSet>('hashtags'),
  audio: new Table<AudioTrack>('audio'),
  media: new Table<MediaAsset>('media'),
  trips: new Table<Trip>('trips'),
  settings: new Table<AppSettings>('settings'),
};

export const db = {
  ...tables,
  /** Every table (backups, resets, loading). */
  tables: Object.values(tables) as unknown as Table<Row>[],
  /** Kept for Dexie-style call sites: each write is saved on its own, so this just runs `fn`. */
  transaction<R>(_mode: 'r' | 'rw', _tables: unknown, fn: () => Promise<R>): Promise<R> {
    return fn();
  },
};

const tableByName = (name: string) => db.tables.find((t) => t.name === name);

/**
 * Applies a live update from another device: rows of a server `collection` that were saved there.
 * Rows changed on this device and not yet confirmed by a fresh fetch are left alone (this device's edit wins
 * until the next fetch settles it). Returns false for a collection this app doesn't know.
 */
export function applyRemoteChange(collection: string, put: Row[], del: string[]): boolean {
  const table = tableByName(localName(collection));
  if (!table) return false;
  const skip = new Set([...unsavedIds(table.name), ...idsWrittenSince(table.name, 0)]);
  table.applyRemote(Array.isArray(put) ? put : [], Array.isArray(del) ? del : [], skip);
  useSyncStatus.setState({ checkedAt: Date.now() });
  return true;
}

/** Shallow-merge a partial update into a row. */
export async function patchRow<T extends Row>(table: Table<T>, id: string, changes: Partial<T>): Promise<void> {
  const current = await table.get(id);
  if (!current) return;
  await table.put({ ...current, ...changes });
}

export function defaultSettings(overrides: Partial<AppSettings> = {}): AppSettings {
  return {
    id: 'app',
    creatorName: 'Creator',
    channelName: 'My Food & Travel Diaries',
    avatar: '🧑‍🍳',
    currency: '₹',
    createdAt: nowISO(),
    ...overrides,
  };
}
import { setSaveWaiter, toast } from './toast';
import { create } from 'zustand';
import { ApiError, api, deleteFile, uploadFile } from './api';
import { useAuth } from './auth';
import { uploadProblem } from './config';
import { deleteLocalCopy, readLocalCopy, writeLocalCopy } from './localCopy';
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
 * The studio's data, synced the same way as Swad by Sagarika:
 * - Every change is kept on this device first: in memory, in a copy of the studio (IndexedDB, see localCopy.ts) and,
 *   until the server confirms it, in a list of waiting changes (localStorage). So the app opens straight away,
 *   works while offline or while the server wakes up, and never loses an edit.
 * - One sync at a time sends the waiting changes to the server, then fetches the latest data from MongoDB.
 *   MongoDB is the source of truth: its data replaces what's here, except rows with a change still waiting to go
 *   out (made while that sync ran), which stay as they are and go out next.
 * studio.ts decides when to sync: opening the app, every change, every minute, coming back to the app or back
 * online, live updates from the account's other devices, and the sync button.
 */

export type Row = { id: string };
/** One change waiting for the server; `at` is when it was made (ms). */
type Op = { table: string; id: string; row?: Row; at?: number };

// The videos table keeps its original name in the app; on the server it's the `videos` collection.
const REMOTE_NAMES: Record<string, string> = { contents: 'videos' };
export const remoteName = (table: string) => REMOTE_NAMES[table] ?? table;

// Uploaded files go to Cloudinary (via the API's `files` routes); the row keeps the file's URL. The picked
// file stays on the row in memory, so it shows straight away while it uploads.
const FILES: Record<string, { file: string; url: string }> = {
  media: { file: 'blob', url: 'url' },
  audio: { file: 'fileBlob', url: 'fileUrl' },
};
const BATCH_SIZE = 500;
const UPLOAD_CONCURRENCY = 3;

/** True once the account's studio is open (its copy loaded): syncing and saving the copy are allowed. */
let ready = false;
/** The account whose studio is in memory (its copy on this device is kept up to date). */
let owner: string | null = null;
/** Goes up on signing out, so work that was still under way for the previous account is dropped. */
let generation = 0;

// ───────────────────────── Change notifications ─────────────────────────
const listeners = new Set<() => void>();
let notifyQueued = false;

function notify() {
  scheduleLocalSave();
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

// ───────────────────────── Waiting changes and files ─────────────────────────
type FileJob = { table: string; id: string; blob: Blob };
const pending = new Map<string, Op>();
const pendingFiles = new Map<string, FileJob>();
const failedFiles = new Map<string, string>();
/** Files uploading right now, and when files whose upload failed may be tried again (see startUploads). */
const activeUploads = new Set<string>();
const retryUploadAt = new Map<string, number>();
/** True after sending changes failed, until a send succeeds ("Not saved"). */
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

/** Syncs running that should show "Syncing…" (the automatic ones don't, unless there are changes to send). */
let syncJobs = 0;
let syncError: string | null = null;

function updateSyncStatus() {
  // Only changes count here; files have their own queue (pendingUploads / activeUploads below).
  const waiting = pending.size > 0;
  // Changes on their way to the server show as "Syncing…" until it answers; "Not saved" only after a send failed.
  const phase: SyncPhase =
    syncJobs > 0 || (waiting && !failing) ? 'syncing' : waiting ? 'unsaved' : syncError ? 'offline' : 'synced';
  useSyncStatus.setState({ phase, error: syncError, pendingUploads: pendingFiles.size, activeUploads: activeUploads.size });
}

// ───────────────────────── Waiting changes survive the app closing ─────────────────────────
// Phones freeze or close a backgrounded app without warning. Until the server confirms a change, it's kept in
// localStorage too (only the waiting changes, never the whole studio) and put back the next time the app opens.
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

/** Puts back the changes that hadn't reached the server when the app last closed: on screen, and waiting to go out. */
function restoreUnsavedChanges() {
  const key = unsavedKey();
  if (!key) return;
  let ops: Op[] = [];
  try {
    const parsed: unknown = JSON.parse(localStorage.getItem(key) || '[]');
    if (Array.isArray(parsed)) ops = parsed as Op[];
  } catch {
    /* unreadable: nothing to restore */
  }
  for (const op of ops) {
    const table = tableByName(op?.table);
    if (!table || typeof op.id !== 'string' || !op.at || Date.now() - op.at > UNSAVED_MAX_AGE_MS) continue;
    const opKey = `${op.table}/${op.id}`;
    if (pending.has(opKey)) continue; // already waiting (a second attempt at opening)
    pending.set(opKey, op);
    // Straight into the table: the change is already in the waiting list, so it isn't queued again.
    table.applyRemote(op.row ? [op.row] : [], op.row ? [] : [op.id], new Set());
  }
  backUpPending();
  updateSyncStatus();
}

function queueOp(op: Op) {
  pending.set(`${op.table}/${op.id}`, { ...op, at: Date.now() });
  backUpPending();
  updateSyncStatus();
  requestSyncSoon();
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
  // A file goes up once its row is on the server (startUploads waits for that).
  queueMicrotask(startUploads);
}

// Changes made in the same moment (a bulk add, several fields) go to the server together.
let syncSoonQueued = false;

function requestSyncSoon() {
  if (syncSoonQueued) return;
  syncSoonQueued = true;
  queueMicrotask(() => {
    syncSoonQueued = false;
    // A sync that's running sends them as soon as it finishes (see start).
    if (!running) void syncNow({ quiet: true });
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

/** Sends every waiting change. A change edited again while it was on its way stays waiting (the newer one goes next). */
async function push() {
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

// ───────────────────────── Sync (the same way as Swad by Sagarika) ─────────────────────────
type DataResponse = Record<string, unknown> & {
  _meta?: { serverTime: number; full: boolean };
  changes?: Record<string, Row[]>;
  deleted?: Record<string, string[]>;
};

/** Server time of the last fetch: the next one can ask for just what changed after it. */
let lastServerTime: number | null = null;
let running: Promise<boolean> | null = null;
let again: Promise<boolean> | null = null;
let againQuiet = true;
let againFull = false;
/** toast.success calls waiting for the current changes to reach the server. */
const saveWaiters: ((saved: boolean) => void)[] = [];

function settleWaiters(saved: boolean) {
  for (const resolve of saveWaiters.splice(0)) resolve(saved);
}

/** Fetches from MongoDB (everything, or what changed since the last fetch) and lets it win over what's here. */
async function pull(full: boolean, gen: number) {
  const since = full ? null : lastServerTime;
  const data = await api<DataResponse>('GET', since ? `/data?since=${since}` : '/data');
  if (gen !== generation) return; // signed out meanwhile
  const meta = data?._meta;
  for (const table of db.tables) {
    const name = remoteName(table.name);
    // Rows with a change still waiting to go out stay as they are here (that change goes out next).
    const keep = unsavedIds(table.name);
    if (!meta || meta.full) table.load((data?.[name] as Row[] | undefined) ?? [], keep);
    else table.applyRemote(data.changes?.[name] ?? [], data.deleted?.[name] ?? [], new Set(keep));
  }
  lastServerTime = meta?.serverTime ?? null;
  useSyncStatus.setState({ checkedAt: Date.now() });
}

async function runSync(quiet: boolean, full: boolean): Promise<boolean> {
  const gen = generation;
  if (!quiet) syncJobs += 1;
  updateSyncStatus();
  try {
    // 1 — Send this device's changes first, so the fetch below already includes them.
    let sendError: ApiError | null = null;
    if (pending.size) {
      try {
        await push();
      } catch (err) {
        sendError = err as ApiError;
      }
      // Signed out, or cancelled because the app came back on screen (a fresh sync follows): not an error.
      if (gen !== generation || sendError?.cancelled) return false;
      if (sendError) {
        syncError = sendError.message;
        if (!failing) {
          toast.error("Couldn't save your changes", {
            description: `${syncError} They're kept on this device and go out once the server is reachable.`,
            action: { label: 'Retry', onClick: () => void syncNow() },
          });
        }
        failing = true;
        settleWaiters(false);
        // The server can't be reached: no point fetching. (If it answered with an error, still fetch below, so one
        // change the server refuses can't keep this device from getting everything else.)
        if (sendError.status === undefined) return false;
      } else {
        if (failing) toast.success('All changes saved ✅');
        failing = false;
        useSyncStatus.setState({ savedAt: Date.now() });
        if (!pending.size) settleWaiters(true);
        // Rows are on the server now, so their files can go up (in the background).
        if (pendingFiles.size) queueMicrotask(startUploads);
      }
    }
    // 2 — Fetch the latest data. MongoDB wins, except rows with a change still waiting to go out.
    await pull(full || lastServerTime === null, gen);
    if (gen !== generation || sendError) return false;
    syncError = null;
    return true;
  } catch (err) {
    // The fetch failed. Signed out, or cancelled because the app came back on screen: not an error.
    if (gen !== generation || (err as ApiError).cancelled) return false;
    syncError = (err as Error).message;
    return false;
  } finally {
    if (!quiet) syncJobs -= 1;
    updateSyncStatus();
  }
}

function start(quiet: boolean, full: boolean): Promise<boolean> {
  const run: Promise<boolean> = runSync(quiet, full).finally(() => {
    running = null;
    // Changes made while that sync was finishing go out now (unless another sync is queued anyway, or sending
    // just failed: the retry timer in studio.ts takes care of that).
    if (pending.size && !failing && !again) void syncNow({ quiet: true });
  });
  running = run;
  return run;
}

/**
 * Syncs now: sends this device's waiting changes, then fetches the latest data (`full`: everything, like Swad;
 * otherwise just what changed since the last fetch). Resolves true when everything is in sync.
 * `quiet` syncs (the automatic ones) don't show "Syncing…" unless there are changes to send.
 */
export function syncNow({ quiet = false, full = false }: { quiet?: boolean; full?: boolean } = {}): Promise<boolean> {
  if (!ready || !useAuth.getState().token) return Promise.resolve(false);
  if (!running) return start(quiet, full);
  // One is running and may already be past sending or fetching: run once more after it, so nothing is missed.
  if (again) {
    againQuiet = againQuiet && quiet;
    againFull = againFull || full;
    return again;
  }
  againQuiet = quiet;
  againFull = full;
  again = running.then(() => {
    again = null;
    return syncNow({ quiet: againQuiet, full: againFull });
  });
  return again;
}

export const isSyncRunning = () => running !== null;
export const hasPendingChanges = () => pending.size > 0;
/** Files still uploading: they're only in memory, so closing the app now would lose them. */
export const hasUnsavedFiles = () => pendingFiles.size > 0;

// Success messages ("Task added") wait until the server has confirmed the changes (see toast.ts). Uploads aren't
// waited for: they show their own "Uploading…" → "uploaded" message.
setSaveWaiter(() => {
  if (!pending.size) return null;
  return new Promise<boolean>((resolve) => {
    saveWaiters.push(resolve);
    if (!running) void syncNow({ quiet: true });
  });
});

/** Ids in `table` with changes that haven't reached the server yet. */
const unsavedIds = (table: string) => [...pending.values()].filter((o) => o.table === table).map((o) => o.id);

// ───────────────────────── The copy on this device ─────────────────────────
let saveTimer: number | undefined;
let localDirty = false;

function scheduleLocalSave() {
  if (!ready || !owner) return;
  localDirty = true;
  window.clearTimeout(saveTimer);
  saveTimer = window.setTimeout(saveLocalCopyNow, 400);
}

/** Writes the studio in memory to this device's copy (files still uploading are left out). */
export function saveLocalCopyNow() {
  window.clearTimeout(saveTimer);
  if (!ready || !owner || !localDirty) return;
  localDirty = false;
  const tables = Object.fromEntries(db.tables.map((table) => [table.name, table.snapshot()]));
  void writeLocalCopy(owner, { savedAt: Date.now(), tables });
}

/**
 * Opens the signed-in account's studio: loads the copy kept on this device (if there is one) and puts back the
 * changes that hadn't reached the server. Resolves true when there was a copy to show.
 */
export async function openStudio(userId: string | null): Promise<boolean> {
  const gen = generation;
  const copy = userId ? await readLocalCopy(userId) : null;
  if (gen !== generation) return false;
  owner = userId;
  // A copy without settings is from before onboarding: wait for the server instead.
  const saved = copy && Array.isArray(copy.tables?.settings) && copy.tables.settings.length > 0 ? copy.tables : null;
  if (saved) for (const table of db.tables) table.load(Array.isArray(saved[table.name]) ? saved[table.name] : [], unsavedIds(table.name));
  restoreUnsavedChanges();
  ready = true;
  return saved !== null;
}

/** Signing out: forgets the studio in memory and on this device (waiting changes stay for the next sign-in). */
export function closeStudio() {
  const userId = owner;
  generation += 1;
  ready = false;
  owner = null;
  lastServerTime = null;
  window.clearTimeout(saveTimer);
  localDirty = false;
  discardPending();
  for (const table of db.tables) table.reset();
  if (userId) void deleteLocalCopy(userId);
}

/** Forgets waiting changes in memory (signing out; their copy in localStorage is sent after the next sign-in). */
function discardPending() {
  pending.clear();
  pendingFiles.clear();
  failedFiles.clear();
  retryUploadAt.clear();
  window.clearTimeout(uploadTimer);
  failing = false;
  syncError = null;
  settleWaiters(false);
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

  // Writes (kept on this device, then sent to the server by the next sync)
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

  // ── Used by the sync and the copy on this device: nothing here is sent to the server ──

  /** Replaces the table with `rows` (the server's), keeping picked files still in memory and the rows in `unsaved`. */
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

  /** Applies rows changed elsewhere (what changed since the last fetch), leaving alone the rows in `skip`. */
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

  /** The rows as kept in this device's copy: without picked files that are only in memory while they upload. */
  snapshot(): Row[] {
    return this.list().map((row) => withoutFile(this.name, row));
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

const tableByName = (name: string | undefined) => db.tables.find((t) => t.name === name);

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

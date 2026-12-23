import { toast } from 'sonner';
import { ApiError, api, deleteFile, uploadFile } from './api';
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
type Op = { table: string; id: string; row?: Row };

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
let flushing: Promise<boolean> | null = null;
let flushQueued = false;
let failing = false;

function queueOp(op: Op) {
  pending.set(`${op.table}/${op.id}`, op);
  scheduleFlush();
}

function queueFile(table: string, id: string, blob: Blob) {
  const problem = uploadProblem(blob);
  if (problem) {
    toast.error('That file is too big to upload', { description: `${problem} Add bigger ones as a link instead.` });
    return;
  }
  pendingFiles.set(id, { table, id, blob });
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

async function sendPending() {
  const byTable = new Map<string, Op[]>();
  for (const op of pending.values()) byTable.set(op.table, [...(byTable.get(op.table) ?? []), op]);
  for (const [table, ops] of byTable) {
    for (let i = 0; i < ops.length; i += BATCH_SIZE) {
      const batch = ops.slice(i, i + BATCH_SIZE);
      await api('POST', `/${remoteName(table)}/bulk`, {
        put: batch.filter((o) => o.row).map((o) => o.row),
        delete: batch.filter((o) => !o.row).map((o) => o.id),
      });
      for (const op of batch) {
        const key = `${op.table}/${op.id}`;
        if (pending.get(key) === op) pending.delete(key);
      }
    }
  }
  // Rows first, so the server never gets a file for a row it doesn't have yet.
  for (const [id, job] of [...pendingFiles]) if (!pending.has(`${job.table}/${id}`)) await sendFile(id, job);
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
    toast.error(`Couldn't upload ${name}`, { description: (err as Error).message });
    return;
  }
  if (pendingFiles.get(id) !== job) {
    toast.dismiss(toastId); // replaced or removed while uploading
    return;
  }
  pendingFiles.delete(id);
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
      try {
        while (pending.size || pendingFiles.size) await sendPending();
        if (failing) toast.success('All changes saved ✅');
        failing = false;
        return true;
      } catch (err) {
        if (!failing) {
          toast.error("Couldn't save your changes", {
            description: `${(err as Error).message} They'll be saved once the server is reachable.`,
            action: { label: 'Retry', onClick: () => void flush() },
          });
        }
        failing = true;
        return false;
      } finally {
        flushing = null;
      }
    })();
  }
  return flushing;
}

export const hasUnsavedChanges = () => pending.size > 0 || pendingFiles.size > 0 || flushing !== null;

/** Ids in `table` with changes that haven't reached the server yet. */
export const unsavedIds = (table: string) => [...pending.values()].filter((o) => o.table === table).map((o) => o.id);

/** Forgets unsaved changes (signing out). */
export function discardPending() {
  pending.clear();
  pendingFiles.clear();
  failing = false;
}

function withoutFile(table: string, row: Row): Row {
  const field = FILES[table]?.file;
  if (!field || !(field in row)) return row;
  const { [field]: _file, ...rest } = row as unknown as Record<string, unknown>;
  return rest as unknown as Row;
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
      let value = row;
      if (fileField) {
        const file = (this.rows.get(row.id) as unknown as Record<string, unknown> | undefined)?.[fileField];
        if (file instanceof Blob && !(row as unknown as Record<string, unknown>)[fileField]) value = { ...row, [fileField]: file };
      }
      next.set(row.id, value);
    }
    for (const id of unsaved) {
      const current = this.rows.get(id);
      if (current) next.set(id, current);
      else next.delete(id);
    }
    this.rows = next;
    notify();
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
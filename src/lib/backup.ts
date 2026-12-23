import { ensurePipeline } from './actions';
import { db, type Row } from './db';
import { downloadBlob, todayStr } from './utils';

// Uploaded files: the picked file (in memory while it uploads) and its Cloudinary URL.
const FILES: Record<string, { file: string; url: string }> = {
  media: { file: 'blob', url: 'url' },
  audio: { file: 'fileBlob', url: 'fileUrl' },
};

function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as string);
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });
}

async function dataUrlToBlob(dataUrl: string): Promise<Blob> {
  const res = await fetch(dataUrl);
  return res.blob();
}

/** Downloads an uploaded file from Cloudinary (other links are left alone). */
async function fetchUploaded(url: unknown): Promise<Blob | undefined> {
  if (typeof url !== 'string' || !url.includes('res.cloudinary.com/')) return undefined;
  try {
    const res = await fetch(url);
    return res.ok ? await res.blob() : undefined;
  } catch {
    return undefined;
  }
}

/** Export every table as JSON. With `includeFiles`, uploaded files are embedded too (as data URLs). */
export async function exportBackup(includeFiles: boolean) {
  const tables: Record<string, unknown[]> = {};
  for (const table of db.tables) {
    const rows = (await table.toArray()) as unknown as Record<string, unknown>[];
    const spec = FILES[table.name];
    if (!spec) {
      tables[table.name] = rows;
      continue;
    }
    tables[table.name] = await Promise.all(
      rows.map(async (row) => {
        const { [spec.file]: picked, ...rest } = row;
        if (!includeFiles) return rest;
        const blob = picked instanceof Blob ? picked : await fetchUploaded(rest[spec.url]);
        return blob ? { ...rest, [spec.file]: { __blob: await blobToDataUrl(blob) } } : rest;
      }),
    );
  }
  // `app` stays 'whisk-and-wander' (the original name) so older backups keep restoring.
  const payload = { app: 'whisk-and-wander', version: 1, exportedAt: new Date().toISOString(), tables };
  downloadBlob(new Blob([JSON.stringify(payload)], { type: 'application/json' }), `forks-and-flames-backup-${todayStr()}.json`);
}

/** Replace all data with the contents of a backup file. Embedded files are uploaded again. */
export async function importBackup(file: File): Promise<number> {
  const parsed = JSON.parse(await file.text());
  if (parsed?.app !== 'whisk-and-wander' || typeof parsed.tables !== 'object') {
    throw new Error('This does not look like a Forks and Flames backup file.');
  }
  const known = new Set(db.tables.map((t) => t.name));
  const prepared: Record<string, Record<string, unknown>[]> = {};
  let count = 0;
  for (const [name, rows] of Object.entries(parsed.tables as Record<string, Record<string, unknown>[]>)) {
    if (!known.has(name) || !Array.isArray(rows)) continue;
    const spec = FILES[name];
    prepared[name] = await Promise.all(
      rows.map(async (row) => {
        const value = spec ? (row[spec.file] as { __blob?: string } | undefined) : undefined;
        if (spec && value && typeof value === 'object' && value.__blob) {
          return { ...row, [spec.file]: await dataUrlToBlob(value.__blob) };
        }
        return row;
      }),
    );
    count += rows.length;
  }
  // All in one go (no awaits in between), so a row that's both cleared and restored is sent as one update.
  for (const table of db.tables) {
    void table.clear();
    const rows = prepared[table.name];
    if (rows?.length) void table.bulkPut(rows as unknown as Row[]);
  }
  await ensurePipeline();
  return count;
}
import { db } from './db';
import { downloadBlob, todayStr } from './utils';

const BLOB_FIELDS: Record<string, string> = { media: 'blob', audio: 'fileBlob' };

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

/** Export every table as JSON. Uploaded files are embedded as data URLs when `includeFiles`. */
export async function exportBackup(includeFiles: boolean) {
  const tables: Record<string, unknown[]> = {};
  for (const table of db.tables) {
    const rows = await table.toArray();
    const field = BLOB_FIELDS[table.name];
    if (field) {
      tables[table.name] = await Promise.all(
        rows.map(async (row: Record<string, unknown>) => {
          const blob = row[field];
          if (!(blob instanceof Blob)) return row;
          if (!includeFiles) {
            const copy = { ...row };
            delete copy[field];
            return copy;
          }
          return { ...row, [field]: { __blob: await blobToDataUrl(blob) } };
        }),
      );
    } else {
      tables[table.name] = rows;
    }
  }
  // `app` stays 'whisk-and-wander' (the original name) so older backups keep restoring.
  const payload = { app: 'whisk-and-wander', version: 1, exportedAt: new Date().toISOString(), tables };
  downloadBlob(new Blob([JSON.stringify(payload)], { type: 'application/json' }), `forks-and-flames-backup-${todayStr()}.json`);
}

/** Replace all data with the contents of a backup file. */
export async function importBackup(file: File): Promise<number> {
  const parsed = JSON.parse(await file.text());
  if (parsed?.app !== 'whisk-and-wander' || typeof parsed.tables !== 'object') {
    throw new Error('This does not look like a Forks and Flames backup file.');
  }
  // Decode embedded files before opening the transaction (async work outside IndexedDB).
  const prepared: Record<string, Record<string, unknown>[]> = {};
  let count = 0;
  for (const [name, rows] of Object.entries(parsed.tables as Record<string, Record<string, unknown>[]>)) {
    const field = BLOB_FIELDS[name];
    prepared[name] = await Promise.all(
      rows.map(async (row) => {
        const value = field ? (row[field] as { __blob?: string } | undefined) : undefined;
        if (field && value && typeof value === 'object' && value.__blob) {
          return { ...row, [field]: await dataUrlToBlob(value.__blob) };
        }
        return row;
      }),
    );
    count += rows.length;
  }
  await db.transaction('rw', db.tables, async () => {
    for (const table of db.tables) {
      await table.clear();
      const rows = prepared[table.name];
      if (rows?.length) await table.bulkPut(rows);
    }
  });
  return count;
}

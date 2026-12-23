import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { MongoClient } from 'mongodb';

const FILE = join(dirname(fileURLToPath(import.meta.url)), '..', 'data', 'state.json');
// With MONGODB_URI set, the whole state is a single document in the `state` collection.
const DOC_ID = 'studio';

let collection = null;
let cache = null;

/** Connects to MongoDB when MONGODB_URI is set (otherwise uses data/state.json) and loads the saved state. */
export async function initStore() {
  const uri = (process.env.MONGODB_URI || '').trim();
  if (!uri) {
    await loadState();
    return 'local file (data/state.json)';
  }
  const dbName = (process.env.DB_NAME || '').trim() || 'forks_and_flames';
  const client = new MongoClient(uri, { ignoreUndefined: true });
  await client.connect();
  collection = client.db(dbName).collection('state');
  await loadState();
  return `MongoDB (database "${dbName}")`;
}

export const storageKind = () => (collection ? 'mongodb' : 'file');

/** Latest snapshot pushed by the studio + a ledger of what was already sent. */
export async function loadState() {
  if (cache) return cache;
  if (collection) {
    // Let database errors propagate: starting from {} would overwrite the saved ledger on the next save.
    cache = (await collection.findOne({ _id: DOC_ID }, { projection: { _id: 0 } })) ?? {};
  } else {
    try {
      cache = JSON.parse(await readFile(FILE, 'utf8'));
    } catch {
      cache = {};
    }
  }
  cache.sent ??= {};
  return cache;
}

export async function saveState(next) {
  cache = next;
  if (collection) {
    await collection.replaceOne({ _id: DOC_ID }, next, { upsert: true });
    return;
  }
  await mkdir(dirname(FILE), { recursive: true });
  await writeFile(FILE, JSON.stringify(next, null, 2));
}

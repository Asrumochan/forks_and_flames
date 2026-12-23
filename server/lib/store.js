import { MongoClient } from 'mongodb';

// The whole state is a single document in the `state` collection.
const DOC_ID = 'studio';

let database = null;
let collection = null;
let cache = null;

/** The connected MongoDB database (set once initStore has finished). */
export const getDb = () => database;

/** Connects to MongoDB (MONGODB_URI is required) and loads the saved state. */
export async function initStore() {
  const uri = (process.env.MONGODB_URI || '').trim();
  if (!uri) {
    throw new Error("MONGODB_URI is not set. Add your MongoDB connection string to server/.env or the host's environment variables.");
  }
  const dbName = (process.env.DB_NAME || '').trim() || 'forks_and_flames';
  const client = new MongoClient(uri, { ignoreUndefined: true });
  await client.connect();
  database = client.db(dbName);
  collection = database.collection('state');
  await loadState();
  return `MongoDB (database "${dbName}")`;
}

/** Latest snapshot pushed by the studio + a ledger of what was already sent. */
export async function loadState() {
  if (cache) return cache;
  // Let database errors propagate: starting from {} would overwrite the saved ledger on the next save.
  cache = (await collection.findOne({ _id: DOC_ID }, { projection: { _id: 0 } })) ?? {};
  cache.sent ??= {};
  return cache;
}

export async function saveState(next) {
  cache = next;
  await collection.replaceOne({ _id: DOC_ID }, next, { upsert: true });
}

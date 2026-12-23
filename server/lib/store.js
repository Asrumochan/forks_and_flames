import { MongoClient } from 'mongodb';

let database = null;

/** The connected MongoDB database (set once initStore has finished). */
export const getDb = () => database;

/** Connects to MongoDB (MONGODB_URI is required). */
export async function initStore() {
  const uri = (process.env.MONGODB_URI || '').trim();
  if (!uri) {
    throw new Error("MONGODB_URI is not set. Add your MongoDB connection string to server/.env or the host's environment variables.");
  }
  const dbName = (process.env.DB_NAME || '').trim() || 'forks_and_flames';
  const client = new MongoClient(uri, { ignoreUndefined: true });
  await client.connect();
  database = client.db(dbName);
  return `MongoDB (database "${dbName}")`;
}
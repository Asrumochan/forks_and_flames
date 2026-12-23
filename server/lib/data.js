// Studio data: one MongoDB collection per kind of data, every document tagged with its account's `userId`.
// Documents are stored as { userId, id, ...fields }; responses return just the app's own fields.
import { Router } from 'express';
import { getDb } from './store.js';
import { userFromRequest } from './auth.js';
import { publish } from './events.js';
import { deleteFiles, pruneFiles } from './files.js';

export const COLLECTIONS = ['videos', 'tasks', 'pipeline', 'scripts', 'ideas', 'hashtags', 'audio', 'media', 'trips', 'settings'];

// Older apps called the videos collection `contents`; both names reach the same data.
const ALIASES = { contents: 'videos' };
// Rows that own an uploaded file (see files.js): deleting the row deletes its file.
const FILE_OWNERS = new Set(['media', 'audio']);
// Collections earlier versions created that nothing uses any more (analytics, brand deals, the activity
// and notification logs, and the old notification scheduler's `state`). They're dropped at startup.
const OBSOLETE = ['metrics', 'followers', 'collabs', 'notifications', 'activity', 'state'];

const MAX_ID_LENGTH = 100;
const wrap = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);
const col = (name) => getDb().collection(name);
const resolve = (name) => ALIASES[name] ?? name;
const validId = (id) => typeof id === 'string' && id.length > 0 && id.length <= MAX_ID_LENGTH;
const isRow = (row) => row && typeof row === 'object' && !Array.isArray(row) && validId(row.id);

/** Strips storage-only fields before sending a document back to the app. */
const toRow = ({ _id, userId, ...row }) => row;

/** Tells the account's other devices what changed (see events.js). */
const announce = (req, event) => publish(req.userId, event, req.get('x-client-id'));
const announceChange = (req, put = [], del = []) =>
  announce(req, { type: 'change', collection: req.collectionName, put: put.map(toRow), delete: del });

/** Builds the stored document; the server decides `userId` and the body can't override `_id`. */
function toDoc(userId, row) {
  const { _id, userId: _ignored, ...fields } = row;
  return { ...fields, userId };
}

/** Renames `contents` to `videos` once, keeping the data. */
async function renameLegacyVideos(existing) {
  if (!existing.has('contents')) return;
  try {
    if (existing.has('videos')) {
      if ((await col('videos').countDocuments({}, { limit: 1 })) > 0) {
        console.warn('⚠️  Both "contents" and "videos" hold data; leaving "contents" untouched.');
        return;
      }
      await col('videos').drop();
    }
    await col('contents').rename('videos');
  } catch (err) {
    console.warn(`⚠️  Could not rename "contents" to "videos": ${err?.message || err}`);
  }
}

/** Sets up the collections and returns a line for the startup log. */
export async function initData() {
  const names = async () => new Set((await getDb().listCollections({}, { nameOnly: true }).toArray()).map((c) => c.name));
  await renameLegacyVideos(await names());
  const existing = await names();
  const dropped = [];
  for (const name of OBSOLETE.filter((n) => existing.has(n))) {
    try {
      await col(name).drop();
      dropped.push(name);
    } catch (err) {
      console.warn(`⚠️  Could not drop the unused "${name}" collection: ${err?.message || err}`);
    }
  }
  await Promise.all(COLLECTIONS.map((name) => col(name).createIndex({ userId: 1, id: 1 }, { unique: true })));
  return `${COLLECTIONS.length} collections${dropped.length ? ` (dropped unused: ${dropped.join(', ')})` : ''}`;
}

async function replaceAll(userId, body) {
  const entries = Object.entries(body).map(([name, rows]) => [resolve(name), rows]);
  for (const [name, rows] of entries) {
    if (!COLLECTIONS.includes(name)) continue;
    if (!Array.isArray(rows) || !rows.every(isRow)) throw Object.assign(new Error(`"${name}" must be a list of rows with an "id".`), { status: 400 });
    await col(name).deleteMany({ userId });
    if (rows.length) await col(name).insertMany(rows.map((row) => toDoc(userId, row)), { ordered: false });
  }
  if (entries.some(([name]) => FILE_OWNERS.has(name))) await pruneFiles(userId);
}

export const dataRouter = Router();

// Every data route needs a signed-in user: the data belongs to an account, not to the shared API key.
dataRouter.use((req, res, next) => {
  const claims = userFromRequest(req);
  if (!claims) return res.status(401).json({ error: 'Sign in to access your studio data.' });
  req.userId = claims.sub;
  next();
});

// ───────── Everything at once (loading the app, restoring a backup) ─────────
dataRouter.get('/data', wrap(async (req, res) => {
  const entries = await Promise.all(
    COLLECTIONS.map(async (name) => [name, (await col(name).find({ userId: req.userId }).toArray()).map(toRow)]),
  );
  res.json(Object.fromEntries(entries));
}));

dataRouter.put('/data', wrap(async (req, res) => {
  if (!req.body || typeof req.body !== 'object' || Array.isArray(req.body)) return res.status(400).json({ error: 'Send an object of collections.' });
  await replaceAll(req.userId, req.body);
  announce(req, { type: 'refresh' });
  res.json({ ok: true });
}));

// ───────── One collection: /api/videos, /api/tasks, … ─────────
const collection = Router({ mergeParams: true });

dataRouter.use('/:collection', (req, res, next) => {
  const name = resolve(req.params.collection);
  if (!COLLECTIONS.includes(name)) return next('router');
  req.collectionName = name;
  req.collection = col(name);
  next();
}, collection);

const afterDelete = async (req, ids) => {
  if (FILE_OWNERS.has(req.collectionName)) await deleteFiles(req.userId, ids);
};

collection.get('/', wrap(async (req, res) => {
  res.json((await req.collection.find({ userId: req.userId }).toArray()).map(toRow));
}));

/** Batch changes: { put: [row…], delete: [id…] }. This is what the app sends for every edit. */
collection.post('/bulk', wrap(async (req, res) => {
  const put = req.body?.put ?? [];
  const del = req.body?.delete ?? [];
  if (!Array.isArray(put) || !put.every(isRow)) return res.status(400).json({ error: '"put" must be a list of rows with an "id".' });
  if (!Array.isArray(del) || !del.every(validId)) return res.status(400).json({ error: '"delete" must be a list of ids.' });
  const ops = [
    ...put.map((row) => ({ replaceOne: { filter: { userId: req.userId, id: row.id }, replacement: toDoc(req.userId, row), upsert: true } })),
    ...del.map((id) => ({ deleteOne: { filter: { userId: req.userId, id } } })),
  ];
  if (ops.length) await req.collection.bulkWrite(ops, { ordered: false });
  await afterDelete(req, del);
  if (ops.length) announceChange(req, put, del);
  res.json({ ok: true, put: put.length, deleted: del.length });
}));

collection.get('/:id', wrap(async (req, res) => {
  const doc = await req.collection.findOne({ userId: req.userId, id: req.params.id });
  if (!doc) return res.status(404).json({ error: 'Not found.' });
  res.json(toRow(doc));
}));

collection.post('/', wrap(async (req, res) => {
  if (!isRow(req.body)) return res.status(400).json({ error: 'Send a row with an "id".' });
  try {
    await req.collection.insertOne(toDoc(req.userId, req.body));
  } catch (err) {
    if (err?.code === 11000) return res.status(409).json({ error: 'A row with this id already exists.' });
    throw err;
  }
  announceChange(req, [req.body]);
  res.status(201).json(req.body);
}));

collection.put('/:id', wrap(async (req, res) => {
  if (!req.body || typeof req.body !== 'object' || Array.isArray(req.body)) return res.status(400).json({ error: 'Send the row as a JSON object.' });
  const row = { ...req.body, id: req.params.id };
  if (!isRow(row)) return res.status(400).json({ error: 'That id is not valid.' });
  await req.collection.replaceOne({ userId: req.userId, id: row.id }, toDoc(req.userId, row), { upsert: true });
  announceChange(req, [row]);
  res.json(toRow(toDoc(req.userId, row)));
}));

collection.patch('/:id', wrap(async (req, res) => {
  if (!req.body || typeof req.body !== 'object' || Array.isArray(req.body)) return res.status(400).json({ error: 'Send the changes as a JSON object.' });
  const { _id, userId, id, ...changes } = req.body;
  if (!Object.keys(changes).length) return res.status(400).json({ error: 'Nothing to change.' });
  const doc = await req.collection.findOneAndUpdate(
    { userId: req.userId, id: req.params.id },
    { $set: changes },
    { returnDocument: 'after' },
  );
  if (!doc) return res.status(404).json({ error: 'Not found.' });
  announceChange(req, [doc]);
  res.json(toRow(doc));
}));

collection.delete('/:id', wrap(async (req, res) => {
  const { deletedCount } = await req.collection.deleteOne({ userId: req.userId, id: req.params.id });
  if (!deletedCount) return res.status(404).json({ error: 'Not found.' });
  await afterDelete(req, [req.params.id]);
  announceChange(req, [], [req.params.id]);
  res.status(204).end();
}));
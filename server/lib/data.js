// Studio data: one MongoDB collection per table (tasks, contents, scripts…), every document scoped to its user.
// Documents are stored as { userId, id, ...fields }; responses return just the app's own fields.
import { Router } from 'express';
import { getDb } from './store.js';
import { userFromRequest } from './auth.js';

export const COLLECTIONS = [
  'contents',
  'tasks',
  'scripts',
  'audio',
  'media',
  'metrics',
  'followers',
  'ideas',
  'hashtags',
  'collabs',
  'trips',
  'notifications',
  'activity',
  'settings',
];

const MAX_ID_LENGTH = 100;
const wrap = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);
const col = (name) => getDb().collection(name);
const validId = (id) => typeof id === 'string' && id.length > 0 && id.length <= MAX_ID_LENGTH;
const isRow = (row) => row && typeof row === 'object' && !Array.isArray(row) && validId(row.id);

/** Strips storage-only fields before sending a document back to the app. */
const toRow = ({ _id, userId, ...row }) => row;

/** Builds the stored document; the server decides `userId` and the body can't override `_id`. */
function toDoc(userId, row) {
  const { _id, userId: _ignored, ...fields } = row;
  return { ...fields, userId };
}

/** Creates the per-user unique index on every collection; returns a line for the startup log. */
export async function initData() {
  await Promise.all(COLLECTIONS.map((name) => col(name).createIndex({ userId: 1, id: 1 }, { unique: true })));
  return `${COLLECTIONS.length} collections`;
}

async function replaceAll(userId, body) {
  for (const name of COLLECTIONS) {
    const rows = body[name];
    if (rows === undefined) continue;
    if (!Array.isArray(rows) || !rows.every(isRow)) throw Object.assign(new Error(`"${name}" must be a list of rows with an "id".`), { status: 400 });
    await col(name).deleteMany({ userId });
    if (rows.length) await col(name).insertMany(rows.map((row) => toDoc(userId, row)), { ordered: false });
  }
}

export const dataRouter = Router();

// Every data route needs a signed-in user: the data belongs to an account, not to the shared API key.
dataRouter.use((req, res, next) => {
  const claims = userFromRequest(req);
  if (!claims) return res.status(401).json({ error: 'Sign in to access your studio data.' });
  req.userId = claims.sub;
  next();
});

// ───────── Everything at once (first load on a new device, restores) ─────────
dataRouter.get('/data', wrap(async (req, res) => {
  const entries = await Promise.all(
    COLLECTIONS.map(async (name) => [name, (await col(name).find({ userId: req.userId }).toArray()).map(toRow)]),
  );
  res.json(Object.fromEntries(entries));
}));

dataRouter.put('/data', wrap(async (req, res) => {
  if (!req.body || typeof req.body !== 'object') return res.status(400).json({ error: 'Send an object of collections.' });
  await replaceAll(req.userId, req.body);
  res.json({ ok: true });
}));

// ───────── One collection: /api/tasks, /api/contents, … ─────────
const collection = Router({ mergeParams: true });

dataRouter.use('/:collection', (req, res, next) => {
  if (!COLLECTIONS.includes(req.params.collection)) return next('router');
  req.collection = col(req.params.collection);
  next();
}, collection);

collection.get('/', wrap(async (req, res) => {
  res.json((await req.collection.find({ userId: req.userId }).toArray()).map(toRow));
}));

/** Batch changes from the app's sync queue: { put: [row…], delete: [id…] }. */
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
  res.status(201).json(req.body);
}));

collection.put('/:id', wrap(async (req, res) => {
  if (!req.body || typeof req.body !== 'object' || Array.isArray(req.body)) return res.status(400).json({ error: 'Send the row as a JSON object.' });
  const row = { ...req.body, id: req.params.id };
  if (!isRow(row)) return res.status(400).json({ error: 'That id is not valid.' });
  await req.collection.replaceOne({ userId: req.userId, id: row.id }, toDoc(req.userId, row), { upsert: true });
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
  res.json(toRow(doc));
}));

collection.delete('/:id', wrap(async (req, res) => {
  const { deletedCount } = await req.collection.deleteOne({ userId: req.userId, id: req.params.id });
  if (!deletedCount) return res.status(404).json({ error: 'Not found.' });
  res.status(204).end();
}));

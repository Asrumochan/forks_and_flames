// Studio data: one MongoDB collection per kind of data, every document tagged with its account's `userId`.
// Documents are stored as { userId, id, _mt, ...fields }. `_mt` is the server time (ms) of the row's last change,
// so the app can ask "what changed since my last sync?" (GET /api/data?since=…) instead of downloading everything.
// A deleted row leaves a tiny tombstone { userId, id, _deleted: true, _mt } for 30 days, so the account's other
// devices learn about the deletion too. Responses return just the app's own fields.
import { promisify } from 'node:util';
import { brotliCompress, constants as zlib, gzip } from 'node:zlib';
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

const TOMBSTONE_MS = 30 * 24 * 60 * 60 * 1000;
// "Changed since" reaches a little further back, so a write that was finishing while the previous sync ran is
// never missed (getting a row twice is harmless).
const SINCE_OVERLAP_MS = 10_000;
const MAX_CHANGES = 5_000;
const MAX_ID_LENGTH = 100;

const wrap = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);
const col = (name) => getDb().collection(name);
const meta = () => getDb().collection('meta'); // per account: { userId, resetAt } after a whole-studio restore
const resolve = (name) => ALIASES[name] ?? name;
const validId = (id) => typeof id === 'string' && id.length > 0 && id.length <= MAX_ID_LENGTH;
const isRow = (row) => row && typeof row === 'object' && !Array.isArray(row) && validId(row.id);

/** Rows that exist (not deleted) for an account. */
const live = (userId) => ({ userId, _deleted: { $ne: true } });
/** Storage-only fields, left out of what's read from MongoDB and sent to the app. */
const ROW_FIELDS = { projection: { _id: 0, userId: 0, _mt: 0, _deleted: 0 } };

/** Strips storage-only fields before sending a row to the app. */
const toRow = ({ _id, userId, _mt, _deleted, ...row }) => row;

/** Builds the stored document: the server decides `userId` and `_mt`; the body can't set storage fields. */
function toDoc(userId, row, now, actor) {
  const { _id, userId: _u, _mt, _deleted, ...fields } = row;
  return { ...fields, createdBy: fields.createdBy || actor, updatedBy: actor, userId, _mt: now };
}

const putOp = (userId, row, now, actor) => ({
  replaceOne: { filter: { userId, id: row.id }, replacement: toDoc(userId, row, now, actor), upsert: true },
});
const deleteOp = (userId, id, now) => ({
  replaceOne: { filter: { userId, id }, replacement: { userId, id, _deleted: true, _mt: now }, upsert: true },
});

/** Tells the account's other devices what changed (see events.js). */
const announce = (req, event) => publish(req.userId, event, req.get('x-client-id'));
const announceChange = (req, collection, put = [], del = []) =>
  announce(req, { type: 'change', collection, put: put.map(toRow), delete: del });

// ───────── Compressed JSON (studio data shrinks to a fraction of its size) ─────────
const brotli = promisify(brotliCompress);
const gzipAsync = promisify(gzip);

async function sendJson(req, res, body) {
  const json = JSON.stringify(body);
  const accepts = req.get('accept-encoding') || '';
  res.set('Content-Type', 'application/json; charset=utf-8');
  res.vary('Accept-Encoding');
  if (json.length > 1024 && /\bbr\b/.test(accepts)) {
    res.set('Content-Encoding', 'br');
    return res.send(await brotli(json, { params: { [zlib.BROTLI_PARAM_QUALITY]: 5, [zlib.BROTLI_PARAM_SIZE_HINT]: json.length } }));
  }
  if (json.length > 1024 && /\bgzip\b/.test(accepts)) {
    res.set('Content-Encoding', 'gzip');
    return res.send(await gzipAsync(json, { level: 6 }));
  }
  res.send(json);
}

// ───────── Setup ─────────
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

/** Removes tombstones nobody needs any more (devices that haven't synced for 30 days get everything anew). */
async function pruneTombstones() {
  const cutoff = Date.now() - TOMBSTONE_MS;
  await Promise.all(COLLECTIONS.map((name) => col(name).deleteMany({ _deleted: true, _mt: { $lt: cutoff } })));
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
  await Promise.all([
    ...COLLECTIONS.flatMap((name) => [
      col(name).createIndex({ userId: 1, id: 1 }, { unique: true }),
      col(name).createIndex({ userId: 1, _mt: 1 }),
    ]),
    meta().createIndex({ userId: 1 }, { unique: true }),
  ]);
  await pruneTombstones();
  setInterval(() => void pruneTombstones().catch(() => undefined), 24 * 60 * 60 * 1000).unref();
  return `${COLLECTIONS.length} collections${dropped.length ? ` (dropped unused: ${dropped.join(', ')})` : ''}`;
}

/** Replaces the account's whole studio (restoring a backup). Devices then fetch everything anew. */
async function replaceAll(userId, body) {
  const now = Date.now();
  const entries = Object.entries(body).map(([name, rows]) => [resolve(name), rows]);
  for (const [name, rows] of entries) {
    if (!COLLECTIONS.includes(name)) continue;
    if (!Array.isArray(rows) || !rows.every(isRow)) throw Object.assign(new Error(`"${name}" must be a list of rows with an "id".`), { status: 400 });
    await col(name).deleteMany({ userId });
    if (rows.length) await col(name).insertMany(rows.map((row) => toDoc(userId, row, now, 'restore')), { ordered: false });
  }
  await meta().updateOne({ userId }, { $set: { resetAt: now } }, { upsert: true });
  if (entries.some(([name]) => FILE_OWNERS.has(name))) await pruneFiles(userId);
}

export const dataRouter = Router();

// Every data route needs a signed-in user: the data belongs to an account, not to the shared API key.
dataRouter.use((req, res, next) => {
  const claims = userFromRequest(req);
  if (!claims) return res.status(401).json({ error: 'Sign in to access your studio data.' });
  req.userId = claims.sub;
  req.userName = claims.name || claims.email || claims.sub;
  next();
});

// ───────── The whole studio, or just what changed since the last sync ─────────
dataRouter.get('/data', wrap(async (req, res) => {
  const serverTime = Date.now();
  const since = Number(req.query.since);
  const account = await meta().findOne({ userId: req.userId });
  const incremental =
    Number.isFinite(since) && since > 0 && serverTime - since < TOMBSTONE_MS && !((account?.resetAt ?? 0) > since);

  if (!incremental) {
    const entries = await Promise.all(
      COLLECTIONS.map(async (name) => [name, await col(name).find(live(req.userId), ROW_FIELDS).toArray()]),
    );
    return sendJson(req, res, { ...Object.fromEntries(entries), _meta: { serverTime, full: true } });
  }

  const changes = {};
  const deleted = {};
  await Promise.all(
    COLLECTIONS.map(async (name) => {
      const docs = await col(name)
        .find({ userId: req.userId, _mt: { $gt: since - SINCE_OVERLAP_MS } }, { projection: { _id: 0, userId: 0, _mt: 0 } })
        .toArray();
      for (const doc of docs) {
        if (doc._deleted) (deleted[name] ??= []).push(doc.id);
        else (changes[name] ??= []).push(doc);
      }
    }),
  );
  sendJson(req, res, { _meta: { serverTime, full: false }, changes, deleted });
}));

dataRouter.put('/data', wrap(async (req, res) => {
  if (!req.body || typeof req.body !== 'object' || Array.isArray(req.body)) return res.status(400).json({ error: 'Send an object of collections.' });
  await replaceAll(req.userId, req.body);
  announce(req, { type: 'refresh' });
  res.json({ ok: true });
}));

// ───────── Every change of a save in one request ─────────
/** { changes: { videos: { put: [row…], delete: [id…] }, tasks: { … } } } — what the app sends for each save. */
dataRouter.post('/changes', wrap(async (req, res) => {
  const body = req.body?.changes;
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return res.status(400).json({ error: 'Send { changes: { collection: { put: [], delete: [] } } }.' });
  }
  const batches = [];
  let total = 0;
  for (const [key, value] of Object.entries(body)) {
    const name = resolve(key);
    if (!COLLECTIONS.includes(name)) return res.status(400).json({ error: `Unknown collection "${key}".` });
    const put = value?.put ?? [];
    const del = value?.delete ?? [];
    if (!Array.isArray(put) || !put.every(isRow)) return res.status(400).json({ error: `"${key}.put" must be a list of rows with an "id".` });
    if (!Array.isArray(del) || !del.every(validId)) return res.status(400).json({ error: `"${key}.delete" must be a list of ids.` });
    total += put.length + del.length;
    if (put.length || del.length) batches.push({ name, put, del });
  }
  if (total > MAX_CHANGES) return res.status(413).json({ error: `Too many changes in one request (${MAX_CHANGES} max).` });

  const now = Date.now();
  await Promise.all(
    batches.map(async ({ name, put, del }) => {
      await col(name).bulkWrite([...put.map((row) => putOp(req.userId, row, now, req.userName)), ...del.map((id) => deleteOp(req.userId, id, now))], {
        ordered: false,
      });
      await col(name).updateMany({ userId: req.userId, id: { $in: put.map((row) => row.id) } }, { $set: { updatedBy: req.userName } });
      if (put.length) {
        await col(name).updateMany(
          { userId: req.userId, id: { $in: put.map((row) => row.id) }, $or: [{ createdBy: { $exists: false } }, { createdBy: null }] },
          { $set: { createdBy: req.userName } },
        );
      }
      if (del.length) await col(name).updateMany({ userId: req.userId, id: { $in: del } }, { $set: { updatedBy: req.userName } });
      if (del.length && FILE_OWNERS.has(name)) await deleteFiles(req.userId, del);
    }),
  );
  for (const { name, put, del } of batches) announceChange(req, name, put, del);
  res.json({ ok: true, serverTime: now });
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
  const rows = await req.collection.find(live(req.userId), ROW_FIELDS).toArray();
  if (String(req.query.withMeta || '') === '1') {
    return sendJson(req, res, { rows, _meta: { serverTime: Date.now(), collection: req.collectionName } });
  }
  sendJson(req, res, rows);
}));

/** Batch changes for one collection: { put: [row…], delete: [id…] } (older apps; new ones use POST /changes). */
collection.post('/bulk', wrap(async (req, res) => {
  const put = req.body?.put ?? [];
  const del = req.body?.delete ?? [];
  if (!Array.isArray(put) || !put.every(isRow)) return res.status(400).json({ error: '"put" must be a list of rows with an "id".' });
  if (!Array.isArray(del) || !del.every(validId)) return res.status(400).json({ error: '"delete" must be a list of ids.' });
  const now = Date.now();
  const ops = [...put.map((row) => putOp(req.userId, row, now, req.userName)), ...del.map((id) => deleteOp(req.userId, id, now))];
  if (ops.length) await req.collection.bulkWrite(ops, { ordered: false });
  if (put.length) {
    await req.collection.updateMany({ userId: req.userId, id: { $in: put.map((row) => row.id) } }, { $set: { updatedBy: req.userName } });
    await req.collection.updateMany(
      { userId: req.userId, id: { $in: put.map((row) => row.id) }, $or: [{ createdBy: { $exists: false } }, { createdBy: null }] },
      { $set: { createdBy: req.userName } },
    );
  }
  if (del.length) await req.collection.updateMany({ userId: req.userId, id: { $in: del } }, { $set: { updatedBy: req.userName } });
  await afterDelete(req, del);
  if (ops.length) announceChange(req, req.collectionName, put, del);
  res.json({ ok: true, put: put.length, deleted: del.length, serverTime: now });
}));

collection.get('/:id', wrap(async (req, res) => {
  const doc = await req.collection.findOne({ ...live(req.userId), id: req.params.id }, ROW_FIELDS);
  if (!doc) return res.status(404).json({ error: 'Not found.' });
  res.json(doc);
}));

collection.post('/', wrap(async (req, res) => {
  if (!isRow(req.body)) return res.status(400).json({ error: 'Send a row with an "id".' });
  if (await req.collection.findOne({ ...live(req.userId), id: req.body.id }, { projection: { _id: 1 } })) {
    return res.status(409).json({ error: 'A row with this id already exists.' });
  }
  await req.collection.bulkWrite([putOp(req.userId, req.body, Date.now(), req.userName)]);
  await req.collection.updateOne({ userId: req.userId, id: req.body.id }, { $set: { updatedBy: req.userName, createdBy: req.userName } });
  announceChange(req, req.collectionName, [req.body]);
  res.status(201).json(toRow(req.body));
}));

collection.put('/:id', wrap(async (req, res) => {
  if (!req.body || typeof req.body !== 'object' || Array.isArray(req.body)) return res.status(400).json({ error: 'Send the row as a JSON object.' });
  const row = { ...req.body, id: req.params.id };
  if (!isRow(row)) return res.status(400).json({ error: 'That id is not valid.' });
  await req.collection.bulkWrite([putOp(req.userId, row, Date.now(), req.userName)]);
  await req.collection.updateMany(
    { userId: req.userId, id: row.id, $or: [{ createdBy: { $exists: false } }, { createdBy: null }] },
    { $set: { createdBy: req.userName } },
  );
  announceChange(req, req.collectionName, [row]);
  res.json(toRow(row));
}));

collection.patch('/:id', wrap(async (req, res) => {
  if (!req.body || typeof req.body !== 'object' || Array.isArray(req.body)) return res.status(400).json({ error: 'Send the changes as a JSON object.' });
  const { _id, userId, id, _mt, _deleted, ...changes } = req.body;
  if (!Object.keys(changes).length) return res.status(400).json({ error: 'Nothing to change.' });
  const doc = await req.collection.findOneAndUpdate(
    { ...live(req.userId), id: req.params.id },
    { $set: { ...changes, updatedBy: req.userName, _mt: Date.now() } },
    { returnDocument: 'after' },
  );
  if (!doc) return res.status(404).json({ error: 'Not found.' });
  await req.collection.updateMany(
    { userId: req.userId, id: req.params.id, $or: [{ createdBy: { $exists: false } }, { createdBy: null }] },
    { $set: { createdBy: req.userName } },
  );
  announceChange(req, req.collectionName, [doc]);
  res.json(toRow(doc));
}));

collection.delete('/:id', wrap(async (req, res) => {
  const now = Date.now();
  const { matchedCount } = await req.collection.replaceOne(
    { ...live(req.userId), id: req.params.id },
    { userId: req.userId, id: req.params.id, _deleted: true, _mt: now, updatedBy: req.userName },
  );
  if (!matchedCount) return res.status(404).json({ error: 'Not found.' });
  await afterDelete(req, [req.params.id]);
  announceChange(req, req.collectionName, [], [req.params.id]);
  res.status(204).end();
}));

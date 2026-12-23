// Uploaded photos, audio and video are stored on Cloudinary (uploads arrive through multer).
// MongoDB's `files` collection keeps one document per file — its Cloudinary id and URL — owned by an account.
// A file's id is the id of the media / audio row it belongs to; deleting that row deletes the file.
import cloudinaryModule from 'cloudinary';
import { Router } from 'express';
import multer from 'multer';
import { getDb } from './store.js';
import { userFromRequest } from './auth.js';

const cloudinary = cloudinaryModule.v2;
// Cloudinary's free plan takes images up to 10 MB and video / audio up to 100 MB.
export const MAX_FILE_MB = 100;
const FOLDER = 'forks-and-flames';
const MAX_ID_LENGTH = 100;
const wrap = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);
const files = () => getDb().collection('files');
const validId = (id) => typeof id === 'string' && id.length > 0 && id.length <= MAX_ID_LENGTH;
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: MAX_FILE_MB * 1024 * 1024, files: 1 } });

let configured = false;

/** Reads the Cloudinary keys (CLOUDINARY_CLOUD_NAME / _API_KEY / _API_SECRET, or CLOUDINARY_URL) and prepares the collection. */
export async function initFiles() {
  await files().createIndex({ userId: 1, id: 1 }, { unique: true });
  try {
    const { CLOUDINARY_CLOUD_NAME: cloud_name, CLOUDINARY_API_KEY: api_key, CLOUDINARY_API_SECRET: api_secret } = process.env;
    const config = cloud_name
      ? cloudinary.config({ cloud_name, api_key, api_secret, secure: true })
      : cloudinary.config({ secure: true });
    configured = Boolean(config.cloud_name && config.api_key && config.api_secret);
  } catch (err) {
    console.warn(`⚠️  The Cloudinary settings are invalid: ${err?.message || err}`);
  }
  return configured
    ? `Cloudinary (${cloudinary.config().cloud_name})`
    : 'not set up — add CLOUDINARY_CLOUD_NAME, CLOUDINARY_API_KEY and CLOUDINARY_API_SECRET to upload files';
}

function toCloudinary(userId, id, buffer) {
  return new Promise((resolve, reject) => {
    const stream = cloudinary.uploader.upload_stream(
      { folder: `${FOLDER}/${userId}`, public_id: id, resource_type: 'auto', overwrite: true, invalidate: true },
      (err, result) => {
        if (!err) return resolve(result);
        const code = Number(err.http_code) || 502;
        reject(Object.assign(new Error(err.message || 'Cloudinary rejected the upload.'), { status: code < 500 ? 400 : 502 }));
      },
    );
    stream.end(buffer);
  });
}

async function removeFromCloudinary(doc) {
  try {
    await cloudinary.uploader.destroy(doc.publicId, { resource_type: doc.resourceType, invalidate: true });
  } catch (err) {
    console.warn(`⚠️  Could not delete ${doc.publicId} from Cloudinary: ${err?.message || err}`);
  }
}

/** Deletes the files of these (deleted) media / audio rows, on Cloudinary and in MongoDB. */
export async function deleteFiles(userId, ids) {
  if (!ids.length) return;
  const docs = await files().find({ userId, id: { $in: ids } }).toArray();
  for (const doc of docs) await removeFromCloudinary(doc);
  if (docs.length) await files().deleteMany({ userId, id: { $in: docs.map((d) => d.id) } });
}

/** Deletes files whose media / audio row no longer exists (after a whole-studio replace). */
export async function pruneFiles(userId) {
  const owners = await Promise.all(
    // Deleted rows leave tombstones (see data.js); their files go too.
    ['media', 'audio'].map((name) => getDb().collection(name).find({ userId, _deleted: { $ne: true } }, { projection: { _id: 0, id: 1 } }).toArray()),
  );
  const keep = owners.flat().map((row) => row.id);
  const orphans = await files().find({ userId, id: { $nin: keep } }, { projection: { _id: 0, id: 1 } }).toArray();
  await deleteFiles(userId, orphans.map((d) => d.id));
}

export const filesRouter = Router();

filesRouter.use((req, res, next) => {
  const claims = userFromRequest(req);
  if (!claims) return res.status(401).json({ error: 'Sign in to access your files.' });
  req.userId = claims.sub;
  next();
});

/** [{ id, url, mime, name, size, updatedAt }] for every file of this account. */
filesRouter.get('/', wrap(async (req, res) => {
  const list = await files()
    .find({ userId: req.userId }, { projection: { _id: 0, id: 1, url: 1, mime: 1, name: 1, size: 1, updatedAt: 1 } })
    .toArray();
  res.json(list);
}));

const requireCloudinary = (_req, res, next) =>
  configured ? next() : res.status(503).json({ error: "File uploads aren't set up on the server yet (the Cloudinary keys are missing)." });

/** multipart/form-data with the file in a `file` field. Replaces the row's previous file. */
filesRouter.put('/:id', requireCloudinary, upload.single('file'), wrap(async (req, res) => {
  const { id } = req.params;
  if (!validId(id)) return res.status(400).json({ error: 'That file id is not valid.' });
  if (!req.file?.buffer?.length) return res.status(400).json({ error: 'Attach the file in a "file" form field.' });
  const started = Date.now();
  console.log(`[files] upload start user=${req.userId} id=${id} size=${req.file.size} mime=${req.file.mimetype || 'unknown'}`);
  let result;
  try {
    result = await toCloudinary(req.userId, id, req.file.buffer);
  } catch (err) {
    console.warn(`[files] upload failed user=${req.userId} id=${id} after=${Date.now() - started}ms: ${err?.message || err}`);
    throw err;
  }
  console.log(`[files] upload ok user=${req.userId} id=${id} publicId=${result.public_id} bytes=${result.bytes ?? req.file.size} in=${Date.now() - started}ms`);
  const doc = {
    userId: req.userId,
    id,
    publicId: result.public_id,
    resourceType: result.resource_type,
    url: result.secure_url,
    mime: req.file.mimetype || 'application/octet-stream',
    name: req.file.originalname || id,
    size: result.bytes ?? req.file.size,
    updatedAt: new Date().toISOString(),
  };
  const previous = await files().findOneAndReplace({ userId: req.userId, id }, doc, { upsert: true, returnDocument: 'before' });
  if (previous && (previous.publicId !== doc.publicId || previous.resourceType !== doc.resourceType)) await removeFromCloudinary(previous);
  res.json({ id, url: doc.url, mime: doc.mime, size: doc.size });
}));

filesRouter.delete('/:id', wrap(async (req, res) => {
  await deleteFiles(req.userId, [req.params.id]);
  res.status(204).end();
}));
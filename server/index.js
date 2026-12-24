import 'dotenv/config';
import express from 'express';
import cors from 'cors';
import { authRouter, initAuth, userFromRequest } from './lib/auth.js';
import { dataRouter, initData } from './lib/data.js';
import { eventsRouter } from './lib/events.js';
import { filesRouter, initFiles, MAX_FILE_MB } from './lib/files.js';
import { initStore } from './lib/store.js';

const PORT = Number(process.env.PORT || 4000);
const HOST = process.env.HOST || '127.0.0.1';
const ORIGINS = (process.env.CORS_ORIGIN || 'http://localhost:5173')
  .split(',')
  .map((s) => s.trim())
  .filter(Boolean);

const app = express();
app.disable('x-powered-by');
// Hosts like Render sit behind one proxy; this makes req.ip the visitor's address (used for sign-in rate limits).
app.set('trust proxy', 1);
app.use(cors({ origin: (origin, cb) => cb(null, !origin || ORIGINS.includes('*') || ORIGINS.includes(origin)) }));
// Whole-studio syncs can carry a few thousand rows.
app.use(express.json({ limit: '10mb' }));

// Optional shared secret (API_KEY) for anything that isn't a signed-in studio account.
// Signed-in accounts always get through, and the sign-in routes themselves are always reachable.
app.use('/api', (req, res, next) => {
  const key = (process.env.API_KEY || '').trim();
  if (!key || req.path === '/health' || req.path === '/health/stream' || req.path.startsWith('/auth/')) return next();
  if (req.get('x-api-key') === key || userFromRequest(req)) return next();
  res.status(401).json({ error: 'Missing or invalid API key' });
});

app.use('/api/auth', authRouter);

app.get('/api/health', (_req, res) => {
  // `commit` (set by Render for each deploy) shows which version of the server is running.
  res.json({ ok: true, storage: 'mongodb', commit: process.env.RENDER_GIT_COMMIT?.slice(0, 7) ?? null, time: new Date().toISOString() });
});

// Check that live updates reach devices in real time: five ticks, one a second, sent the same way as
// /api/events (no data involved). If they arrive all together at the end, something in between buffers them.
app.get('/api/health/stream', (req, res) => {
  res.set({ 'Content-Type': 'text/event-stream; charset=utf-8', 'Cache-Control': 'no-cache, no-transform', 'X-Accel-Buffering': 'no' });
  res.flushHeaders();
  let tick = 0;
  const timer = setInterval(() => {
    tick += 1;
    res.write(`data: ${JSON.stringify({ tick, at: Date.now() })}\n\n`);
    if (tick >= 5) {
      clearInterval(timer);
      res.end();
    }
  }, 1000);
  req.on('close', () => clearInterval(timer));
});

// Uploaded photos, audio and video (multer → Cloudinary): /api/files/:id.
app.use('/api/files', filesRouter);

// Live updates: each device listens here and hears about changes made on the account's other devices.
app.use('/api/events', eventsRouter);

// Studio data: /api/data plus one set of endpoints per collection (/api/videos, /api/tasks, …).
app.use('/api', dataRouter);

app.use((err, _req, res, _next) => {
  const tooBig = err?.code === 'LIMIT_FILE_SIZE' || err?.status === 413;
  const status = tooBig ? 413 : err?.name === 'MulterError' ? 400 : Number(err?.status) || 500;
  if (status >= 500) console.error(err);
  const message = tooBig ? `That file is too big (${MAX_FILE_MB} MB max).` : err?.message || 'Server error';
  res.status(status).json({ error: message });
});

const storage = await initStore().catch((err) => {
  console.error(`\n❌ Could not connect to MongoDB: ${err?.message || err}`);
  if (process.env.MONGODB_URI) {
    console.error('   Check MONGODB_URI, that Atlas Network Access allows this server, and that the database user can read and write this database.');
  }
  process.exit(1);
});

const accounts = await initAuth().catch((err) => {
  console.error(`\n❌ Could not prepare studio accounts: ${err?.message || err}`);
  process.exit(1);
});

const collections = await initData().catch((err) => {
  console.error(`\n❌ Could not prepare the data collections: ${err?.message || err}`);
  process.exit(1);
});

const fileStore = await initFiles().catch((err) => {
  console.error(`\n❌ Could not prepare file storage: ${err?.message || err}`);
  process.exit(1);
});

app.listen(PORT, HOST, () => {
  console.log(`\n🍳 Forks and Flames server → http://${HOST}:${PORT}`);
  console.log(`   data → ${storage}, ${collections}`);
  console.log(`   files → ${fileStore}`);
  console.log(`   accounts → ${accounts}\n`);
});
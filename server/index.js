import 'dotenv/config';
import express from 'express';
import cors from 'cors';
import { authRouter, initAuth, userFromRequest } from './lib/auth.js';
import { channelStatus, sendAll } from './lib/channels.js';
import { dataRouter, initData } from './lib/data.js';
import { initStore, loadState, saveState } from './lib/store.js';
import { nextDigestAt, startScheduler } from './lib/scheduler.js';

const PORT = Number(process.env.PORT || 4000);
const HOST = process.env.HOST || '127.0.0.1';
const ORIGINS = (process.env.CORS_ORIGIN || 'http://localhost:5173')
  .split(',')
  .map((s) => s.trim())
  .filter(Boolean);
const CHANNELS = new Set(['email', 'sms', 'whatsapp']);

// Express 4 does not forward rejected promises — route them to the error handler.
const wrap = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

const app = express();
app.disable('x-powered-by');
// Hosts like Render sit behind one proxy; this makes req.ip the visitor's address (used for sign-in rate limits).
app.set('trust proxy', 1);
app.use(cors({ origin: (origin, cb) => cb(null, !origin || ORIGINS.includes('*') || ORIGINS.includes(origin)) }));
// Whole-studio syncs can carry a few thousand rows.
app.use(express.json({ limit: '10mb' }));

// Optional shared secret (set API_KEY in .env and the same value in the studio's Settings).
// A signed-in studio account works too, and the sign-in routes themselves are always reachable.
app.use('/api', (req, res, next) => {
  const key = (process.env.API_KEY || '').trim();
  if (!key || req.path === '/health' || req.path.startsWith('/auth/')) return next();
  if (req.get('x-api-key') === key || userFromRequest(req)) return next();
  res.status(401).json({ error: 'Missing or invalid API key' });
});

app.use('/api/auth', authRouter);

app.get('/api/health', wrap(async (_req, res) => {
  const state = await loadState();
  res.json({
    ok: true,
    channels: channelStatus(),
    storage: 'mongodb',
    scheduler: {
      dailyDigest: Boolean(state.automation?.dailyDigest),
      nextDigestAt: nextDigestAt(state),
      lastSyncAt: state.lastSyncAt ?? null,
    },
    time: new Date().toISOString(),
  });
}));

app.post('/api/notify', wrap(async (req, res) => {
  const { channels, to, subject, message } = req.body ?? {};
  const list = Array.isArray(channels) ? channels.filter((c) => CHANNELS.has(c)) : [];
  if (!list.length) return res.status(400).json({ error: 'Pick at least one channel: email, sms or whatsapp' });
  if (typeof message !== 'string' || !message.trim()) return res.status(400).json({ error: 'Message is empty' });
  if (message.length > 5000) return res.status(400).json({ error: 'Message is too long (max 5000 characters)' });
  const results = await sendAll(list, to ?? {}, String(subject || 'Update from your studio').slice(0, 200), message);
  console.log('[notify]', results.map((r) => `${r.channel}:${r.ok ? 'ok' : r.error}`).join(' '));
  res.json({ results });
}));

// The studio pushes a lightweight snapshot (titles + dates only) so digests can go out while the tab is closed.
app.post('/api/sync', wrap(async (req, res) => {
  const b = req.body ?? {};
  const state = await loadState();
  const next = {
    ...state,
    creatorName: String(b.creatorName || '').slice(0, 80),
    contacts: b.contacts ?? {},
    channels: b.channels ?? {},
    automation: b.automation ?? {},
    timezoneOffset: Number(b.timezoneOffset) || 0,
    snapshot: {
      tasks: Array.isArray(b.snapshot?.tasks) ? b.snapshot.tasks.slice(0, 2000) : [],
      contents: Array.isArray(b.snapshot?.contents) ? b.snapshot.contents.slice(0, 2000) : [],
      collabs: Array.isArray(b.snapshot?.collabs) ? b.snapshot.collabs.slice(0, 500) : [],
    },
    lastSyncAt: new Date().toISOString(),
  };
  await saveState(next);
  res.json({ ok: true, nextDigestAt: nextDigestAt(next) });
}));

// Studio data: /api/data plus one set of endpoints per collection (/api/tasks, /api/contents, …).
app.use('/api', dataRouter);

app.use((err, _req, res, _next) => {
  const status = Number(err?.status) || 500;
  if (status >= 500) console.error(err);
  res.status(status).json({ error: err?.message || 'Server error' });
});

const storage = await initStore().catch((err) => {
  console.error(`\n❌ Could not load the saved state: ${err?.message || err}`);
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

app.listen(PORT, HOST, () => {
  const ch = channelStatus();
  console.log(`\n🍳 Forks and Flames server → http://${HOST}:${PORT}`);
  console.log(`   email ${ch.email ? '✅' : '—'}   sms ${ch.sms ? '✅' : '—'}   whatsapp ${ch.whatsapp ? '✅' : '—'}`);
  console.log(`   data → ${storage}, ${collections}`);
  console.log(`   accounts → ${accounts}\n`);
  startScheduler();
});

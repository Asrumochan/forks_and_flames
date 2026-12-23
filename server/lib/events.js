// Live updates: every signed-in device keeps one Server-Sent Events stream open (GET /api/events).
// When an account's data changes, its other devices are told straight away, so all of them stay in sync.
import { Router } from 'express';
import { userFromRequest } from './auth.js';

// Proxies close streams that stay silent, so a comment goes out every 25 s.
const HEARTBEAT_MS = 25_000;
// Bigger changes (a restore, a bulk import) go out as "refresh": devices then fetch everything instead.
const MAX_EVENT_CHARS = 256 * 1024;

/** userId → the open streams of that account's devices. */
const streams = new Map();

/**
 * Sends `event` to the account's devices, except the one that made the change (`from` = its X-Client-Id header).
 * Events: { type: 'change', collection, put: [row…], delete: [id…] } or { type: 'refresh' }.
 */
export function publish(userId, event, from) {
  const devices = streams.get(userId);
  if (!devices?.size) return;
  let data = JSON.stringify({ ...event, from: from || null });
  if (data.length > MAX_EVENT_CHARS) data = JSON.stringify({ type: 'refresh', from: from || null });
  for (const device of devices) {
    if (from && device.clientId === from) continue;
    device.res.write(`data: ${data}\n\n`);
  }
}

export const eventsRouter = Router();

eventsRouter.get('/', (req, res) => {
  const claims = userFromRequest(req);
  if (!claims) return res.status(401).json({ error: 'Sign in to get live updates.' });

  res.set({
    'Content-Type': 'text/event-stream; charset=utf-8',
    'Cache-Control': 'no-cache, no-transform',
    'X-Accel-Buffering': 'no',
  });
  res.flushHeaders();

  const device = { res, clientId: req.get('x-client-id') || null };
  let devices = streams.get(claims.sub);
  if (!devices) streams.set(claims.sub, (devices = new Set()));
  devices.add(device);

  res.write(`data: ${JSON.stringify({ type: 'hello' })}\n\n`);
  const heartbeat = setInterval(() => res.write(': ping\n\n'), HEARTBEAT_MS);

  req.on('close', () => {
    clearInterval(heartbeat);
    devices.delete(device);
    if (!devices.size) streams.delete(claims.sub);
  });
});

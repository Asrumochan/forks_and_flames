// Studio accounts: sign-up, sign-in and session checks.
// Users live in the `users` collection in MongoDB.
// Passwords are hashed with scrypt; sessions are HMAC-signed tokens, so no extra packages are needed.
import { createHmac, randomBytes, randomUUID, scrypt as scryptCallback, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';
import { Router } from 'express';
import { getDb } from './store.js';

const scrypt = promisify(scryptCallback);
const SESSION_DAYS = 365;
const SCRYPT_PARAMS = { N: 16384, r: 8, p: 1 };
const KEY_LENGTH = 64;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const wrap = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

// ───────────────────────── Passwords ─────────────────────────
export async function hashPassword(password) {
  const salt = randomBytes(16);
  const hash = await scrypt(password.normalize('NFKC'), salt, KEY_LENGTH, SCRYPT_PARAMS);
  const { N, r, p } = SCRYPT_PARAMS;
  return `scrypt$${N}$${r}$${p}$${salt.toString('base64')}$${hash.toString('base64')}`;
}

export async function verifyPassword(password, stored) {
  try {
    const [algo, N, r, p, salt, hash] = String(stored).split('$');
    if (algo !== 'scrypt' || !salt || !hash) return false;
    const expected = Buffer.from(hash, 'base64');
    const actual = await scrypt(password.normalize('NFKC'), Buffer.from(salt, 'base64'), expected.length, {
      N: Number(N),
      r: Number(r),
      p: Number(p),
    });
    return actual.length === expected.length && timingSafeEqual(actual, expected);
  } catch {
    return false;
  }
}

// ───────────────────────── Session tokens ─────────────────────────
let secret = null;
function authSecret() {
  if (secret) return secret;
  secret = (process.env.AUTH_SECRET || '').trim();
  if (!secret) {
    secret = randomBytes(32).toString('hex');
    console.warn('⚠️  AUTH_SECRET is not set: everyone is signed out whenever the server restarts.');
  }
  return secret;
}

const sign = (payload) => createHmac('sha256', authSecret()).update(payload).digest();

export function signToken(user) {
  const now = Math.floor(Date.now() / 1000);
  const payload = Buffer.from(
    JSON.stringify({ sub: user._id, email: user.email, name: user.name, iat: now, exp: now + SESSION_DAYS * 86400 }),
  ).toString('base64url');
  return `${payload}.${sign(payload).toString('base64url')}`;
}

/** Returns the token's claims ({ sub, email, name, exp }) when the signature and expiry check out, else null. */
export function verifyToken(token) {
  if (typeof token !== 'string') return null;
  const [payload, signature] = token.split('.');
  if (!payload || !signature) return null;
  const given = Buffer.from(signature, 'base64url');
  const expected = sign(payload);
  if (given.length !== expected.length || !timingSafeEqual(given, expected)) return null;
  try {
    const claims = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
    if (!claims?.sub || typeof claims.exp !== 'number' || claims.exp * 1000 < Date.now()) return null;
    return claims;
  } catch {
    return null;
  }
}

/** Claims from a valid `Authorization: Bearer <token>` header, or null. */
export function userFromRequest(req) {
  const match = /^Bearer\s+(\S+)$/i.exec(req.get('authorization') || '');
  return match ? verifyToken(match[1]) : null;
}

// ───────────────────────── User storage ─────────────────────────
let users = null; // MongoDB collection

const countUsers = () => users.countDocuments({});
const findByEmail = (email) => users.findOne({ email });
const findById = (id) => users.findOne({ _id: id });

async function insertUser(user) {
  await users.insertOne(user);
}

async function updateUser(id, changes) {
  await users.updateOne({ _id: id }, { $set: changes });
}

const publicUser = (u) => ({ id: u._id, name: u.name, email: u.email, createdAt: u.createdAt });

// ───────────────────────── Sign-up policy ─────────────────────────
const allowList = () =>
  (process.env.ALLOWED_EMAILS || '')
    .split(',')
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean);

/** 'invite' = only ALLOWED_EMAILS may sign up · 'first-account' = nobody yet, first sign-up becomes the owner · 'closed'. */
async function signupMode() {
  if (allowList().length) return 'invite';
  return (await countUsers()) === 0 ? 'first-account' : 'closed';
}

// Sign-ups run one at a time so two people can't both claim the "first account" slot.
let signupQueue = Promise.resolve();
function serially(fn) {
  const run = signupQueue.then(fn, fn);
  signupQueue = run.catch(() => undefined);
  return run;
}

// ───────────────────────── Rate limiting (in memory) ─────────────────────────
function limiter(max, windowMs) {
  const hits = new Map();
  return {
    /** Minutes left until `key` may try again (0 = allowed). */
    wait(key) {
      const h = hits.get(key);
      if (!h || Date.now() > h.reset) return 0;
      return h.count >= max ? Math.max(1, Math.ceil((h.reset - Date.now()) / 60000)) : 0;
    },
    hit(key) {
      const now = Date.now();
      if (hits.size > 5000) for (const [k, h] of hits) if (now > h.reset) hits.delete(k);
      const h = hits.get(key);
      if (!h || now > h.reset) hits.set(key, { count: 1, reset: now + windowMs });
      else h.count += 1;
    },
    clear: (key) => hits.delete(key),
  };
}
const loginLimiter = limiter(8, 15 * 60 * 1000); // 8 wrong PINs per email + IP per 15 min
const signupLimiter = limiter(10, 60 * 60 * 1000); // 10 sign-up attempts per IP per hour
const tooMany = (res, minutes) =>
  res.status(429).json({ error: `Too many attempts. Try again in ${minutes} minute${minutes === 1 ? '' : 's'}.` });

const PIN_RE = /^\d{4}$/;

// Compared against when the email is unknown, so response times don't reveal which accounts exist.
let dummyHash = '';

// ───────────────────────── Setup ─────────────────────────
/** Prepares user storage; returns a one-line description for the startup log. */
export async function initAuth() {
  authSecret();
  dummyHash = await hashPassword(randomBytes(16).toString('hex'));
  users = getDb().collection('users');
  await users.createIndex({ email: 1 }, { unique: true });
  const mode = await signupMode();
  const count = await countUsers();
  if (mode === 'invite') return `${count} account(s), sign-up limited to ${allowList().length} invited email(s)`;
  if (mode === 'first-account') return 'no accounts yet, the first sign-up becomes the owner';
  return `${count} account(s), sign-up closed (add emails to ALLOWED_EMAILS to invite more)`;
}

// ───────────────────────── Routes (/api/auth) ─────────────────────────
export const authRouter = Router();

authRouter.get('/config', wrap(async (_req, res) => {
  res.json({ signup: await signupMode(), sessionDays: SESSION_DAYS });
}));

authRouter.post('/signup', wrap(async (req, res) => {
  const name = String(req.body?.name ?? '').trim().slice(0, 80);
  const email = String(req.body?.email ?? '').trim().toLowerCase().slice(0, 254);
  const password = typeof req.body?.password === 'string' ? req.body.password : '';

  const ipKey = req.ip || 'unknown';
  const wait = signupLimiter.wait(ipKey);
  if (wait) return tooMany(res, wait);
  signupLimiter.hit(ipKey);

  if (!EMAIL_RE.test(email)) return res.status(400).json({ error: 'Enter a valid email address.' });
  if (!PIN_RE.test(password)) return res.status(400).json({ error: 'Your PIN must be exactly 4 digits.' });

  const result = await serially(async () => {
    const list = allowList();
    if (list.length && !list.includes(email)) {
      return { status: 403, error: "This email isn't on the invite list for this studio." };
    }
    if (!list.length && (await countUsers()) > 0) {
      return { status: 403, error: 'Sign-ups are closed: this studio already has an owner.' };
    }
    if (await findByEmail(email)) {
      return { status: 409, error: 'An account with this email already exists. Try signing in.' };
    }
    const now = new Date().toISOString();
    const user = {
      _id: randomUUID(),
      name: name || email.split('@')[0],
      email,
      passwordHash: await hashPassword(password),
      createdAt: now,
      lastLoginAt: now,
    };
    await insertUser(user);
    return { user };
  });

  if (result.error) return res.status(result.status).json({ error: result.error });
  console.log(`[auth] new account: ${result.user.email}`);
  res.status(201).json({ token: signToken(result.user), user: publicUser(result.user) });
}));

authRouter.post('/login', wrap(async (req, res) => {
  const email = String(req.body?.email ?? '').trim().toLowerCase().slice(0, 254);
  const password = typeof req.body?.password === 'string' ? req.body.password : '';
  if (!email || !password) return res.status(400).json({ error: 'Enter your email and PIN.' });

  const key = `${req.ip || 'unknown'}|${email}`;
  const wait = loginLimiter.wait(key);
  if (wait) return tooMany(res, wait);

  const user = await findByEmail(email);
  const ok = user ? await verifyPassword(password, user.passwordHash) : (await verifyPassword(password, dummyHash), false);
  if (!ok) {
    loginLimiter.hit(key);
    return res.status(401).json({ error: "That email and PIN don't match." });
  }
  loginLimiter.clear(key);
  await updateUser(user._id, { lastLoginAt: new Date().toISOString() });
  res.json({ token: signToken(user), user: publicUser(user) });
}));

/** Changes the sign-in PIN of the signed-in account (needs the current password or PIN). */
authRouter.post('/password', wrap(async (req, res) => {
  const claims = userFromRequest(req);
  if (!claims) return res.status(401).json({ error: 'Not signed in.' });
  const current = typeof req.body?.currentPassword === 'string' ? req.body.currentPassword : '';
  const next = typeof req.body?.newPassword === 'string' ? req.body.newPassword : '';
  if (!PIN_RE.test(next)) return res.status(400).json({ error: 'Your new PIN must be exactly 4 digits.' });

  const user = await findById(claims.sub);
  if (!user) return res.status(401).json({ error: 'This account no longer exists.' });
  if (!(await verifyPassword(current, user.passwordHash))) return res.status(403).json({ error: 'Your current password or PIN is wrong.' });
  await updateUser(user._id, { passwordHash: await hashPassword(next) });
  res.json({ ok: true });
}));

authRouter.get('/me', wrap(async (req, res) => {
  const claims = userFromRequest(req);
  if (!claims) return res.status(401).json({ error: 'Not signed in.' });
  const user = await findById(claims.sub);
  if (!user) return res.status(401).json({ error: 'This account no longer exists.' });
  // A fresh token on every check keeps active users signed in indefinitely.
  res.json({ token: signToken(user), user: publicUser(user) });
}));

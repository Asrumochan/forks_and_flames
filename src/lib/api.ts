import { authHeaders, useAuth } from './auth';
import { API_BASE, REQUEST_TIMEOUT_MS, UPLOAD_TIMEOUT_MS } from './config';

/** Identifies this open copy of the app, so the server doesn't send its own changes back to it as live updates. */
export const CLIENT_ID =
  typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
    ? crypto.randomUUID()
    : `c-${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`;

export class ApiError extends Error {
  status?: number;
  /** Cancelled because the app came back on screen and a fresh attempt follows: not a real failure. */
  cancelled?: boolean;
  constructor(message: string, status?: number) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
  }
}

// JSON requests in flight, so the ones a phone left hanging while the app was in the background can be cancelled.
const inFlight = new Set<{ ctrl: AbortController; startedAt: number }>();
const STALE = 'stale';

/**
 * Cancels JSON requests waiting longer than `olderThanMs` (uploads are left alone). Phones often drop the
 * connections of an app in the background without telling it; call this when the app comes back on screen.
 */
export function abortStaleRequests(olderThanMs = 8_000) {
  const now = Date.now();
  for (const entry of inFlight) if (now - entry.startedAt > olderThanMs) entry.ctrl.abort(STALE);
}

async function request(
  method: string,
  path: string,
  body?: BodyInit,
  headers: Record<string, string> = {},
  timeoutMs = REQUEST_TIMEOUT_MS,
  keepalive = false,
  cancellable = true,
): Promise<Response> {
  const ctrl = new AbortController();
  const timer = window.setTimeout(() => ctrl.abort(), timeoutMs);
  const entry = { ctrl, startedAt: Date.now() };
  if (cancellable) inFlight.add(entry);
  let res: Response;
  try {
    res = await fetch(`${API_BASE}/api${path}`, {
      method,
      body,
      keepalive,
      signal: ctrl.signal,
      headers: { ...authHeaders(), 'X-Client-Id': CLIENT_ID, ...headers },
    });
  } catch (err) {
    if (ctrl.signal.reason === STALE) throw Object.assign(new ApiError('Cancelled, trying again.'), { cancelled: true });
    throw new ApiError(
      (err as Error).name === 'AbortError' ? 'The server took too long to answer.' : "Can't reach the server. Check your connection.",
    );
  } finally {
    window.clearTimeout(timer);
    inFlight.delete(entry);
  }
  if (!res.ok) {
    if (res.status === 401) useAuth.getState().signOut();
    const data = (await res.json().catch(() => ({}))) as { error?: string };
    throw new ApiError(data.error || `Server responded ${res.status}`, res.status);
  }
  return res;
}

/**
 * JSON request to the studio API (e.g. api('GET', '/data')). `keepalive` lets a small request (under ~60 KB)
 * finish even if the phone freezes or closes the app right after it's sent.
 */
export async function api<T>(method: string, path: string, body?: unknown, options: { keepalive?: boolean } = {}): Promise<T> {
  const json = body !== undefined;
  const text = json ? JSON.stringify(body) : undefined;
  const keepalive = Boolean(options.keepalive && (text?.length ?? 0) < 60_000);
  const res = await request(method, path, text, json ? { 'Content-Type': 'application/json' } : {}, REQUEST_TIMEOUT_MS, keepalive);
  return (res.status === 204 ? undefined : await res.json()) as T;
}

// ───────────────────────── Uploaded files (multer → Cloudinary) ─────────────────────────
export interface RemoteFile {
  id: string;
  url: string;
  mime: string;
  name: string;
  size: number;
  updatedAt: string;
}

export const listFiles = () => api<RemoteFile[]>('GET', '/files');

/** Uploads the file of a media / audio row (same id); returns its Cloudinary URL. */
export async function uploadFile(id: string, file: Blob, name?: string): Promise<{ url: string; size: number; mime: string }> {
  const form = new FormData();
  form.append('file', file, name ?? (file instanceof File ? file.name : id));
  const res = await request('PUT', `/files/${encodeURIComponent(id)}`, form, {}, UPLOAD_TIMEOUT_MS, false, false);
  return (await res.json()) as { url: string; size: number; mime: string };
}

export const deleteFile = (id: string) => api<void>('DELETE', `/files/${encodeURIComponent(id)}`);
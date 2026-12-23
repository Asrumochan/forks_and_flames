import { authHeaders, useAuth } from './auth';
import { API_BASE, REQUEST_TIMEOUT_MS, UPLOAD_TIMEOUT_MS } from './config';

export class ApiError extends Error {
  status?: number;
  constructor(message: string, status?: number) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
  }
}

async function request(
  method: string,
  path: string,
  body?: BodyInit,
  headers: Record<string, string> = {},
  timeoutMs = REQUEST_TIMEOUT_MS,
): Promise<Response> {
  const ctrl = new AbortController();
  const timer = window.setTimeout(() => ctrl.abort(), timeoutMs);
  let res: Response;
  try {
    res = await fetch(`${API_BASE}/api${path}`, { method, body, signal: ctrl.signal, headers: { ...authHeaders(), ...headers } });
  } catch (err) {
    throw new ApiError(
      (err as Error).name === 'AbortError' ? 'The server took too long to answer.' : "Can't reach the server. Check your connection.",
    );
  } finally {
    window.clearTimeout(timer);
  }
  if (!res.ok) {
    if (res.status === 401) useAuth.getState().signOut();
    const data = (await res.json().catch(() => ({}))) as { error?: string };
    throw new ApiError(data.error || `Server responded ${res.status}`, res.status);
  }
  return res;
}

/** JSON request to the studio API (e.g. api('GET', '/data')). */
export async function api<T>(method: string, path: string, body?: unknown): Promise<T> {
  const json = body !== undefined;
  const res = await request(method, path, json ? JSON.stringify(body) : undefined, json ? { 'Content-Type': 'application/json' } : {});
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
  const res = await request('PUT', `/files/${encodeURIComponent(id)}`, form, {}, UPLOAD_TIMEOUT_MS);
  return (await res.json()) as { url: string; size: number; mime: string };
}

export const deleteFile = (id: string) => api<void>('DELETE', `/files/${encodeURIComponent(id)}`);
import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { API_BASE, REQUEST_TIMEOUT_MS } from './config';

export interface AuthUser {
  id: string;
  name: string;
  email: string;
  createdAt: string;
}

interface AuthState {
  token: string | null;
  user: AuthUser | null;
  signIn: (token: string, user: AuthUser) => void;
  signOut: () => void;
}

export const useAuth = create<AuthState>()(
  persist(
    (set) => ({
      token: null,
      user: null,
      signIn: (token, user) => set({ token, user }),
      signOut: () => set({ token: null, user: null }),
    }),
    { name: 'ww-auth' },
  ),
);

/** Headers that identify the signed-in user to the studio server. */
export function authHeaders(): Record<string, string> {
  const token = useAuth.getState().token;
  return token ? { Authorization: `Bearer ${token}` } : {};
}

async function authRequest<T>(path: string, init: RequestInit = {}): Promise<T> {
  const ctrl = new AbortController();
  const timer = window.setTimeout(() => ctrl.abort(), REQUEST_TIMEOUT_MS);
  try {
    const res = await fetch(`${API_BASE}/api/auth${path}`, {
      ...init,
      signal: ctrl.signal,
      headers: { 'Content-Type': 'application/json', ...authHeaders() },
    });
    const body = (await res.json().catch(() => ({}))) as T & { error?: string };
    if (!res.ok) throw Object.assign(new Error(body?.error || `Server responded ${res.status}`), { status: res.status });
    return body;
  } catch (err) {
    if ((err as Error).name === 'AbortError') throw new Error('The server took too long to answer. Please try again.');
    if (err instanceof TypeError) throw new Error("Can't reach the studio server. Check your connection and try again.");
    throw err;
  } finally {
    window.clearTimeout(timer);
  }
}

export const login = (email: string, password: string) =>
  authRequest<{ token: string; user: AuthUser }>('/login', { method: 'POST', body: JSON.stringify({ email, password }) });

export const fetchMe = () => authRequest<{ token?: string; user: AuthUser }>('/me');

export const changePin = (currentPassword: string, newPassword: string) =>
  authRequest<{ ok: boolean }>('/password', { method: 'POST', body: JSON.stringify({ currentPassword, newPassword }) });

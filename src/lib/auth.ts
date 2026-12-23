import { create } from 'zustand';
import { persist } from 'zustand/middleware';

export interface AuthUser {
  id: string;
  name: string;
  email: string;
  createdAt: string;
}

/** 'invite' = only invited emails · 'first-account' = no owner yet · 'closed' = sign-in only. */
export type SignupMode = 'invite' | 'first-account' | 'closed';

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

// Render's free plan sleeps when idle, so the first request can take close to a minute.
const AUTH_TIMEOUT_MS = 70_000;

async function authRequest<T>(base: string, path: string, init: RequestInit = {}): Promise<T> {
  const ctrl = new AbortController();
  const timer = window.setTimeout(() => ctrl.abort(), AUTH_TIMEOUT_MS);
  try {
    const res = await fetch(`${base}/api/auth${path}`, {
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

export const fetchAuthConfig = (base: string) => authRequest<{ signup: SignupMode }>(base, '/config');

export const login = (base: string, email: string, password: string) =>
  authRequest<{ token: string; user: AuthUser }>(base, '/login', { method: 'POST', body: JSON.stringify({ email, password }) });

export const signup = (base: string, name: string, email: string, password: string) =>
  authRequest<{ token: string; user: AuthUser }>(base, '/signup', { method: 'POST', body: JSON.stringify({ name, email, password }) });

export const fetchMe = (base: string) => authRequest<{ token?: string; user: AuthUser }>(base, '/me');

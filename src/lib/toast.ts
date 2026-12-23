import type { ReactNode } from 'react';
import { create } from 'zustand';

/**
 * The app's messages: one square card in the middle of the screen with an animated tick, cross, info mark or
 * spinner (rendered by components/ui/Hud.tsx). Same call style as before: toast.success('Saved'), toast.error(…),
 * toast('Info'), toast.loading(…) → id, toast.dismiss(id).
 *
 * Success messages about saved data only appear once the server has confirmed the save: while changes are still
 * on their way, toast.success waits for them (and says "Not saved yet" instead if saving fails).
 */
export type HudKind = 'success' | 'error' | 'info' | 'loading';

export interface ToastOptions {
  /** Showing a message with the id of the one on screen updates it in place (e.g. loading → success). */
  id?: string | number;
  description?: ReactNode;
  action?: { label: string; onClick: () => void };
  /** How long it stays, in ms. */
  duration?: number;
}

export interface HudItem {
  key: number;
  id: string;
  kind: HudKind;
  title: string;
  description?: ReactNode;
  action?: { label: string; onClick: () => void };
}

export const useHud = create<{ item: HudItem | null }>(() => ({ item: null }));

let seq = 0;
let hideTimer: number | undefined;

function durationFor(kind: HudKind, options: ToastOptions): number {
  if (options.duration) return options.duration;
  if (kind === 'loading') return 120_000;
  if (options.action) return 5_000;
  return kind === 'error' ? 3_500 : kind === 'success' ? 1_700 : 2_600;
}

function show(kind: HudKind, title: string, options: ToastOptions = {}): string {
  const id = String(options.id ?? `toast-${++seq}`);
  const current = useHud.getState().item;
  // Updating the message on screen keeps the card (only its icon and text change); a new one pops in fresh.
  const key = current && current.id === id ? current.key : ++seq;
  window.clearTimeout(hideTimer);
  useHud.setState({ item: { key, id, kind, title, description: options.description, action: options.action } });
  hideTimer = window.setTimeout(() => dismiss(id), durationFor(kind, options));
  return id;
}

function dismiss(id?: string | number) {
  const current = useHud.getState().item;
  if (!current || (id !== undefined && current.id !== String(id))) return;
  window.clearTimeout(hideTimer);
  useHud.setState({ item: null });
}

// db.ts registers how to wait for changes that are still on their way to the server.
let waitForSaves: () => Promise<boolean> | null = () => null;

/** Lets the data layer tell toasts how to wait for pending saves (returns null when nothing is pending). */
export function setSaveWaiter(fn: () => Promise<boolean> | null) {
  waitForSaves = fn;
}

function success(title: string, options: ToastOptions = {}): string {
  const pending = waitForSaves();
  if (!pending) return show('success', title, options);
  const current = useHud.getState().item;
  const id = String(options.id ?? (current?.kind === 'loading' ? current.id : `toast-${++seq}`));
  if (!current || current.id !== id || current.kind !== 'loading') {
    show('loading', 'Saving…', { id });
  }
  void pending.then((saved) => {
    if (saved) show('success', title, { ...options, id });
    else show('error', 'Not saved yet', { id, description: "It'll be saved automatically once the server is reachable." });
  }).catch((err) => {
    show('error', 'Not saved yet', { id, description: (err as Error)?.message || "It'll be saved automatically once the server is reachable." });
  });
  return id;
}

type ToastFn = ((title: string, options?: ToastOptions) => string) & {
  success: (title: string, options?: ToastOptions) => string;
  error: (title: string, options?: ToastOptions) => string;
  message: (title: string, options?: ToastOptions) => string;
  loading: (title: string, options?: ToastOptions) => string;
  dismiss: (id?: string | number) => void;
};

export const toast: ToastFn = Object.assign((title: string, options?: ToastOptions) => show('info', title, options), {
  success,
  error: (title: string, options?: ToastOptions) => show('error', title, options),
  message: (title: string, options?: ToastOptions) => show('info', title, options),
  loading: (title: string, options?: ToastOptions) => show('loading', title, options),
  dismiss,
});

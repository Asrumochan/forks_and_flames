import { useEffect, useRef } from 'react';

/**
 * On phones, the system Back button should close an open sheet or dialog instead of leaving the screen.
 * Each open overlay owns a history entry (same URL); Back pops it and closes the innermost open overlay.
 * Closing an overlay any other way (✕, Esc, tapping outside) takes its entry back out shortly after —
 * unless another overlay opens in that moment (one dialog leading to another), which then takes it over.
 */
const KEY = '__overlay';
type Entry = { token: string; open: boolean; close: () => void };

/** Our history entries, oldest first. The last one is the current history entry while nothing navigated. */
const stack: Entry[] = [];
let seq = 0;
let listening = false;
// Our own history.go() calls arrive as popstate events too; those must not close anything.
let ownPops = 0;
let ownPopsUntil = 0;
let releaseTimer: number | undefined;

const currentToken = () => (window.history.state as Record<string, unknown> | null)?.[KEY];

function onPopState() {
  if (ownPops > 0 && Date.now() < ownPopsUntil) {
    ownPops -= 1;
    return;
  }
  ownPops = 0;
  const top = stack.pop();
  if (top?.open) {
    top.open = false;
    top.close();
  }
}

/** Removes the history entries of overlays that were closed without Back (in one step). */
function release() {
  releaseTimer = undefined;
  let closed = 0;
  while (closed < stack.length && !stack[stack.length - 1 - closed].open) closed += 1;
  if (!closed) return;
  const isCurrent = currentToken() === stack[stack.length - 1].token;
  stack.splice(stack.length - closed, closed);
  if (!isCurrent) return; // the app navigated meanwhile: leave the history alone
  ownPops += 1;
  ownPopsUntil = Date.now() + 1000;
  window.history.go(-closed);
}

/** While `open`, the device or browser Back button calls `close` instead of navigating away. */
export function useBackToClose(open: boolean, close: () => void) {
  const closeRef = useRef(close);
  closeRef.current = close;

  useEffect(() => {
    if (!open || typeof window === 'undefined') return;
    if (!listening) {
      window.addEventListener('popstate', onPopState);
      listening = true;
    }
    const entry: Entry = { token: `overlay-${++seq}`, open: true, close: () => closeRef.current() };
    const state = { ...((window.history.state as Record<string, unknown> | null) ?? {}) };
    const top = stack[stack.length - 1];
    if (top && !top.open && state[KEY] === top.token) {
      // An overlay closed this very moment: take over its history entry instead of adding another.
      stack[stack.length - 1] = entry;
      window.history.replaceState({ ...state, [KEY]: entry.token }, '');
    } else {
      stack.push(entry);
      window.history.pushState({ ...state, [KEY]: entry.token }, '');
    }

    return () => {
      if (!entry.open) return; // closed by Back: its entry is already gone
      entry.open = false;
      window.clearTimeout(releaseTimer);
      releaseTimer = window.setTimeout(release, 60);
    };
  }, [open]);
}

import { useEffect, useRef } from 'react';

/**
 * On phones, the system Back button should close an open sheet or dialog instead of leaving the screen.
 * Each open overlay adds a history entry (same URL); Back pops it and closes the innermost open overlay.
 * Closing an overlay any other way (✕, Esc, tapping outside) takes that entry back out again.
 */
const KEY = '__overlay';
const openOverlays: { token: string; close: () => void }[] = [];
let seq = 0;
let listening = false;
// history.back() calls made by us arrive as popstate events too; those must not close anything.
let ownPops = 0;
let ownPopsUntil = 0;

function onPopState() {
  if (ownPops > 0 && Date.now() < ownPopsUntil) {
    ownPops -= 1;
    return;
  }
  ownPops = 0;
  openOverlays.pop()?.close();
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
    const entry = { token: `overlay-${++seq}`, close: () => closeRef.current() };
    openOverlays.push(entry);
    window.history.pushState({ ...(window.history.state ?? {}), [KEY]: entry.token }, '');

    return () => {
      const index = openOverlays.indexOf(entry);
      if (index >= 0) openOverlays.splice(index, 1);
      // Closed without Back, and our entry is still the current one: remove it so Back isn't "dead" later.
      if ((window.history.state as Record<string, unknown> | null)?.[KEY] === entry.token) {
        ownPops += 1;
        ownPopsUntil = Date.now() + 1000;
        window.history.back();
      }
    };
  }, [open]);
}

import { useEffect, useRef, useState } from 'react';
import { subscribe } from './db';

const same = (a: unknown, b: unknown) =>
  Object.is(a, b) || (Array.isArray(a) && Array.isArray(b) && a.length === b.length && a.every((x, i) => Object.is(x, b[i])));

/**
 * Runs `querier` against the studio data in memory and again after every change (like Dexie's
 * useLiveQuery). Returns `defaultResult` until the first result is ready.
 */
export function useLiveQuery<T>(querier: () => T | Promise<T>, deps?: readonly unknown[]): T | undefined;
export function useLiveQuery<T, D>(querier: () => T | Promise<T>, deps: readonly unknown[], defaultResult: D): T | D;
export function useLiveQuery<T, D>(querier: () => T | Promise<T>, deps: readonly unknown[] = [], defaultResult?: D): T | D | undefined {
  const [result, setResult] = useState<T | D | undefined>(defaultResult);
  const querierRef = useRef(querier);
  querierRef.current = querier;

  useEffect(() => {
    let alive = true;
    let latest = 0;
    const run = () => {
      const ticket = ++latest;
      Promise.resolve()
        .then(() => querierRef.current())
        .then(
          (value) => {
            if (alive && ticket === latest) setResult((prev) => (same(prev, value) ? prev : value));
          },
          (err) => console.error(err),
        );
    };
    run();
    const unsubscribe = subscribe(run);
    return () => {
      alive = false;
      unsubscribe();
    };
  }, deps);

  return result;
}
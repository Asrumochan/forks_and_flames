import { useCallback, useEffect, useRef, useState, type InputHTMLAttributes, type TextareaHTMLAttributes } from 'react';
import { cn } from '../../lib/utils';

/**
 * Local draft + debounced commit. Typing never waits on IndexedDB, external
 * changes flow back in while the field isn't focused, and pending edits are
 * flushed on blur and on unmount.
 */
function useDraft(value: string, onCommit: (v: string) => void, delay = 450, liveCommit = true) {
  const [draft, setDraft] = useState(value);
  const focused = useRef(false);
  const dirty = useRef(false);
  const draftRef = useRef(value);
  const commitRef = useRef(onCommit);
  const timer = useRef<number>();
  commitRef.current = onCommit;

  useEffect(() => {
    if (!focused.current && !dirty.current) {
      setDraft(value);
      draftRef.current = value;
    }
  }, [value]);

  const commit = useCallback(() => {
    window.clearTimeout(timer.current);
    if (dirty.current) {
      dirty.current = false;
      commitRef.current(draftRef.current);
    }
  }, []);

  // Save what's typed when the field goes away, and when the app is sent to the background
  // (a phone may close it from there without the field ever losing focus).
  useEffect(() => {
    const onHide = () => {
      if (document.visibilityState === 'hidden') commit();
    };
    document.addEventListener('visibilitychange', onHide);
    return () => {
      document.removeEventListener('visibilitychange', onHide);
      commit();
    };
  }, [commit]);

  return {
    value: draft,
    onChange: (v: string) => {
      setDraft(v);
      draftRef.current = v;
      dirty.current = true;
      if (liveCommit) {
        window.clearTimeout(timer.current);
        timer.current = window.setTimeout(commit, delay);
      }
    },
    onFocus: () => {
      focused.current = true;
    },
    onBlur: () => {
      focused.current = false;
      commit();
    },
  };
}

type InputProps = Omit<InputHTMLAttributes<HTMLInputElement>, 'value' | 'onChange' | 'defaultValue'> & {
  value: string;
  onCommit: (v: string) => void;
  /** Save while typing (debounced). Disable for fields like URLs to save only on blur. */
  liveCommit?: boolean;
  /** Skip the boxed field styling (e.g. inline-editable headings). */
  bare?: boolean;
};

export function DraftInput({ value, onCommit, className, bare, onFocus, onBlur, liveCommit = true, ...props }: InputProps) {
  const d = useDraft(value, onCommit, 450, liveCommit);
  return (
    <input
      {...props}
      className={cn(!bare && 'input-base', className)}
      value={d.value}
      onChange={(e) => d.onChange(e.target.value)}
      onFocus={(e) => {
        d.onFocus();
        onFocus?.(e);
      }}
      onBlur={(e) => {
        d.onBlur();
        onBlur?.(e);
      }}
    />
  );
}

type TextareaProps = Omit<TextareaHTMLAttributes<HTMLTextAreaElement>, 'value' | 'onChange' | 'defaultValue'> & {
  value: string;
  onCommit: (v: string) => void;
};

export function DraftTextarea({ value, onCommit, className, ...props }: TextareaProps) {
  const d = useDraft(value, onCommit);
  return (
    <textarea
      {...props}
      className={cn('input-base min-h-[96px] resize-y leading-relaxed', className)}
      value={d.value}
      onChange={(e) => d.onChange(e.target.value)}
      onFocus={d.onFocus}
      onBlur={d.onBlur}
    />
  );
}

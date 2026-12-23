import { useState, type FormEvent } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { Plus, X } from 'lucide-react';
import type { CheckItem } from '../../lib/types';
import { cn, uid } from '../../lib/utils';
import { AnimatedCheck, ProgressBar } from './motion';

/** Reusable animated checklist — shot lists, packing lists, gear. */
export default function Checklist({
  items,
  onChange,
  placeholder = 'Add an item…',
  emptyText = 'Nothing here yet.',
  showProgress = true,
}: {
  items: CheckItem[];
  onChange: (items: CheckItem[]) => void;
  placeholder?: string;
  emptyText?: string;
  showProgress?: boolean;
}) {
  const [text, setText] = useState('');
  const done = items.filter((i) => i.done).length;

  const add = (e: FormEvent) => {
    e.preventDefault();
    const t = text.trim();
    if (!t) return;
    onChange([...items, { id: uid(), text: t, done: false }]);
    setText('');
  };

  return (
    <div className="space-y-3">
      {showProgress && items.length > 0 && (
        <div className="flex items-center gap-3">
          <ProgressBar value={(done / items.length) * 100} className="h-1.5" label="Checklist progress" />
          <span className="tabular shrink-0 text-xs font-semibold text-stone-500">
            {done}/{items.length}
          </span>
        </div>
      )}
      <ul className="space-y-1.5">
        <AnimatePresence initial={false}>
          {items.map((item) => (
            <motion.li
              key={item.id}
              layout
              initial={{ opacity: 0, y: -6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, x: 20, height: 0 }}
              className="group flex items-center gap-3 rounded-xl px-2 py-1.5 transition-colors hover:bg-stone-900/[0.03] dark:hover:bg-white/[0.04]"
            >
              <AnimatedCheck
                size={20}
                checked={item.done}
                label={item.text}
                onToggle={() => onChange(items.map((i) => (i.id === item.id ? { ...i, done: !i.done } : i)))}
              />
              <span className={cn('flex-1 text-sm transition-all', item.done && 'text-stone-400 line-through decoration-brand/60 decoration-2')}>
                {item.text}
              </span>
              <button
                type="button"
                aria-label={`Remove ${item.text}`}
                onClick={() => onChange(items.filter((i) => i.id !== item.id))}
                className="rounded-lg p-1 text-stone-400 opacity-0 transition hover:bg-rose-500/10 hover:text-rose-600 group-hover:opacity-100 focus:opacity-100"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </motion.li>
          ))}
        </AnimatePresence>
      </ul>
      {items.length === 0 && <p className="muted px-2 text-sm">{emptyText}</p>}
      <form onSubmit={add} className="flex items-center gap-2">
        <input value={text} onChange={(e) => setText(e.target.value)} placeholder={placeholder} className="input-base py-2" />
        <button
          type="submit"
          aria-label="Add item"
          className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-brand-gradient text-white shadow-glow transition active:scale-95"
        >
          <Plus className="h-4 w-4" />
        </button>
      </form>
    </div>
  );
}

import { AnimatePresence, motion } from 'framer-motion';
import { toast, useHud, type HudKind } from '../../lib/toast';
import { cn } from '../../lib/utils';

const draw = (delay = 0.12) => ({
  initial: { pathLength: 0, opacity: 0 },
  animate: { pathLength: 1, opacity: 1 },
  transition: { pathLength: { delay, duration: 0.38, ease: 'easeOut' }, opacity: { delay, duration: 0.01 } },
});

const BADGE: Record<HudKind, string> = {
  success: 'bg-emerald-500 shadow-[0_10px_28px_-10px_rgb(16_185_129/0.9)]',
  error: 'bg-rose-500 shadow-[0_10px_28px_-10px_rgb(244_63_94/0.9)]',
  info: 'bg-brand-gradient shadow-glow',
  loading: 'bg-stone-900/[0.06] dark:bg-white/10',
};

function HudIcon({ kind }: { kind: HudKind }) {
  return (
    <motion.span
      key={kind}
      initial={{ scale: 0.4, opacity: 0 }}
      animate={kind === 'error' ? { scale: 1, opacity: 1, x: [0, -7, 7, -4, 4, 0] } : { scale: 1, opacity: 1 }}
      transition={{ type: 'spring', stiffness: 520, damping: 22, x: { delay: 0.45, duration: 0.4 } }}
      className={cn('grid h-14 w-14 place-items-center rounded-full text-white', BADGE[kind])}
      aria-hidden
    >
      {kind === 'loading' ? (
        <span className="h-7 w-7 animate-spin rounded-full border-[3px] border-brand/25 border-t-brand" />
      ) : (
        <svg viewBox="0 0 24 24" className="h-7 w-7" fill="none" stroke="currentColor" strokeWidth={3} strokeLinecap="round" strokeLinejoin="round">
          {kind === 'success' && <motion.path d="M5 12.5l4.5 4.5L19 7.5" {...draw()} />}
          {kind === 'error' && (
            <>
              <motion.path d="M7 7l10 10" {...draw(0.1)} />
              <motion.path d="M17 7L7 17" {...draw(0.28)} />
            </>
          )}
          {kind === 'info' && (
            <>
              <motion.path d="M12 11.5v6" {...draw(0.1)} />
              <motion.circle cx="12" cy="6.6" r="0.5" initial={{ scale: 0 }} animate={{ scale: 1 }} transition={{ delay: 0.3 }} />
            </>
          )}
        </svg>
      )}
    </motion.span>
  );
}

/** The app's message card: a square in the middle of the screen. Tap it to close (unless it has a button). */
export default function Hud() {
  const item = useHud((s) => s.item);
  return (
    <div className="pointer-events-none fixed inset-0 z-[100] grid place-items-center p-6">
      <AnimatePresence>
        {item && (
          <motion.div
            key={item.key}
            role={item.kind === 'error' ? 'alert' : 'status'}
            aria-live={item.kind === 'error' ? 'assertive' : 'polite'}
            initial={{ opacity: 0, scale: 0.82, y: 8 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.92, transition: { duration: 0.16 } }}
            transition={{ type: 'spring', stiffness: 420, damping: 30 }}
            onClick={() => {
              // Tap to hide (an upload keeps going; its tick still shows when it's done).
              if (!item.action) toast.dismiss(item.id);
            }}
            className="glass-strong pointer-events-auto flex min-h-[11rem] w-[11.5rem] flex-col items-center justify-center gap-2.5 rounded-[1.75rem] px-4 py-5 text-center"
          >
            <HudIcon kind={item.kind} />
            <p className="text-sm font-semibold leading-snug [overflow-wrap:anywhere]">{item.title}</p>
            {item.description && <p className="muted line-clamp-3 text-xs leading-snug [overflow-wrap:anywhere]">{item.description}</p>}
            {item.action && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  item.action?.onClick();
                  toast.dismiss(item.id);
                }}
                className="focus-ring mt-0.5 rounded-full bg-brand/10 px-4 py-1.5 text-xs font-bold text-brand ring-1 ring-brand/25 transition hover:bg-brand/15 active:scale-95"
              >
                {item.action.label}
              </button>
            )}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

import { useEffect, useRef, useState } from 'react';
import { useBackToClose } from '../../lib/backToClose';
import { useLiveQuery } from '../../lib/live';
import * as Dialog from '@radix-ui/react-dialog';
import { AnimatePresence, motion } from 'framer-motion';
import { FlipHorizontal2, Minus, Pause, Play, Plus, RotateCcw, X } from 'lucide-react';
import { db } from '../../lib/db';
import { cn, sanitizeHtml, speakTime } from '../../lib/utils';
import { useUI } from '../../store/ui';

export default function Teleprompter() {
  const id = useUI((s) => s.teleprompterId);
  const close = useUI((s) => s.closeTeleprompter);
  useBackToClose(!!id, close);
  const script = useLiveQuery(() => (id ? db.scripts.get(id) : undefined), [id]);

  const [playing, setPlaying] = useState(false);
  const [countdown, setCountdown] = useState<number | null>(null);
  const [speed, setSpeed] = useState(45); // px / second
  const [fontSize, setFontSize] = useState(46);
  const [mirror, setMirror] = useState(false);
  const scroller = useRef<HTMLDivElement>(null);
  const pos = useRef(0);

  // reset whenever a new script opens
  useEffect(() => {
    setPlaying(false);
    setCountdown(null);
    pos.current = 0;
    if (scroller.current) scroller.current.scrollTop = 0;
  }, [id]);

  // smooth auto-scroll — a float accumulator keeps sub-pixel speeds moving
  useEffect(() => {
    if (!playing) return;
    let raf = 0;
    let last: number | null = null;
    if (scroller.current) pos.current = scroller.current.scrollTop;
    const tick = (t: number) => {
      const el = scroller.current;
      if (el) {
        if (last !== null) {
          pos.current += (speed * (t - last)) / 1000;
          el.scrollTop = pos.current;
        }
        last = t;
        if (el.scrollTop + el.clientHeight >= el.scrollHeight - 2) {
          setPlaying(false);
          return;
        }
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [playing, speed]);

  // 3-2-1 countdown
  useEffect(() => {
    if (countdown === null) return;
    if (countdown === 0) {
      setCountdown(null);
      setPlaying(true);
      return;
    }
    const t = window.setTimeout(() => setCountdown((c) => (c === null ? null : c - 1)), 800);
    return () => window.clearTimeout(t);
  }, [countdown]);

  const toggle = () => {
    if (playing) setPlaying(false);
    else if (countdown === null) setCountdown(3);
  };

  const restart = () => {
    setPlaying(false);
    setCountdown(null);
    pos.current = 0;
    scroller.current?.scrollTo({ top: 0, behavior: 'smooth' });
  };

  // keyboard: space play/pause · ↑↓ speed · +/- size · M mirror
  useEffect(() => {
    if (!id) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.code === 'Space') {
        e.preventDefault();
        toggle();
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        setSpeed((s) => Math.min(220, s + 10));
      } else if (e.key === 'ArrowDown') {
        e.preventDefault();
        setSpeed((s) => Math.max(10, s - 10));
      } else if (e.key === '+' || e.key === '=') {
        setFontSize((f) => Math.min(96, f + 4));
      } else if (e.key === '-') {
        setFontSize((f) => Math.max(24, f - 4));
      } else if (e.key.toLowerCase() === 'm') {
        setMirror((m) => !m);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  return (
    <Dialog.Root open={!!id} onOpenChange={(o) => !o && close()}>
      <Dialog.Portal>
        <Dialog.Content
          aria-describedby={undefined}
          className="fixed inset-0 z-[80] flex flex-col bg-[#0c0a09] pb-[env(safe-area-inset-bottom)] pt-[env(safe-area-inset-top)] text-stone-100 duration-300 data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0"
        >
          <Dialog.Title className="sr-only">Teleprompter</Dialog.Title>
          {/* top bar */}
          <div className="flex items-center justify-between gap-3 px-5 py-4">
            <div className="min-w-0">
              <p className="truncate font-display text-lg font-semibold">{script?.title ?? 'Teleprompter'}</p>
              <p className="text-xs text-stone-400">
                {script?.words ?? 0} words · ~{speakTime(script?.words ?? 0)} at 150 wpm
                <span className="hidden sm:inline"> · Space to play, ↑↓ speed, M mirror</span>
              </p>
            </div>
            <Dialog.Close asChild>
              <button type="button" aria-label="Close teleprompter" className="grid h-10 w-10 place-items-center rounded-full bg-white/10 transition hover:bg-white/20">
                <X className="h-5 w-5" />
              </button>
            </Dialog.Close>
          </div>

          {/* text */}
          <div className="relative min-h-0 flex-1">
            <div className="pointer-events-none absolute inset-x-0 top-0 z-10 h-32 bg-gradient-to-b from-[#0c0a09] to-transparent" />
            <div className="pointer-events-none absolute inset-x-0 bottom-0 z-10 h-40 bg-gradient-to-t from-[#0c0a09] to-transparent" />
            {/* reading line */}
            <div className="pointer-events-none absolute inset-x-0 top-[38%] z-10 flex items-center gap-3 px-4">
              <span className="h-0 w-0 border-y-[10px] border-l-[14px] border-y-transparent border-l-brand" />
              <span className="h-px flex-1 bg-brand/30" />
            </div>
            {/* Manual scrolling (wheel or finger) moves the reading position so playback continues from there. */}
            <div
              ref={scroller}
              className="scrollbar-none h-full overflow-y-auto"
              onWheel={() => scroller.current && (pos.current = scroller.current.scrollTop)}
              onTouchMove={() => scroller.current && (pos.current = scroller.current.scrollTop)}
            >
              <div
                className="teleprompter-text mx-auto max-w-4xl px-5 pb-[70vh] pt-[36vh] font-semibold leading-[1.45] sm:px-8"
                style={{ fontSize, transform: mirror ? 'scaleX(-1)' : undefined }}
                dangerouslySetInnerHTML={{ __html: sanitizeHtml(script?.html ?? '') }}
              />
            </div>
            <AnimatePresence>
              {countdown !== null && countdown > 0 && (
                <motion.div
                  key={countdown}
                  initial={{ scale: 1.6, opacity: 0 }}
                  animate={{ scale: 1, opacity: 1 }}
                  exit={{ scale: 0.6, opacity: 0 }}
                  transition={{ duration: 0.35 }}
                  className="absolute inset-0 z-20 grid place-items-center bg-black/40 font-display text-[160px] font-bold text-white"
                >
                  {countdown}
                </motion.div>
              )}
            </AnimatePresence>
          </div>

          {/* controls */}
          <div className="flex flex-wrap items-center justify-center gap-3 px-5 pb-4 pt-3 sm:gap-6 sm:pb-6">
            <button
              type="button"
              onClick={restart}
              aria-label="Restart"
              className="grid h-11 w-11 place-items-center rounded-full bg-white/10 transition hover:bg-white/20"
            >
              <RotateCcw className="h-5 w-5" />
            </button>
            <motion.button
              type="button"
              whileTap={{ scale: 0.92 }}
              onClick={toggle}
              aria-label={playing ? 'Pause' : 'Play'}
              className="grid h-16 w-16 place-items-center rounded-full bg-brand-gradient text-white shadow-glow"
            >
              {playing ? <Pause className="h-7 w-7 fill-white" /> : <Play className="ml-1 h-7 w-7 fill-white" />}
            </motion.button>
            <label className="flex items-center gap-2 text-xs text-stone-300">
              Speed
              <input
                type="range"
                min={10}
                max={220}
                value={speed}
                onChange={(e) => setSpeed(Number(e.target.value))}
                className="w-28 accent-[rgb(var(--brand))]"
              />
            </label>
            <div className="flex items-center gap-1 text-xs text-stone-300">
              <button type="button" aria-label="Smaller text" onClick={() => setFontSize((f) => Math.max(24, f - 4))} className="grid h-9 w-9 place-items-center rounded-full bg-white/10 hover:bg-white/20">
                <Minus className="h-4 w-4" />
              </button>
              <span className="tabular w-10 text-center">{fontSize}px</span>
              <button type="button" aria-label="Larger text" onClick={() => setFontSize((f) => Math.min(96, f + 4))} className="grid h-9 w-9 place-items-center rounded-full bg-white/10 hover:bg-white/20">
                <Plus className="h-4 w-4" />
              </button>
            </div>
            <button
              type="button"
              onClick={() => setMirror((m) => !m)}
              aria-pressed={mirror}
              className={cn('inline-flex items-center gap-2 rounded-full px-4 py-2 text-xs font-semibold transition', mirror ? 'bg-brand text-white' : 'bg-white/10 hover:bg-white/20')}
            >
              <FlipHorizontal2 className="h-4 w-4" /> Mirror
            </button>
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

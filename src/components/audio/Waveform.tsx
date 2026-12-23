import { useEffect, useRef, useState } from 'react';
import WaveSurfer from 'wavesurfer.js';
import { motion } from 'framer-motion';
import { Pause, Play } from 'lucide-react';
import { cssVarHex } from '../../lib/utils';
import { useUI } from '../../store/ui';

const fmt = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;

/** Waveform player for uploaded files or direct audio URLs. */
export default function Waveform({ url, autoPlay }: { url: string; autoPlay?: boolean }) {
  const container = useRef<HTMLDivElement>(null);
  const ws = useRef<WaveSurfer | null>(null);
  const isDark = useUI((s) => s.isDark);
  const [ready, setReady] = useState(false);
  const [playing, setPlaying] = useState(false);
  const [time, setTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!container.current) return;
    setReady(false);
    setError(null);
    const w = WaveSurfer.create({
      container: container.current,
      url,
      height: 56,
      waveColor: isDark ? 'rgba(255,255,255,0.22)' : 'rgba(41,37,36,0.18)',
      progressColor: cssVarHex('--brand'),
      cursorColor: 'transparent',
      barWidth: 3,
      barGap: 2,
      barRadius: 3,
      normalize: true,
      dragToSeek: true,
    });
    ws.current = w;
    w.on('ready', (d: number) => {
      setDuration(d);
      setReady(true);
      if (autoPlay) void w.play();
    });
    w.on('timeupdate', (t: number) => setTime(t));
    w.on('play', () => setPlaying(true));
    w.on('pause', () => setPlaying(false));
    w.on('finish', () => setPlaying(false));
    w.on('error', (e: Error) => setError(e?.message || 'Could not load this audio'));
    return () => {
      w.destroy();
      ws.current = null;
    };
    // theme changes are applied below without reloading the audio
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [url]);

  useEffect(() => {
    ws.current?.setOptions({ waveColor: isDark ? 'rgba(255,255,255,0.22)' : 'rgba(41,37,36,0.18)', progressColor: cssVarHex('--brand') });
  }, [isDark]);

  if (error) {
    return <p className="rounded-xl bg-rose-500/10 px-3 py-2 text-xs font-medium text-rose-700 dark:text-rose-300">⚠️ {error}. Links from streaming sites can’t be previewed — upload the file instead.</p>;
  }

  return (
    <div className="flex items-center gap-3">
      <motion.button
        whileTap={{ scale: 0.9 }}
        type="button"
        disabled={!ready}
        onClick={() => void ws.current?.playPause()}
        aria-label={playing ? 'Pause' : 'Play'}
        className="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-brand-gradient text-white shadow-glow disabled:opacity-50"
      >
        {playing ? <Pause className="h-4 w-4 fill-white" /> : <Play className="ml-0.5 h-4 w-4 fill-white" />}
      </motion.button>
      <div className="min-w-0 flex-1">
        <div ref={container} className={ready ? '' : 'animate-pulse'} />
      </div>
      <span className="tabular w-20 shrink-0 text-right text-xs font-semibold text-stone-500">
        {fmt(time)} / {fmt(duration)}
      </span>
    </div>
  );
}

import type { ReactNode } from 'react';
import { ArrowDownRight, ArrowUpRight, Minus } from 'lucide-react';
import { CHART_INK } from '../../lib/constants';
import { cn } from '../../lib/utils';
import { useUI } from '../../store/ui';
import { AnimatedNumber } from '../ui/motion';

/** 14-ish point sparkline: de-emphasis line, current period marked in the accent. */
export function Sparkline({ values, width = 120, height = 36, label }: { values: number[]; width?: number; height?: number; label?: string }) {
  const isDark = useUI((s) => s.isDark);
  const ink = isDark ? CHART_INK.dark : CHART_INK.light;
  if (values.length < 2) return null;
  const max = Math.max(...values, 1);
  const min = Math.min(...values, 0);
  const pad = 5;
  const x = (i: number) => pad + (i * (width - pad * 2)) / (values.length - 1);
  const y = (v: number) => height - pad - ((v - min) / (max - min || 1)) * (height - pad * 2);
  const d = values.map((v, i) => `${i === 0 ? 'M' : 'L'}${x(i).toFixed(1)},${y(v).toFixed(1)}`).join(' ');
  const lx = x(values.length - 1);
  const ly = y(values[values.length - 1]);
  return (
    <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} role="img" aria-label={label ?? 'Trend'} className="overflow-visible">
      <path d={d} fill="none" stroke={ink.muted} strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
      <circle cx={lx} cy={ly} r={4} fill="rgb(var(--brand))" stroke={ink.surface} strokeWidth={2} />
    </svg>
  );
}

/**
 * Stat tile contract: label · value (auto-compact) · signed delta vs a named period
 * (direction × whether up is good, always with an arrow + words) · optional trend.
 */
export function StatTile({
  label,
  value,
  format,
  delta,
  deltaLabel = 'vs previous period',
  upIsGood = true,
  trend,
  icon,
  className,
}: {
  label: string;
  value: number;
  format: (n: number) => string;
  delta?: number | null; // fractional change, e.g. 0.12 = +12%
  deltaLabel?: string;
  upIsGood?: boolean;
  trend?: number[];
  icon?: ReactNode;
  className?: string;
}) {
  const hasDelta = delta !== undefined && delta !== null && Number.isFinite(delta);
  const dir = !hasDelta ? 0 : Math.abs(delta as number) < 0.005 ? 0 : (delta as number) > 0 ? 1 : -1;
  const good = dir === 0 ? null : (dir > 0) === upIsGood;
  return (
    <div className={cn('glass group relative overflow-hidden rounded-3xl p-5 transition-all duration-300 hover:-translate-y-0.5 hover:shadow-lift', className)}>
      <div className="flex items-start justify-between gap-3">
        <p className="text-sm font-semibold text-stone-500 dark:text-stone-400">{label}</p>
        {icon && <span className="grid h-8 w-8 place-items-center rounded-xl bg-brand/10 text-brand transition-transform group-hover:scale-110 group-hover:rotate-6">{icon}</span>}
      </div>
      <div className="mt-2 flex items-end justify-between gap-3">
        <div>
          <AnimatedNumber value={value} format={format} className="text-[28px] font-semibold leading-none tracking-tight" />
          {hasDelta && (
            <p
              className={cn(
                'mt-2 inline-flex items-center gap-1 text-xs font-semibold',
                good === null ? 'text-stone-500' : good ? 'text-emerald-700 dark:text-emerald-400' : 'text-rose-700 dark:text-rose-400',
              )}
            >
              {dir > 0 ? <ArrowUpRight className="h-3.5 w-3.5" /> : dir < 0 ? <ArrowDownRight className="h-3.5 w-3.5" /> : <Minus className="h-3.5 w-3.5" />}
              {dir > 0 ? '+' : dir < 0 ? '−' : ''}
              {Math.abs((delta as number) * 100).toFixed(0)}%
              <span className="font-medium text-stone-500 dark:text-stone-400">{deltaLabel}</span>
            </p>
          )}
        </div>
        {trend && trend.length > 1 && <Sparkline values={trend} label={`${label} trend`} />}
      </div>
    </div>
  );
}

export function changeRatio(current: number, previous: number): number | null {
  if (!previous) return current > 0 ? null : 0;
  return (current - previous) / previous;
}

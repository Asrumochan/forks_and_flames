import { useState, type ReactNode } from 'react';
import { BarChart3, Table2 } from 'lucide-react';
import { CHART_INK, SERIES } from '../../lib/constants';
import { cn } from '../../lib/utils';
import { useUI } from '../../store/ui';
import { Segmented } from '../ui/motion';

/** Theme-aware chart tokens (validated palette + warm neutral chrome). */
export function useChartTheme() {
  const isDark = useUI((s) => s.isDark);
  return { series: isDark ? SERIES.dark : SERIES.light, ink: isDark ? CHART_INK.dark : CHART_INK.light, isDark };
}

export interface TableSpec {
  columns: string[];
  rows: (string | number)[][];
  /** Indexes of numeric columns (right-aligned, tabular). */
  numeric?: number[];
}

/** Every chart ships with a table-view twin — tooltips enhance, never gate. */
export function ChartCard({
  title,
  subtitle,
  table,
  children,
  className,
  id,
}: {
  title: string;
  subtitle?: string;
  table?: TableSpec;
  children: ReactNode;
  className?: string;
  id: string;
}) {
  const [mode, setMode] = useState<'chart' | 'table'>('chart');
  return (
    <section className={cn('glass rounded-3xl p-5', className)} aria-label={title}>
      <div className="mb-4 flex items-start justify-between gap-3">
        <div>
          <h3 className="text-[15px] font-bold">{title}</h3>
          {subtitle && <p className="muted text-xs">{subtitle}</p>}
        </div>
        {table && (
          <Segmented<'chart' | 'table'>
            size="sm"
            layoutId={`view-${id}`}
            value={mode}
            onChange={setMode}
            options={[
              { value: 'chart', label: <span className="sr-only sm:not-sr-only">Chart</span>, icon: <BarChart3 className="h-3.5 w-3.5" /> },
              { value: 'table', label: <span className="sr-only sm:not-sr-only">Table</span>, icon: <Table2 className="h-3.5 w-3.5" /> },
            ]}
          />
        )}
      </div>
      {mode === 'chart' || !table ? (
        children
      ) : (
        <div className="scrollbar-thin max-h-[320px] overflow-auto rounded-2xl ring-1 ring-stone-200/70 dark:ring-white/10">
          <table className="w-full text-sm">
            <thead className="sticky top-0 bg-cream-50 dark:bg-espresso-800">
              <tr>
                {table.columns.map((c, i) => (
                  <th key={c} className={cn('px-3 py-2 text-left text-xs font-semibold text-stone-500', table.numeric?.includes(i) && 'text-right')}>
                    {c}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {table.rows.map((r, ri) => (
                <tr key={ri} className="border-t border-stone-200/60 dark:border-white/5">
                  {r.map((cell, ci) => (
                    <td key={ci} className={cn('px-3 py-1.5', table.numeric?.includes(ci) && 'tabular text-right')}>
                      {cell}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

interface TooltipEntry {
  name?: string | number;
  value?: number | string;
  color?: string;
  dataKey?: string | number;
  payload?: Record<string, unknown>;
}

/** Values lead (strong), series names follow; rows keyed with a short line, not a box. */
export function ChartTooltip({
  active,
  payload,
  label,
  format = (v) => String(v),
  names,
}: {
  active?: boolean;
  payload?: TooltipEntry[];
  label?: string | number;
  format?: (v: number) => string;
  names?: Record<string, string>;
}) {
  if (!active || !payload?.length) return null;
  return (
    <div className="glass-strong min-w-[140px] rounded-2xl px-3.5 py-2.5 text-xs">
      {label !== undefined && <p className="mb-1.5 font-semibold text-stone-500 dark:text-stone-400">{label}</p>}
      <div className="space-y-1">
        {payload.map((p) => (
          <div key={String(p.dataKey)} className="flex items-center gap-2">
            <span className="h-0.5 w-3 rounded-full" style={{ background: p.color }} />
            <span className="text-sm font-bold text-stone-900 dark:text-white">{format(Number(p.value ?? 0))}</span>
            <span className="text-stone-500 dark:text-stone-400">{names?.[String(p.dataKey)] ?? p.name}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

/** Legend mirrors the mark: line keys for lines, rect swatches for bars/areas. */
export function Legend({ items, kind = 'rect' }: { items: { label: ReactNode; color: string }[]; kind?: 'rect' | 'line' }) {
  return (
    <ul className="mt-3 flex flex-wrap gap-x-4 gap-y-1.5 text-xs text-stone-600 dark:text-stone-300">
      {items.map((i, idx) => (
        <li key={idx} className="inline-flex items-center gap-1.5">
          <span className={kind === 'line' ? 'h-0.5 w-4 rounded-full' : 'h-2.5 w-2.5 rounded-[3px]'} style={{ background: i.color }} />
          {i.label}
        </li>
      ))}
    </ul>
  );
}

/** Tall segmented bar: one whole split into ≤ 6 parts, share printed inside where it fits. */
export function SegmentedBar({ parts, format }: { parts: { label: string; value: number; color: string; dark?: boolean }[]; format: (n: number) => string }) {
  const total = parts.reduce((s, p) => s + p.value, 0);
  if (!total) return <p className="muted text-sm">No interactions logged in this period.</p>;
  return (
    <div>
      <div className="flex h-7 w-full gap-[2px] overflow-hidden" role="img" aria-label={parts.map((p) => `${p.label} ${format(p.value)} (${Math.round((p.value / total) * 100)}%)`).join(', ')}>
        {parts
          .filter((p) => p.value > 0)
          .map((p) => {
            const share = p.value / total;
            return (
              <div
                key={p.label}
                title={`${p.label}: ${format(p.value)} (${(share * 100).toFixed(1)}%)`}
                className="flex h-full items-center rounded px-2 transition-[filter] hover:brightness-110"
                style={{ width: `${share * 100}%`, background: p.color }}
              >
                {share >= 0.1 && (
                  <span className="text-xs font-semibold" style={{ color: p.dark ? '#0b0b0b' : '#ffffff' }}>
                    {Math.round(share * 100)}%
                  </span>
                )}
              </div>
            );
          })}
      </div>
      <Legend items={parts.map((p) => ({ label: `${p.label} · ${format(p.value)}`, color: p.color }))} />
    </div>
  );
}

/** Meter list: name · bar · figure per row, bars aligned, track = lighter step of the same hue. */
export function MeterList({ rows, color }: { rows: { key: string; label: ReactNode; value: number; figure: string; sub?: string }[]; color: string }) {
  const max = Math.max(1, ...rows.map((r) => r.value));
  return (
    <ul className="space-y-3">
      {rows.map((r) => (
        <li key={r.key} className="grid grid-cols-[110px_1fr_auto] items-center gap-3 text-sm max-sm:grid-cols-[1fr_auto]">
          <span className="truncate font-semibold">{r.label}</span>
          <span className="relative h-2 overflow-hidden rounded-full max-sm:col-span-2 max-sm:row-start-2" style={{ background: `${color}26` }}>
            <span className="absolute inset-y-0 left-0 rounded-full transition-[width] duration-700" style={{ width: `${(r.value / max) * 100}%`, background: color }} />
          </span>
          <span className="text-right">
            <span className="font-semibold">{r.figure}</span>
            {r.sub && <span className="muted ml-1.5 text-xs">{r.sub}</span>}
          </span>
        </li>
      ))}
    </ul>
  );
}

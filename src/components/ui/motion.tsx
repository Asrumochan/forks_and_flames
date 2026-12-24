import { useEffect, useId, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { animate, motion, type Variants } from 'framer-motion';
import { clamp, cn } from '../../lib/utils';

// ───────────────────────── Variants ─────────────────────────
export const stagger: Variants = {
  hidden: {},
  show: { transition: { staggerChildren: 0.06, delayChildren: 0.04 } },
};

export const fadeUp: Variants = {
  hidden: { opacity: 0, y: 16 },
  show: { opacity: 1, y: 0, transition: { duration: 0.5, ease: [0.22, 1, 0.36, 1] } },
};

export const pop: Variants = {
  hidden: { opacity: 0, scale: 0.92 },
  show: { opacity: 1, scale: 1, transition: { type: 'spring', stiffness: 380, damping: 26 } },
};

// ───────────────────────── Animated number ─────────────────────────
/**
 * One line of text that scrolls by itself (a marquee) when it's too long to fit, and sits still otherwise.
 * Measures the real width, so it adapts to any screen size.
 */
export function FlowingText({ text, className }: { text: string; className?: string }) {
  const boxRef = useRef<HTMLSpanElement>(null);
  const measureRef = useRef<HTMLSpanElement>(null);
  const [overflows, setOverflows] = useState(false);

  useLayoutEffect(() => {
    const box = boxRef.current;
    const measure = measureRef.current;
    if (!box || !measure) return;
    const check = () => setOverflows(measure.offsetWidth > box.clientWidth + 1);
    check();
    const observer = new ResizeObserver(check);
    observer.observe(box);
    void document.fonts?.ready.then(check); // widths change once the web fonts arrive
    return () => observer.disconnect();
  }, [text]);

  return (
    <span ref={boxRef} className={cn('relative block min-w-0 overflow-hidden whitespace-nowrap', overflows && 'title-marquee-wrap', className)}>
      <span ref={measureRef} aria-hidden className="invisible absolute left-0 top-0 whitespace-nowrap">
        {text}
      </span>
      {overflows ? (
        // Speed stays readable for any length: roughly 3.5 characters a second.
        <span className="title-marquee" style={{ animationDuration: `${Math.max(8, text.length * 0.28)}s` }}>
          <span>{text}</span>
          <span aria-hidden>{text}</span>
        </span>
      ) : (
        <span className="block truncate">{text}</span>
      )}
    </span>
  );
}

export function AnimatedNumber({
  value,
  format = (n) => Math.round(n).toLocaleString('en-US'),
  duration = 1.1,
  className,
}: {
  value: number;
  format?: (n: number) => string;
  duration?: number;
  className?: string;
}) {
  const [display, setDisplay] = useState(0);
  const from = useRef(0);
  useEffect(() => {
    const controls = animate(from.current, value, {
      duration,
      ease: [0.16, 1, 0.3, 1],
      onUpdate: (v) => {
        from.current = v;
        setDisplay(v);
      },
    });
    return () => controls.stop();
  }, [value, duration]);
  return <span className={className}>{format(display)}</span>;
}

// ───────────────────────── Progress ─────────────────────────
export function ProgressBar({
  value,
  className,
  barClassName,
  label,
}: {
  value: number; // 0–100
  className?: string;
  barClassName?: string;
  label?: string;
}) {
  const v = clamp(value, 0, 100);
  return (
    <div
      role="progressbar"
      aria-valuenow={Math.round(v)}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-label={label}
      className={cn('h-2 w-full overflow-hidden rounded-full bg-brand/[0.12]', className)}
    >
      <motion.div
        className={cn('h-full rounded-full', barClassName ?? 'bg-brand-gradient')}
        initial={{ width: 0 }}
        animate={{ width: `${v}%` }}
        transition={{ duration: 0.9, ease: [0.16, 1, 0.3, 1] }}
      />
    </div>
  );
}

export function ProgressRing({
  value,
  size = 64,
  stroke = 7,
  children,
  className,
  label,
}: {
  value: number; // 0–1
  size?: number;
  stroke?: number;
  children?: ReactNode;
  className?: string;
  label?: string;
}) {
  const gid = `ring-${useId().replace(/:/g, '')}`;
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  return (
    <div
      role="img"
      aria-label={label ?? `${Math.round(clamp(value, 0, 1) * 100)}%`}
      className={cn('relative grid shrink-0 place-items-center', className)}
      style={{ width: size, height: size }}
    >
      <svg width={size} height={size} className="-rotate-90">
        <defs>
          <linearGradient id={gid} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" style={{ stopColor: 'rgb(var(--brand))' }} />
            <stop offset="100%" style={{ stopColor: 'rgb(var(--brand-2))' }} />
          </linearGradient>
        </defs>
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" strokeWidth={stroke} style={{ stroke: 'rgb(var(--brand) / 0.14)' }} />
        <motion.circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          strokeWidth={stroke}
          strokeLinecap="round"
          stroke={`url(#${gid})`}
          strokeDasharray={c}
          initial={{ strokeDashoffset: c }}
          animate={{ strokeDashoffset: c * (1 - clamp(value, 0, 1)) }}
          transition={{ duration: 1.2, ease: [0.16, 1, 0.3, 1] }}
        />
      </svg>
      <div className="absolute inset-0 grid place-items-center">{children}</div>
    </div>
  );
}

// ───────────────────────── Segmented control ─────────────────────────
export function Segmented<T extends string>({
  value,
  onChange,
  options,
  layoutId,
  size = 'md',
  className,
}: {
  value: T;
  onChange: (v: T) => void;
  options: { value: T; label: ReactNode; icon?: ReactNode }[];
  layoutId: string;
  size?: 'sm' | 'md';
  className?: string;
}) {
  return (
    <div role="tablist" className={cn('inline-flex items-center gap-1 rounded-2xl bg-stone-900/[0.05] p-1 dark:bg-white/[0.06]', className)}>
      {options.map((o) => {
        const active = o.value === value;
        return (
          <button
            key={o.value}
            type="button"
            role="tab"
            aria-selected={active}
            onClick={() => onChange(o.value)}
            className={cn(
              'focus-ring relative inline-flex items-center gap-1.5 whitespace-nowrap rounded-xl font-semibold transition-colors',
              size === 'sm' ? 'px-3 py-2 text-xs sm:px-2.5 sm:py-1' : 'px-3.5 py-2 text-sm sm:py-1.5',
              active ? 'text-stone-900 dark:text-white' : 'text-stone-500 hover:text-stone-800 dark:text-stone-400 dark:hover:text-stone-200',
            )}
          >
            {active && (
              <motion.span
                layoutId={layoutId}
                className="absolute inset-0 rounded-xl bg-white shadow-sm dark:bg-white/[0.14]"
                transition={{ type: 'spring', bounce: 0.18, duration: 0.45 }}
              />
            )}
            <span className="relative z-10 inline-flex items-center gap-1.5">
              {o.icon}
              {o.label}
            </span>
          </button>
        );
      })}
    </div>
  );
}

// ───────────────────────── Switch ─────────────────────────
export function Switch({
  checked,
  onChange,
  label,
  disabled,
}: {
  checked: boolean;
  onChange: (v: boolean) => void;
  label?: string;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className={cn(
        'focus-ring relative inline-flex h-6 w-11 shrink-0 items-center rounded-full p-0.5 transition-colors disabled:opacity-50',
        checked ? 'justify-end bg-brand-gradient' : 'justify-start bg-stone-300 dark:bg-white/15',
      )}
    >
      <motion.span layout transition={{ type: 'spring', stiffness: 650, damping: 34 }} className="h-5 w-5 rounded-full bg-white shadow-md" />
    </button>
  );
}

// ───────────────────────── Animated checkbox ─────────────────────────
export function AnimatedCheck({
  checked,
  onToggle,
  size = 22,
  label,
  className,
}: {
  checked: boolean;
  onToggle: (el: HTMLButtonElement) => void;
  size?: number;
  label?: string;
  className?: string;
}) {
  return (
    <button
      type="button"
      role="checkbox"
      aria-checked={checked}
      aria-label={label}
      onClick={(e) => {
        e.stopPropagation();
        onToggle(e.currentTarget);
      }}
      className={cn(
        // The ::before box widens the tap area to ~40px without changing how the checkbox looks.
        "focus-ring relative grid shrink-0 place-items-center rounded-full border-2 transition-all duration-200 before:absolute before:-inset-2.5 before:content-[''] active:scale-90",
        checked ? 'border-transparent bg-brand-gradient shadow-glow' : 'border-stone-300 hover:border-brand dark:border-white/25',
        className,
      )}
      style={{ width: size, height: size }}
    >
      <svg viewBox="0 0 24 24" className="h-[72%] w-[72%]" fill="none" stroke="white" strokeWidth={3.4} strokeLinecap="round" strokeLinejoin="round">
        <motion.path
          d="M5 12.5l4.5 4.5L19 7.5"
          initial={false}
          animate={{ pathLength: checked ? 1 : 0, opacity: checked ? 1 : 0 }}
          transition={{ duration: 0.32, ease: 'easeOut' }}
        />
      </svg>
    </button>
  );
}

// ───────────────────────── Empty state ─────────────────────────
export function EmptyState({
  emoji,
  title,
  description,
  action,
  className,
}: {
  emoji: string;
  title: string;
  description?: ReactNode;
  action?: ReactNode;
  className?: string;
}) {
  return (
    <motion.div
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      className={cn('flex flex-col items-center justify-center px-6 py-12 text-center', className)}
    >
      <div className="mb-4 grid h-20 w-20 animate-float place-items-center rounded-3xl bg-brand/10 text-4xl">{emoji}</div>
      <h3 className="font-display text-xl font-semibold">{title}</h3>
      {description && <p className="muted mt-1.5 max-w-sm text-sm">{description}</p>}
      {action && <div className="mt-5">{action}</div>}
    </motion.div>
  );
}

// ───────────────────────── Page header ─────────────────────────
export function PageHeader({
  title,
  emoji,
  subtitle,
  actions,
}: {
  title: string;
  emoji?: string;
  subtitle?: ReactNode;
  actions?: ReactNode;
}) {
  return (
    <div className="mb-6 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
      <div>
        <h1 className="font-display text-3xl font-semibold tracking-tight sm:text-4xl">
          {emoji && <span className="mr-2 inline-block animate-float">{emoji}</span>}
          {title}
        </h1>
        {subtitle && <p className="muted mt-1.5 text-sm">{subtitle}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}

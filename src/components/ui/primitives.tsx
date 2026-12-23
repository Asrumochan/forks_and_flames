import {
  forwardRef,
  type ButtonHTMLAttributes,
  type HTMLAttributes,
  type InputHTMLAttributes,
  type ReactNode,
  type SelectHTMLAttributes,
  type TextareaHTMLAttributes,
} from 'react';
import { ChevronDown, Loader2 } from 'lucide-react';
import { cn } from '../../lib/utils';

// ───────────────────────── Button ─────────────────────────
type Variant = 'primary' | 'secondary' | 'ghost' | 'outline' | 'danger' | 'soft';
type Size = 'sm' | 'md' | 'lg' | 'icon' | 'icon-sm';

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: Variant;
  size?: Size;
  icon?: ReactNode;
  loading?: boolean;
}

const VARIANTS: Record<Variant, string> = {
  primary: 'bg-brand-gradient text-white shadow-glow hover:brightness-110',
  secondary:
    'bg-white/85 text-stone-800 ring-1 ring-stone-200/90 hover:bg-white dark:bg-white/[0.07] dark:text-stone-100 dark:ring-white/10 dark:hover:bg-white/[0.12]',
  ghost:
    'text-stone-600 hover:bg-stone-900/[0.06] hover:text-stone-900 dark:text-stone-300 dark:hover:bg-white/[0.08] dark:hover:text-white',
  outline:
    'ring-1 ring-stone-300 text-stone-700 hover:bg-stone-900/5 dark:ring-white/15 dark:text-stone-200 dark:hover:bg-white/5',
  danger: 'bg-rose-600 text-white shadow-sm hover:bg-rose-500',
  soft: 'bg-brand/10 text-stone-800 ring-1 ring-brand/20 hover:bg-brand/15 dark:bg-brand/15 dark:text-stone-100 dark:hover:bg-brand/25',
};

// Small sizes get a little taller on phones so they're comfortable to tap.
const SIZES: Record<Size, string> = {
  sm: 'h-9 gap-1.5 rounded-lg px-3 text-xs sm:h-8',
  md: 'h-10 gap-2 rounded-xl px-4 text-sm',
  lg: 'h-12 gap-2.5 rounded-2xl px-6 text-[15px]',
  icon: 'h-10 w-10 rounded-xl',
  'icon-sm': 'h-9 w-9 rounded-lg sm:h-8 sm:w-8',
};

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  { className, variant = 'secondary', size = 'md', icon, loading, children, disabled, type = 'button', ...props },
  ref,
) {
  return (
    <button
      ref={ref}
      type={type}
      disabled={disabled || loading}
      className={cn(
        'focus-ring inline-flex select-none items-center justify-center whitespace-nowrap font-semibold transition-all duration-200 active:scale-[0.97] disabled:pointer-events-none disabled:opacity-50',
        VARIANTS[variant],
        SIZES[size],
        className,
      )}
      {...props}
    >
      {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : icon}
      {children}
    </button>
  );
});

// ───────────────────────── Card ─────────────────────────
export function Card({ className, hover, ...props }: HTMLAttributes<HTMLDivElement> & { hover?: boolean }) {
  return (
    <div
      className={cn('glass rounded-3xl', hover && 'transition-all duration-300 hover:-translate-y-0.5 hover:shadow-lift', className)}
      {...props}
    />
  );
}

export function CardHeader({
  title,
  subtitle,
  icon,
  action,
  className,
}: {
  title: ReactNode;
  subtitle?: ReactNode;
  icon?: ReactNode;
  action?: ReactNode;
  className?: string;
}) {
  return (
    <div className={cn('flex items-start justify-between gap-3 px-5 pt-5', className)}>
      <div className="flex min-w-0 items-center gap-3">
        {icon && <div className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-brand/10 text-brand">{icon}</div>}
        <div className="min-w-0">
          <h3 className="truncate text-[15px] font-bold tracking-tight">{title}</h3>
          {subtitle && <p className="muted truncate text-xs">{subtitle}</p>}
        </div>
      </div>
      {action && <div className="shrink-0">{action}</div>}
    </div>
  );
}

// ───────────────────────── Badge ─────────────────────────
export function Badge({ className, ...props }: HTMLAttributes<HTMLSpanElement>) {
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1 whitespace-nowrap rounded-full px-2 py-0.5 text-[11px] font-semibold ring-1 ring-inset',
        className,
      )}
      {...props}
    />
  );
}

export function Kbd({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <kbd
      className={cn(
        'inline-flex h-5 min-w-5 items-center justify-center rounded-md border border-stone-300/80 bg-white/70 px-1.5 font-sans text-[10px] font-semibold text-stone-500 dark:border-white/15 dark:bg-white/5 dark:text-stone-400',
        className,
      )}
    >
      {children}
    </kbd>
  );
}

// ───────────────────────── Form fields ─────────────────────────
export const Input = forwardRef<HTMLInputElement, InputHTMLAttributes<HTMLInputElement>>(function Input(
  { className, ...props },
  ref,
) {
  return <input ref={ref} className={cn('input-base', className)} {...props} />;
});

export const Textarea = forwardRef<HTMLTextAreaElement, TextareaHTMLAttributes<HTMLTextAreaElement>>(function Textarea(
  { className, ...props },
  ref,
) {
  return <textarea ref={ref} className={cn('input-base min-h-[96px] resize-y leading-relaxed', className)} {...props} />;
});

export const Select = forwardRef<
  HTMLSelectElement,
  SelectHTMLAttributes<HTMLSelectElement> & { wrapperClassName?: string }
>(function Select({ className, wrapperClassName, children, ...props }, ref) {
  return (
    <div className={cn('relative', wrapperClassName)}>
      <select ref={ref} className={cn('input-base cursor-pointer appearance-none pr-9', className)} {...props}>
        {children}
      </select>
      <ChevronDown className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-stone-400" />
    </div>
  );
});

export function Field({
  label,
  hint,
  children,
  className,
  as = 'label',
}: {
  label: ReactNode;
  hint?: ReactNode;
  children: ReactNode;
  className?: string;
  as?: 'label' | 'div';
}) {
  const Comp = as;
  return (
    <Comp className={cn('block', className)}>
      <span className="label-base">{label}</span>
      {children}
      {hint && <span className="muted mt-1.5 block text-xs">{hint}</span>}
    </Comp>
  );
}

/** Pill-style toggle used for filters and multi-select choices. */
export function Chip({
  active,
  onClick,
  children,
  className,
  title,
}: {
  active?: boolean;
  onClick?: () => void;
  children: ReactNode;
  className?: string;
  title?: string;
}) {
  return (
    <button
      type="button"
      title={title}
      aria-pressed={active}
      onClick={onClick}
      className={cn(
        'focus-ring inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-3 py-2 text-xs font-semibold ring-1 ring-inset transition-all duration-200 active:scale-95 sm:py-1.5',
        active
          ? 'bg-stone-900 text-white ring-stone-900 dark:bg-white dark:text-stone-900 dark:ring-white'
          : 'bg-white/60 text-stone-600 ring-stone-200 hover:bg-white hover:text-stone-900 dark:bg-white/[0.04] dark:text-stone-300 dark:ring-white/10 dark:hover:bg-white/10',
        className,
      )}
    >
      {children}
    </button>
  );
}

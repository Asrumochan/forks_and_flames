import { AlertCircle, CalendarDays, CheckCircle2, Clock, Loader, MinusCircle, XCircle } from 'lucide-react';
import {
  CATEGORY_MAP,
  PLATFORM_MAP,
  PRIORITY_MAP,
  UPLOAD_STATE_MAP,
} from '../../lib/constants';
import { useStageLookup } from '../../lib/hooks';
import type { Category, Platform, Priority, Stage, UploadState } from '../../lib/types';
import { cn, daysUntil, friendlyDate } from '../../lib/utils';
import { Badge } from './primitives';

export function CategoryBadge({ category, className }: { category: Category; className?: string }) {
  const c = CATEGORY_MAP[category];
  return (
    <Badge className={cn(c.chip, className)}>
      <span aria-hidden>{c.emoji}</span>
      {c.label}
    </Badge>
  );
}

export function StagePill({ stage, className }: { stage: Stage; className?: string }) {
  const s = useStageLookup()(stage);
  return (
    <Badge className={cn(s.chip, className)}>
      <span aria-hidden>{s.emoji}</span>
      {s.label}
    </Badge>
  );
}

export function PriorityBadge({ priority, className }: { priority: Priority; className?: string }) {
  const p = PRIORITY_MAP[priority];
  return (
    <Badge className={cn(p.chip, className)}>
      <span className={cn('h-1.5 w-1.5 rounded-full', p.dot)} aria-hidden />
      {p.label}
    </Badge>
  );
}

export function PlatformIcon({ platform, className, colored = true }: { platform: Platform; className?: string; colored?: boolean }) {
  const p = PLATFORM_MAP[platform];
  const Icon = p.icon;
  return (
    <span title={p.label} className={cn('inline-grid place-items-center', className)} style={colored ? { color: p.color } : undefined}>
      <Icon aria-label={p.label} />
    </span>
  );
}

export function PlatformStack({ platforms, className }: { platforms: Platform[]; className?: string }) {
  return (
    <div className={cn('flex items-center -space-x-1.5', className)}>
      {platforms.map((p) => (
        <span
          key={p}
          className="grid h-6 w-6 place-items-center rounded-full bg-white text-[12px] ring-2 ring-cream-50 dark:bg-espresso-700 dark:ring-espresso-800"
        >
          <PlatformIcon platform={p} />
        </span>
      ))}
    </div>
  );
}

/** Date with status: overdue gets an icon + word, never colour alone. */
export function DateChip({ date, prefix, className, done }: { date?: string; prefix?: string; className?: string; done?: boolean }) {
  if (!date) return null;
  const d = daysUntil(date) ?? 0;
  const overdue = d < 0 && !done;
  const soon = d >= 0 && d <= 1 && !done;
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1 whitespace-nowrap rounded-full px-2 py-0.5 text-[11px] font-semibold',
        overdue
          ? 'bg-rose-500/10 text-rose-700 dark:text-rose-300'
          : soon
            ? 'bg-amber-500/10 text-amber-800 dark:text-amber-300'
            : 'bg-stone-900/[0.05] text-stone-600 dark:bg-white/[0.07] dark:text-stone-300',
        className,
      )}
    >
      {overdue ? <AlertCircle className="h-3 w-3" /> : <CalendarDays className="h-3 w-3" />}
      {prefix && <span className="font-medium opacity-80">{prefix}</span>}
      {friendlyDate(date)}
      {overdue && <span className="sr-only sm:not-sr-only">· overdue</span>}
    </span>
  );
}

const UPLOAD_ICONS = {
  none: MinusCircle,
  scheduled: Clock,
  uploading: Loader,
  live: CheckCircle2,
  failed: XCircle,
} as const;

export function UploadStateChip({ state, className }: { state: UploadState; className?: string }) {
  const meta = UPLOAD_STATE_MAP[state];
  const Icon = UPLOAD_ICONS[state];
  return (
    <Badge className={cn(meta.chip, className)}>
      <Icon className={cn('h-3 w-3', state === 'uploading' && 'animate-spin')} />
      {meta.label}
    </Badge>
  );
}

/** Square emoji tile on the category gradient — the visual "cover" of a content item. */
export function ContentThumb({
  emoji,
  category,
  coverUrl,
  size = 'md',
  className,
}: {
  emoji: string;
  category: Category;
  coverUrl?: string;
  size?: 'sm' | 'md' | 'lg';
  className?: string;
}) {
  const sizes = { sm: 'h-9 w-9 text-lg rounded-xl', md: 'h-12 w-12 text-2xl rounded-2xl', lg: 'h-16 w-16 text-4xl rounded-3xl' };
  const thumb =
    coverUrl && coverUrl.includes('res.cloudinary.com/') && coverUrl.includes('/image/upload/')
      ? coverUrl.replace('/image/upload/', '/image/upload/c_fill,w_480,h_480,q_auto,f_auto/')
      : coverUrl;
  return (
    <div className={cn('grid shrink-0 place-items-center overflow-hidden bg-gradient-to-br shadow-inner', CATEGORY_MAP[category].gradient, sizes[size], className)}>
      {thumb ? <img src={thumb} alt="" className="h-full w-full object-cover" /> : <span className="drop-shadow-sm">{emoji}</span>}
    </div>
  );
}

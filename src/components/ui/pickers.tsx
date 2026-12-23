import { Children, Fragment, isValidElement, useMemo, useRef, useState, type PointerEvent, type ReactNode } from 'react';
import * as DM from '@radix-ui/react-dropdown-menu';
import {
  addDays,
  addMonths,
  eachDayOfInterval,
  endOfMonth,
  endOfWeek,
  format,
  isAfter,
  isBefore,
  isSameDay,
  isSameMonth,
  isValid,
  parseISO,
  startOfMonth,
  startOfWeek,
} from 'date-fns';
import { CalendarDays, Check, ChevronDown, ChevronLeft, ChevronRight } from 'lucide-react';
import { cn } from '../../lib/utils';

// Shared look for the floating panels (matches the app's menus, above modals and drawers).
const PANEL =
  'glass-strong z-[70] rounded-2xl outline-none origin-[var(--radix-dropdown-menu-content-transform-origin)] data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0 data-[state=closed]:zoom-out-95 data-[state=open]:zoom-in-95';
// The field itself: the app's input style, highlighted while its panel is open.
const FIELD =
  'input-base group flex cursor-pointer items-center gap-2 text-left disabled:cursor-not-allowed disabled:opacity-60 data-[state=open]:border-brand/60 data-[state=open]:ring-4 data-[state=open]:ring-brand/15';

/** Change handler shaped like a native input's, so `(e) => set(e.target.value)` keeps working. */
type ValueChange = (event: { target: { value: string } }) => void;

/**
 * Radix opens on pointer-down, which on a phone fires as soon as a finger lands on the field — even when you
 * only meant to scroll past it. Touch opens on a tap (click) instead; mouse and keyboard work as before.
 */
function useTapToOpen(onOpen?: () => void) {
  const [open, setOpenState] = useState(false);
  const touched = useRef(false);
  const setOpen = (next: boolean) => {
    if (next) onOpen?.();
    setOpenState(next);
  };
  const triggerProps = {
    onPointerDown: (e: PointerEvent) => {
      touched.current = e.pointerType !== 'mouse';
      if (touched.current) e.preventDefault(); // skips Radix's pointer-down toggle
    },
    onClick: () => {
      if (!touched.current) return;
      touched.current = false;
      setOpen(!open);
    },
  };
  return { open, setOpen, triggerProps };
}

// ───────────────────────── Select ─────────────────────────
type Option = { value: string; label: ReactNode; text: string; disabled?: boolean };

function textOf(node: ReactNode): string {
  if (node == null || typeof node === 'boolean') return '';
  if (typeof node === 'string' || typeof node === 'number') return String(node);
  if (Array.isArray(node)) return node.map(textOf).join('');
  if (isValidElement(node)) return textOf((node.props as { children?: ReactNode }).children);
  return '';
}

/** Reads <option> children (also inside fragments / <optgroup>), the same markup a native <select> takes. */
function readOptions(children: ReactNode, out: Option[] = []): Option[] {
  Children.forEach(children, (child) => {
    if (!isValidElement(child)) return;
    const props = child.props as { value?: string | number; children?: ReactNode; disabled?: boolean };
    if (child.type === Fragment || child.type === 'optgroup') {
      readOptions(props.children, out);
      return;
    }
    if (child.type !== 'option') return;
    const text = textOf(props.children).trim();
    out.push({ value: String(props.value ?? text), label: props.children, text, disabled: props.disabled });
  });
  return out;
}

export interface SelectProps {
  value?: string | number;
  onChange?: ValueChange;
  /** <option value="…">Label</option> elements. */
  children: ReactNode;
  className?: string;
  /** Sizing classes for the field (kept for existing call sites). */
  wrapperClassName?: string;
  placeholder?: string;
  disabled?: boolean;
  id?: string;
  title?: string;
  'aria-label'?: string;
}

/** A dropdown in the app's own style (no browser default list). Takes <option> children like a native select. */
export function Select({
  value,
  onChange,
  children,
  className,
  wrapperClassName,
  placeholder = 'Select…',
  disabled,
  id,
  title,
  'aria-label': ariaLabel,
}: SelectProps) {
  const options = useMemo(() => readOptions(children), [children]);
  const current = String(value ?? '');
  const selected = options.find((o) => o.value === current);
  const { open, setOpen, triggerProps } = useTapToOpen();

  return (
    <DM.Root modal={false} open={open} onOpenChange={setOpen}>
      <DM.Trigger asChild disabled={disabled}>
        <button type="button" id={id} title={title} aria-label={ariaLabel} {...triggerProps} className={cn(FIELD, wrapperClassName, className)}>
          <span className={cn('min-w-0 flex-1 truncate', !selected && 'text-stone-400')}>{selected ? selected.label : placeholder}</span>
          <ChevronDown className="h-4 w-4 shrink-0 text-stone-400 transition-transform duration-200 group-data-[state=open]:rotate-180" aria-hidden />
        </button>
      </DM.Trigger>
      <DM.Portal>
        <DM.Content
          align="start"
          sideOffset={6}
          collisionPadding={12}
          className={cn(
            PANEL,
            'scrollbar-thin max-h-[min(20rem,var(--radix-dropdown-menu-content-available-height))] min-w-[max(12rem,var(--radix-dropdown-menu-trigger-width))] max-w-[min(24rem,calc(100vw-1.5rem))] overflow-y-auto p-1.5',
          )}
        >
          <DM.RadioGroup value={current} onValueChange={(v) => onChange?.({ target: { value: v } })}>
            {options.map((o) => (
              <DM.RadioItem
                key={o.value}
                value={o.value}
                disabled={o.disabled}
                textValue={o.text}
                className="flex cursor-pointer select-none items-center gap-2.5 rounded-xl px-3 py-2.5 text-sm font-medium outline-none transition-colors data-[disabled]:pointer-events-none data-[highlighted]:bg-stone-900/[0.06] data-[state=checked]:bg-brand/10 data-[state=checked]:font-semibold data-[disabled]:opacity-40 dark:data-[highlighted]:bg-white/10 dark:data-[state=checked]:bg-brand/15 sm:py-2"
              >
                <span className="min-w-0 flex-1 truncate">{o.label}</span>
                <DM.ItemIndicator>
                  <Check className="h-4 w-4 text-brand" aria-hidden />
                </DM.ItemIndicator>
              </DM.RadioItem>
            ))}
          </DM.RadioGroup>
        </DM.Content>
      </DM.Portal>
    </DM.Root>
  );
}

// ───────────────────────── Date picker ─────────────────────────
const WEEKDAYS = ['Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa', 'Su'];
const toISODate = (d: Date) => format(d, 'yyyy-MM-dd');

function fromISODate(value?: string): Date | undefined {
  if (!value) return undefined;
  const d = parseISO(value);
  return isValid(d) ? d : undefined;
}

const CELL =
  'grid h-9 cursor-pointer select-none place-items-center rounded-xl text-sm font-semibold outline-none transition-colors data-[disabled]:pointer-events-none data-[disabled]:opacity-30 data-[highlighted]:bg-stone-900/[0.07] dark:data-[highlighted]:bg-white/10';
const SHORTCUT =
  'cursor-pointer select-none rounded-full bg-stone-900/[0.05] px-3 py-1.5 text-xs font-semibold outline-none transition-colors data-[disabled]:pointer-events-none data-[disabled]:opacity-40 data-[highlighted]:bg-brand/15 dark:bg-white/[0.07]';

export interface DateInputProps {
  /** 'yyyy-MM-dd', or '' for no date (same format as a native date input). */
  value?: string;
  onChange?: ValueChange;
  min?: string;
  max?: string;
  placeholder?: string;
  className?: string;
  id?: string;
  disabled?: boolean;
  'aria-label'?: string;
}

/** A date field with the app's own calendar (no browser default picker). Values are 'yyyy-MM-dd' strings. */
export function DateInput({
  value,
  onChange,
  min,
  max,
  placeholder = 'Pick a date',
  className,
  id,
  disabled,
  'aria-label': ariaLabel,
}: DateInputProps) {
  const selected = fromISODate(value);
  const minDate = fromISODate(min);
  const maxDate = fromISODate(max);
  const [month, setMonth] = useState(() => startOfMonth(selected ?? new Date()));
  const today = new Date();

  const days = useMemo(
    () => eachDayOfInterval({ start: startOfWeek(month, { weekStartsOn: 1 }), end: endOfWeek(endOfMonth(month), { weekStartsOn: 1 }) }),
    [month],
  );
  const outOfRange = (d: Date) => Boolean((minDate && isBefore(d, minDate)) || (maxDate && isAfter(d, maxDate)));
  const pick = (d?: Date) => onChange?.({ target: { value: d ? toISODate(d) : '' } });
  const step = (months: number) => (e: Event) => {
    e.preventDefault(); // stay open while browsing months
    setMonth((m) => addMonths(m, months));
  };
  const shortcuts = [
    { label: 'Today', date: today },
    { label: 'Tomorrow', date: addDays(today, 1) },
    { label: 'Next week', date: addDays(today, 7) },
  ];

  // Each time it opens, show the chosen date's month (or this month).
  const { open, setOpen, triggerProps } = useTapToOpen(() => setMonth(startOfMonth(selected ?? new Date())));

  return (
    <DM.Root modal={false} open={open} onOpenChange={setOpen}>
      <DM.Trigger asChild disabled={disabled}>
        <button type="button" id={id} aria-label={ariaLabel} {...triggerProps} className={cn(FIELD, 'gap-2.5', className)}>
          <CalendarDays className="h-4 w-4 shrink-0 text-brand" aria-hidden />
          <span className={cn('min-w-0 flex-1 truncate', !selected && 'text-stone-400')}>
            {selected ? format(selected, 'EEE, d MMM yyyy') : placeholder}
          </span>
        </button>
      </DM.Trigger>
      <DM.Portal>
        <DM.Content align="start" sideOffset={6} collisionPadding={12} className={cn(PANEL, 'w-[19rem] max-w-[calc(100vw-1.5rem)] p-3')}>
          <div className="mb-2 flex items-center justify-between gap-2">
            <DM.Item onSelect={step(-1)} aria-label="Previous month" className={cn(CELL, 'w-9')}>
              <ChevronLeft className="h-4 w-4" aria-hidden />
            </DM.Item>
            <p className="font-display text-base font-semibold tracking-tight">{format(month, 'MMMM yyyy')}</p>
            <DM.Item onSelect={step(1)} aria-label="Next month" className={cn(CELL, 'w-9')}>
              <ChevronRight className="h-4 w-4" aria-hidden />
            </DM.Item>
          </div>

          <div className="grid grid-cols-7 gap-1 pb-1" aria-hidden>
            {WEEKDAYS.map((w) => (
              <span key={w} className="text-center text-[10px] font-bold uppercase tracking-wider text-stone-400">
                {w}
              </span>
            ))}
          </div>
          <div className="grid grid-cols-7 gap-1">
            {days.map((d) => {
              const isSelected = !!selected && isSameDay(d, selected);
              const isToday = isSameDay(d, today);
              return (
                <DM.Item
                  key={toISODate(d)}
                  disabled={outOfRange(d)}
                  textValue={format(d, 'd MMMM')}
                  aria-label={format(d, 'EEEE d MMMM yyyy')}
                  aria-current={isToday ? 'date' : undefined}
                  onSelect={() => pick(d)}
                  className={cn(
                    CELL,
                    !isSameMonth(d, month) && 'text-stone-300 dark:text-stone-600',
                    isToday && !isSelected && 'text-brand ring-1 ring-inset ring-brand/40',
                    isSelected && 'bg-brand-gradient text-white shadow-glow',
                  )}
                >
                  {format(d, 'd')}
                </DM.Item>
              );
            })}
          </div>

          <div className="hairline mt-3 flex flex-wrap gap-1.5 border-t pt-3">
            {shortcuts.map((s) => (
              <DM.Item key={s.label} disabled={outOfRange(s.date)} onSelect={() => pick(s.date)} className={SHORTCUT}>
                {s.label}
              </DM.Item>
            ))}
            {selected && (
              <DM.Item onSelect={() => pick(undefined)} className={cn(SHORTCUT, 'ml-auto text-rose-600 dark:text-rose-400')}>
                Clear
              </DM.Item>
            )}
          </div>
        </DM.Content>
      </DM.Portal>
    </DM.Root>
  );
}

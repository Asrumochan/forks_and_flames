import type { ReactNode } from 'react';
import * as Dialog from '@radix-ui/react-dialog';
import * as DM from '@radix-ui/react-dropdown-menu';
import { X } from 'lucide-react';
import { useBackToClose } from '../../lib/backToClose';
import { cn } from '../../lib/utils';
import { Button } from './primitives';

// ───────────────────────── Modal ─────────────────────────
const MODAL_SIZES = {
  sm: 'max-w-md',
  md: 'max-w-xl',
  lg: 'max-w-3xl',
  xl: 'max-w-5xl',
};

export function Modal({
  open,
  onOpenChange,
  title,
  description,
  children,
  footer,
  size = 'md',
  className,
  closeOnBack = true,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: ReactNode;
  description?: ReactNode;
  children: ReactNode;
  footer?: ReactNode;
  size?: keyof typeof MODAL_SIZES;
  className?: string;
  /** The phone's Back button closes the dialog (turn off for dialogs that can't be dismissed). */
  closeOnBack?: boolean;
}) {
  useBackToClose(open && closeOnBack, () => onOpenChange(false));
  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        {/* The overlay doubles as the positioning container: a bottom sheet on phones, centred from sm up. */}
        <Dialog.Overlay className="scrollbar-thin fixed inset-0 z-50 grid items-end overflow-y-auto bg-stone-950/40 backdrop-blur-sm duration-200 data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0 sm:place-items-center sm:p-4">
          <Dialog.Content
            aria-describedby={undefined}
            className={cn(
              'glass-strong relative mx-auto flex max-h-[92dvh] w-full flex-col rounded-t-[1.75rem] pb-[env(safe-area-inset-bottom)] duration-200 data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0 data-[state=open]:slide-in-from-bottom-8 sm:rounded-[1.75rem] sm:pb-0 sm:data-[state=closed]:zoom-out-95 sm:data-[state=open]:zoom-in-95 sm:data-[state=open]:slide-in-from-bottom-4',
              MODAL_SIZES[size],
              className,
            )}
          >
            <div className="flex items-start justify-between gap-4 px-5 pt-5 sm:px-6 sm:pt-6">
              <div className="min-w-0">
                <Dialog.Title className="font-display text-xl font-semibold tracking-tight sm:text-2xl">{title}</Dialog.Title>
                {description && <Dialog.Description className="muted mt-1 text-sm">{description}</Dialog.Description>}
              </div>
              <Dialog.Close asChild>
                <Button variant="ghost" size="icon-sm" aria-label="Close">
                  <X className="h-4 w-4" />
                </Button>
              </Dialog.Close>
            </div>
            <div className="scrollbar-thin flex-1 overflow-y-auto px-5 py-4 sm:px-6 sm:py-5">{children}</div>
            {footer && <div className="hairline flex flex-wrap items-center justify-end gap-2 border-t px-5 py-3 sm:px-6 sm:py-4">{footer}</div>}
          </Dialog.Content>
        </Dialog.Overlay>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

// ───────────────────────── Drawer (side sheet) ─────────────────────────
export function Drawer({
  open,
  onOpenChange,
  title,
  children,
  side = 'right',
  className,
  hideTitle,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  children: ReactNode;
  side?: 'right' | 'left';
  className?: string;
  hideTitle?: boolean;
}) {
  useBackToClose(open, () => onOpenChange(false));
  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-50 bg-stone-950/30 backdrop-blur-[2px] duration-300 data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0" />
        <Dialog.Content
          aria-describedby={undefined}
          className={cn(
            'glass-strong fixed inset-y-0 z-50 flex flex-col pb-[env(safe-area-inset-bottom)] pt-[env(safe-area-inset-top)] duration-300 ease-out data-[state=open]:animate-in data-[state=closed]:animate-out',
            side === 'right'
              ? 'right-0 w-full data-[state=closed]:slide-out-to-right data-[state=open]:slide-in-from-right sm:w-[min(760px,94vw)] sm:rounded-l-[2rem]'
              : 'left-0 w-[290px] rounded-r-[2rem] data-[state=closed]:slide-out-to-left data-[state=open]:slide-in-from-left',
            className,
          )}
        >
          <Dialog.Title className={cn(hideTitle && 'sr-only')}>{title}</Dialog.Title>
          {children}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

// ───────────────────────── Dropdown menu ─────────────────────────
export function Menu({
  trigger,
  children,
  align = 'end',
  className,
}: {
  trigger: ReactNode;
  children: ReactNode;
  align?: 'start' | 'center' | 'end';
  className?: string;
}) {
  // The wrapper stops clicks from bubbling to clickable parents (cards, rows) —
  // React events bubble through portals, so this also covers the menu items.
  return (
    <span className="inline-flex" onClick={(e) => e.stopPropagation()} onPointerDown={(e) => e.stopPropagation()}>
      <DM.Root modal={false}>
        <DM.Trigger asChild>{trigger}</DM.Trigger>
        <DM.Portal>
          <DM.Content
            align={align}
            sideOffset={6}
            className={cn(
              'glass-strong z-[60] min-w-[190px] rounded-2xl p-1.5 data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0 data-[state=closed]:zoom-out-95 data-[state=open]:zoom-in-95',
              className,
            )}
          >
            {children}
          </DM.Content>
        </DM.Portal>
      </DM.Root>
    </span>
  );
}

export function MenuItem({
  icon,
  children,
  onSelect,
  danger,
}: {
  icon?: ReactNode;
  children: ReactNode;
  onSelect?: () => void;
  danger?: boolean;
}) {
  return (
    <DM.Item
      onSelect={onSelect}
      className={cn(
        'flex cursor-pointer select-none items-center gap-2.5 rounded-xl px-3 py-2.5 text-sm font-medium outline-none transition-colors data-[highlighted]:bg-stone-900/[0.06] dark:data-[highlighted]:bg-white/10 sm:py-2',
        danger && 'text-rose-600 dark:text-rose-400',
      )}
    >
      {icon && <span className="grid h-4 w-4 place-items-center [&>svg]:h-4 [&>svg]:w-4">{icon}</span>}
      {children}
    </DM.Item>
  );
}

export function MenuSeparator() {
  return <DM.Separator className="my-1 h-px bg-stone-200/80 dark:bg-white/10" />;
}

export function MenuLabel({ children }: { children: ReactNode }) {
  return <DM.Label className="muted px-3 py-1.5 text-[11px] font-semibold uppercase tracking-wider">{children}</DM.Label>;
}

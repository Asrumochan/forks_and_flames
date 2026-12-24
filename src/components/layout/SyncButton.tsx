import { useEffect, useRef, useState } from 'react';
import { AlertTriangle, Check, CloudOff, RefreshCw, UploadCloud, type LucideIcon } from 'lucide-react';
import { toast } from '../../lib/toast';
import { resumeUploads, useSyncStatus, type SyncPhase } from '../../lib/db';
import { useNow } from '../../lib/hooks';
import { syncNow } from '../../lib/studio';
import { cn } from '../../lib/utils';

const LOOK: Record<SyncPhase, { label: string; icon: LucideIcon; tone: string }> = {
  synced: {
    label: 'Synced',
    icon: Check,
    tone: 'bg-emerald-500/10 text-emerald-700 ring-emerald-500/25 hover:bg-emerald-500/15 dark:text-emerald-300',
  },
  syncing: {
    label: 'Syncing…',
    icon: RefreshCw,
    tone: 'bg-sky-500/10 text-sky-700 ring-sky-500/25 dark:text-sky-300',
  },
  unsaved: {
    label: 'Not saved',
    icon: AlertTriangle,
    tone: 'bg-amber-500/15 text-amber-800 ring-amber-500/30 hover:bg-amber-500/20 dark:text-amber-200',
  },
  offline: {
    label: 'Offline',
    icon: CloudOff,
    tone: 'bg-rose-500/10 text-rose-700 ring-rose-500/25 hover:bg-rose-500/15 dark:text-rose-300',
  },
};

function ago(at: number | null, now: number): string {
  if (!at) return 'not yet';
  const seconds = Math.max(0, Math.round((now - at) / 1000));
  if (seconds < 45) return 'just now';
  const minutes = Math.round(seconds / 60);
  return minutes < 60 ? `${minutes} min ago` : `${Math.round(minutes / 60)} h ago`;
}

/** Keeps "Syncing…" on screen for a moment, so a quick save reads as feedback rather than a flicker. */
function useSteadyPhase(phase: SyncPhase, minMs = 700): SyncPhase {
  const [shown, setShown] = useState(phase);
  const syncingSince = useRef(0);
  useEffect(() => {
    if (phase === 'syncing') {
      syncingSince.current = Date.now();
      setShown('syncing');
      return;
    }
    const timer = window.setTimeout(() => setShown(phase), Math.max(0, syncingSince.current + minMs - Date.now()));
    return () => window.clearTimeout(timer);
  }, [phase, minMs]);
  return shown;
}

/** The one place that shows whether everything is saved and up to date; tap it to sync now. */
export default function SyncButton() {
  const { phase, savedAt, checkedAt, error, live, pendingUploads, activeUploads } = useSyncStatus();
  const [busy, setBusy] = useState(false);
  const shown = useSteadyPhase(busy ? 'syncing' : phase);
  const now = useNow(15_000).getTime();
  // Changes all saved but files still going up (they have their own queue): say so, not "Syncing…".
  const uploadsOnly = shown === 'synced' && pendingUploads > 0;
  const look = uploadsOnly
    ? activeUploads > 0
      ? { label: `Uploading ${pendingUploads}…`, icon: UploadCloud, tone: LOOK.syncing.tone }
      : { label: 'Upload paused', icon: UploadCloud, tone: LOOK.unsaved.tone }
    : LOOK[shown];
  const Icon = look.icon;

  const details: Record<SyncPhase, string> = {
    synced: `${live ? 'Live: changes from your other devices appear instantly. ' : ''}All changes saved${savedAt ? ` (${ago(savedAt, now)})` : ''}. Last update ${ago(checkedAt, now)}. Tap to sync now.`,
    syncing: 'Saving your changes and getting the latest data…',
    unsaved: `Some changes haven't reached the server yet${error ? ` (${error})` : ''}. They're safe on this device. Tap to try again.`,
    offline: `Can't reach the server${error ? ` (${error})` : ''}, so this may not be the latest data. Your changes are safe on this device. Tap to try again.`,
  };

  const title = uploadsOnly
    ? activeUploads > 0
      ? `${pendingUploads} file${pendingUploads === 1 ? '' : 's'} uploading in the background. Your other changes are saved.`
      : 'An upload is paused and will try again shortly. Tap to retry now.'
    : details[shown];

  const run = async () => {
    if (busy) return;
    resumeUploads();
    setBusy(true);
    // Like Swad's sync button: send what's waiting, then fetch everything again from MongoDB.
    const ok = await syncNow({ full: true });
    setBusy(false);
    if (ok) toast.success("You're up to date ✅", { id: 'sync' });
    else {
      toast.error("Couldn't sync", {
        id: 'sync',
        description: useSyncStatus.getState().error ?? 'The server is unreachable. Try again in a moment.',
      });
    }
  };

  return (
    <button
      type="button"
      onClick={() => void run()}
      disabled={shown === 'syncing'}
      title={title}
      aria-label={`${look.label}. ${title}`}
      className={cn(
        'focus-ring inline-flex h-10 shrink-0 items-center gap-1.5 rounded-xl px-2.5 text-xs font-semibold ring-1 ring-inset transition-colors disabled:cursor-default sm:px-3 sm:text-sm',
        look.tone,
      )}
    >
      <span className="relative grid place-items-center">
        <Icon className={cn('h-4 w-4 shrink-0', shown === 'syncing' && 'animate-spin', uploadsOnly && activeUploads > 0 && 'animate-pulse')} />
        {live && shown === 'synced' && !uploadsOnly && (
          <span className="absolute -right-1 -top-1 flex h-2 w-2" aria-hidden>
            <span className="absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75 motion-safe:animate-ping" />
            <span className="relative inline-flex h-2 w-2 rounded-full bg-emerald-500" />
          </span>
        )}
      </span>
      <span>{look.label}</span>
    </button>
  );
}

import { toast } from 'sonner';
import { Clipboard, ExternalLink, Hash, Rocket } from 'lucide-react';
import { setContentStage } from '../../../lib/actions';
import { PLATFORM_MAP, UPLOAD_STATES } from '../../../lib/constants';
import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '../../../lib/db';
import { CAPTION_LIMITS } from '../../../lib/templates';
import type { HashtagSet, Platform, UploadInfo, UploadState } from '../../../lib/types';
import { cn, copyText, isValidUrl, nowISO } from '../../../lib/utils';
import { PlatformIcon, UploadStateChip } from '../../ui/domain';
import { DraftInput, DraftTextarea } from '../../ui/DraftField';
import { Button } from '../../ui/primitives';
import { SectionTitle, type TabProps } from '../shared';

export default function PublishTab({ item, save }: TabProps) {
  const sets = useLiveQuery(() => db.hashtags.toArray(), [], [] as HashtagSet[]);
  const caption = item.caption ?? '';

  const setUpload = (platform: Platform, changes: Partial<UploadInfo>) => {
    const uploads = item.uploads.map((u) => (u.platform === platform ? { ...u, ...changes } : u));
    void save({ uploads });
  };

  const setState = (u: UploadInfo, state: UploadState) => {
    setUpload(u.platform, { state, publishedAt: state === 'live' ? u.publishedAt ?? nowISO() : u.publishedAt });
    if (state === 'live') toast.success(`Live on ${PLATFORM_MAP[u.platform].label}! 🎉`);
  };

  const live = item.uploads.filter((u) => u.state === 'live').length;
  const allLive = item.uploads.length > 0 && live === item.uploads.length;

  return (
    <div className="space-y-9">
      <section>
        <SectionTitle emoji="🚀" title="Upload status" subtitle={`${live} of ${item.uploads.length} platforms live`} />
        <div className="space-y-3">
          {item.uploads.map((u) => (
            <div key={u.platform} className="rounded-3xl bg-white/70 p-4 ring-1 ring-stone-200/70 dark:bg-white/[0.04] dark:ring-white/10">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2.5">
                  <span className="grid h-9 w-9 place-items-center rounded-xl bg-white text-lg shadow-soft dark:bg-white/10">
                    <PlatformIcon platform={u.platform} />
                  </span>
                  <div>
                    <p className="text-sm font-bold">{PLATFORM_MAP[u.platform].label}</p>
                    <UploadStateChip state={u.state} />
                  </div>
                </div>
                <div className="flex flex-wrap gap-1">
                  {UPLOAD_STATES.map((s) => (
                    <button
                      key={s.id}
                      type="button"
                      onClick={() => setState(u, s.id)}
                      className={cn(
                        'focus-ring rounded-full px-2.5 py-1.5 text-[11px] font-semibold ring-1 ring-inset transition-all sm:py-1',
                        u.state === s.id ? cn(s.chip, 'scale-105') : 'text-stone-500 ring-stone-200 hover:bg-stone-900/5 dark:ring-white/10 dark:hover:bg-white/5',
                      )}
                    >
                      {s.label}
                    </button>
                  ))}
                </div>
              </div>
              <div className="mt-3 grid gap-2 sm:grid-cols-[1fr_auto]">
                <DraftInput
                  value={u.url ?? ''}
                  onCommit={(v) => setUpload(u.platform, { url: v.trim() || undefined })}
                  placeholder={`${PLATFORM_MAP[u.platform].label} post URL`}
                  className="py-2"
                />
                {u.state === 'scheduled' ? (
                  <input
                    type="datetime-local"
                    value={u.scheduledAt ?? ''}
                    onChange={(e) => setUpload(u.platform, { scheduledAt: e.target.value || undefined })}
                    className="input-base py-2"
                    aria-label="Scheduled time"
                  />
                ) : u.url && isValidUrl(u.url) ? (
                  <a href={u.url} target="_blank" rel="noreferrer" className="inline-flex items-center justify-center gap-1.5 rounded-xl px-3 text-sm font-semibold text-brand hover:underline">
                    Open <ExternalLink className="h-3.5 w-3.5" />
                  </a>
                ) : null}
              </div>
            </div>
          ))}
          {item.uploads.length === 0 && <p className="muted text-sm">Pick platforms in the Overview tab to track uploads.</p>}
        </div>
        {item.stage !== 'published' && (
          <Button variant="primary" className="mt-4 w-full" icon={<Rocket className="h-4 w-4" />} onClick={() => void setContentStage(item, 'published')}>
            {allLive ? 'Everything is live — mark as Published' : 'Mark as Published'}
          </Button>
        )}
      </section>

      <section>
        <SectionTitle
          emoji="💬"
          title="Caption"
          subtitle="Write once, check every platform's limit"
          action={
            <Button
              size="sm"
              variant="ghost"
              icon={<Clipboard className="h-3.5 w-3.5" />}
              onClick={async () => {
                if (await copyText(caption)) toast.success('Caption copied 📋');
              }}
            >
              Copy
            </Button>
          }
        />
        <DraftTextarea rows={8} value={caption} onCommit={(v) => void save({ caption: v || undefined })} placeholder="Hook line, story, CTA, hashtags…" />
        <div className="mt-2 flex flex-wrap gap-2">
          {item.platforms.map((p) => {
            const limit = CAPTION_LIMITS[p];
            const over = caption.length > limit;
            return (
              <span
                key={p}
                className={cn(
                  'inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 text-[11px] font-semibold',
                  over ? 'bg-rose-500/10 text-rose-700 dark:text-rose-300' : 'bg-stone-900/[0.05] text-stone-600 dark:bg-white/[0.07] dark:text-stone-300',
                )}
              >
                <PlatformIcon platform={p} />
                <span className="tabular">
                  {caption.length.toLocaleString('en-US')}/{limit.toLocaleString('en-US')}
                </span>
                {over && <span>· too long</span>}
              </span>
            );
          })}
        </div>
        {sets.length > 0 && (
          <div className="mt-4">
            <p className="label-base">Add a hashtag set</p>
            <div className="flex flex-wrap gap-2">
              {sets.map((s) => (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => void save({ caption: `${caption.trimEnd()}\n\n${s.tags.join(' ')}`.trim() })}
                  className="inline-flex items-center gap-1 rounded-full bg-brand/10 px-3 py-1.5 text-xs font-semibold ring-1 ring-brand/20 transition hover:bg-brand/20"
                >
                  <Hash className="h-3 w-3" /> {s.name} <span className="muted">({s.tags.length})</span>
                </button>
              ))}
            </div>
          </div>
        )}
      </section>
    </div>
  );
}

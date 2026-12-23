import { CheckSquare, MoreHorizontal, Trash2, ExternalLink } from 'lucide-react';
import { deleteContent, setContentStage } from '../../lib/actions';
import { EDIT_STEP_MAP, FORMAT_MAP, PLATFORM_MAP, UPLOAD_STATE_MAP } from '../../lib/constants';
import { useStages } from '../../lib/hooks';
import type { ContentItem } from '../../lib/types';
import { cn } from '../../lib/utils';
import { useUI } from '../../store/ui';
import { CategoryBadge, ContentThumb, DateChip, PlatformIcon } from '../ui/domain';
import { ProgressBar } from '../ui/motion';
import { Menu, MenuItem, MenuLabel, MenuSeparator } from '../ui/overlays';

export interface TaskCount {
  done: number;
  total: number;
}

export default function ContentCard({ item, tasks, overlay }: { item: ContentItem; tasks?: TaskCount; overlay?: boolean }) {
  const openContent = useUI((s) => s.openContent);
  const stages = useStages();
  const live = item.uploads.filter((u) => u.state === 'live').length;
  const showUploads = item.stage === 'ready' || item.stage === 'published';

  return (
    <div
      onClick={() => !overlay && openContent(item.id)}
      className={cn(
        'group cursor-grab select-none rounded-2xl bg-white/90 p-3.5 shadow-soft ring-1 ring-stone-200/70 transition-all duration-200 hover:-translate-y-0.5 hover:shadow-lift active:cursor-grabbing dark:bg-espresso-800/90 dark:shadow-none dark:ring-white/[0.07] dark:hover:ring-white/15',
        overlay && 'rotate-[2.5deg] scale-[1.03] shadow-lift ring-2 ring-brand/40',
      )}
    >
      <div className="flex items-start gap-3">
        <ContentThumb emoji={item.emoji} coverUrl={item.coverUrl} category={item.category} size="sm" />
        <p className="line-clamp-2 flex-1 text-sm font-semibold leading-snug">{item.title}</p>
        {!overlay && (
          <Menu
            trigger={
              <button
                type="button"
                aria-label="Card actions"
                className="reveal-on-hover -mr-1 -mt-1 rounded-lg p-2 text-stone-400 transition hover:bg-stone-900/5 hover:text-stone-700 dark:hover:bg-white/10 sm:p-1"
              >
                <MoreHorizontal className="h-4 w-4" />
              </button>
            }
          >
            <MenuItem icon={<ExternalLink />} onSelect={() => openContent(item.id)}>
              Open details
            </MenuItem>
            <MenuSeparator />
            <MenuLabel>Move to</MenuLabel>
            {stages.filter((s) => s.id !== item.stage).map((s) => (
              <MenuItem key={s.id} icon={<span>{s.emoji}</span>} onSelect={() => void setContentStage(item, s.id)}>
                {s.label}
              </MenuItem>
            ))}
            <MenuSeparator />
            <MenuItem icon={<Trash2 />} danger onSelect={() => void deleteContent(item)}>
              Delete
            </MenuItem>
          </Menu>
        )}
      </div>

      <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
        <CategoryBadge category={item.category} />
        <span className="text-[11px] font-semibold text-stone-500 dark:text-stone-400">{FORMAT_MAP[item.format].label}</span>
        {item.priority === 'high' && (
          <span className="rounded-full bg-rose-500/10 px-1.5 py-0.5 text-[10px] font-bold uppercase text-rose-700 dark:text-rose-300">High</span>
        )}
      </div>

      {item.stage === 'edit' && (
        <div className="mt-3">
          <div className="mb-1 flex justify-between text-[11px] font-semibold text-stone-500 dark:text-stone-400">
            <span>
              {EDIT_STEP_MAP[item.editing.step].emoji} {EDIT_STEP_MAP[item.editing.step].label}
            </span>
            <span className="tabular">{item.editing.progress}%</span>
          </div>
          <ProgressBar value={item.editing.progress} className="h-1.5" label="Editing progress" />
        </div>
      )}

      {showUploads && item.uploads.length > 0 && (
        <div className="mt-3 flex items-center gap-1.5">
          {item.uploads.map((u) => (
            <span
              key={u.platform}
              title={`${PLATFORM_MAP[u.platform].label}: ${UPLOAD_STATE_MAP[u.state].label}`}
              className="relative grid h-6 w-6 place-items-center rounded-full bg-stone-900/[0.04] text-[11px] dark:bg-white/[0.06]"
            >
              <PlatformIcon platform={u.platform} />
              <span className={cn('absolute -bottom-0.5 -right-0.5 h-2 w-2 rounded-full ring-2 ring-white dark:ring-espresso-800', UPLOAD_STATE_MAP[u.state].dot)} />
            </span>
          ))}
          <span className="ml-1 text-[11px] font-semibold text-stone-500 dark:text-stone-400">
            {live}/{item.uploads.length} live
          </span>
        </div>
      )}

      <div className="mt-3 flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5">
          {item.stage !== 'published' && <DateChip date={item.publishDate ?? item.shootDate} prefix={item.publishDate ? undefined : 'Shoot'} />}
          {tasks && tasks.total > 0 && (
            <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-stone-500 dark:text-stone-400">
              <CheckSquare className="h-3 w-3" />
              {tasks.done}/{tasks.total}
            </span>
          )}
        </div>
        <div className="flex -space-x-1">
          {item.platforms.slice(0, 4).map((p) => (
            <span key={p} className="grid h-5 w-5 place-items-center rounded-full bg-white text-[10px] ring-2 ring-white dark:bg-espresso-700 dark:ring-espresso-800">
              <PlatformIcon platform={p} />
            </span>
          ))}
        </div>
      </div>
    </div>
  );
}

import { useRef } from 'react';
import { useLiveQuery } from '../../lib/live';
import { motion } from 'framer-motion';
import { Copy, Loader2, MoreHorizontal, Trash2, X } from 'lucide-react';
import { createContent, deleteContent, setContentStage, updateContent, videoProgress } from '../../lib/actions';
import { CATEGORY_MAP, CONTENT_EMOJIS } from '../../lib/constants';
import { db } from '../../lib/db';
import { useStages } from '../../lib/hooks';
import type { ContentItem, Task } from '../../lib/types';
import { actorAlias, cn, timeAgo } from '../../lib/utils';
import { useUI } from '../../store/ui';
import { PriorityBadge, StagePill } from '../ui/domain';
import { DraftInput } from '../ui/DraftField';
import { ProgressBar } from '../ui/motion';
import { Drawer, Menu, MenuItem, MenuSeparator } from '../ui/overlays';
import { Button } from '../ui/primitives';
import {
  AudioSection,
  CaptionSection,
  DetailsSection,
  IngredientsSection,
  InspirationSection,
  NotesSection,
  PlatformsSection,
  RecipeSection,
  ScriptSection,
  ShotsSection,
  TitleIdeasSection,
  TodoSection,
} from './VideoSections';

const coverThumb = (url?: string) =>
  url && url.includes('res.cloudinary.com/') && url.includes('/image/upload/')
    ? url.replace('/image/upload/', '/image/upload/c_fill,w_1400,h_700,q_auto,f_auto/')
    : url;

export default function ContentDrawer() {
  const id = useUI((s) => s.contentId);
  const close = useUI((s) => s.closeContent);
  const item = useLiveQuery(() => (id ? db.contents.get(id) : undefined), [id]);
  // Keep showing the last item while the drawer animates out.
  const last = useRef<ContentItem>();
  if (item) last.current = item;
  const shown = item ?? (last.current && (!id || last.current.id === id) ? last.current : undefined);

  return (
    <Drawer open={!!id} onOpenChange={(o) => !o && close()} title={shown?.title ?? 'Content details'} hideTitle>
      {shown ? (
        <ContentDetail key={shown.id} item={shown} onClose={close} />
      ) : (
        <div className="grid flex-1 place-items-center">
          <Loader2 className="h-6 w-6 animate-spin text-brand" />
        </div>
      )}
    </Drawer>
  );
}

function StageStepper({ item }: { item: ContentItem }) {
  const stages = useStages();
  const idx = stages.findIndex((s) => s.id === item.stage);
  return (
    <div className="relative mt-6">
      <div className="absolute left-[18px] right-[18px] top-[17px] h-[3px] rounded-full bg-white/60 dark:bg-white/10">
        <motion.div
          className="h-full rounded-full bg-stone-900/75 dark:bg-white/80"
          initial={false}
          animate={{ width: `${(Math.max(0, idx) / Math.max(1, stages.length - 1)) * 100}%` }}
          transition={{ type: 'spring', stiffness: 160, damping: 22 }}
        />
      </div>
      <div className="relative flex items-start justify-between">
        {stages.map((s, i) => {
          const active = i === idx;
          return (
            <button
              key={s.id}
              type="button"
              onClick={() => void setContentStage(item, s.id)}
              title={`Move to ${s.label}`}
              className="focus-ring group flex w-9 flex-col items-center gap-1.5 rounded-full"
            >
              <motion.span
                animate={{ scale: active ? 1.18 : 1 }}
                transition={{ type: 'spring', stiffness: 400, damping: 20 }}
                className={cn(
                  'grid h-9 w-9 place-items-center rounded-full text-base shadow-sm ring-2 transition-all group-hover:scale-110',
                  i <= idx
                    ? 'bg-white ring-white dark:bg-espresso-700 dark:ring-espresso-600'
                    : 'bg-white/45 opacity-70 ring-transparent grayscale dark:bg-white/10',
                )}
              >
                {s.emoji}
              </motion.span>
              <span
                className={cn(
                  'whitespace-nowrap text-[10px] font-bold uppercase tracking-wide',
                  active ? 'text-stone-900 dark:text-white' : 'hidden text-stone-700/60 dark:text-stone-400 sm:block',
                )}
              >
                {s.label}
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}

function ContentDetail({ item, onClose }: { item: ContentItem; onClose: () => void }) {
  const save = (changes: Partial<ContentItem>) => updateContent(item.id, changes);
  const tasks = useLiveQuery(() => db.tasks.where('contentId').equals(item.id).toArray(), [item.id], [] as Task[]);
  const progress = videoProgress(item, tasks);
  const bg = coverThumb(item.coverUrl);

  const duplicate = async () => {
    const { id: _id, createdAt: _c, updatedAt: _u, publishedAt: _p, ...rest } = item;
    await createContent(
      {
        ...rest,
        title: `${item.title} (copy)`,
        stage: 'idea',
        order: Date.now(),
        uploads: rest.platforms.map((p) => ({ platform: p, state: 'none' as const })),
        editing: { step: 'not-started', progress: 0 },
        recipe: rest.recipe ? { ...rest.recipe, have: [] } : undefined,
        shots: rest.shots.map((s) => ({ ...s, done: false })),
      },
      { starterTodos: true },
    );
  };

  return (
    <div className="flex h-full min-h-0 flex-col">
      {/* Header */}
      <div className={cn('relative shrink-0 overflow-hidden bg-gradient-to-br px-5 pb-5 pt-5 sm:rounded-tl-[2rem] sm:px-7', CATEGORY_MAP[item.category].gradient)}>
        {bg ? (
          <>
            <img src={bg} alt="" className="pointer-events-none absolute inset-0 h-full w-full object-cover opacity-35" />
            <div className="pointer-events-none absolute inset-0 bg-white/55 dark:bg-espresso-950/45" />
          </>
        ) : (
          <div aria-hidden className="pointer-events-none absolute -right-6 -top-10 rotate-12 select-none text-[150px] opacity-20">
            {item.emoji}
          </div>
        )}
        <div className="relative flex items-start gap-4">
          <Menu
            align="start"
            trigger={
              <button
                type="button"
                title="Change emoji"
                className="grid h-14 w-14 shrink-0 place-items-center overflow-hidden rounded-3xl bg-white/80 text-3xl shadow-soft transition hover:scale-105 hover:rotate-[-4deg] dark:bg-white/10 sm:h-16 sm:w-16 sm:text-4xl"
              >
                {item.coverUrl ? <img src={coverThumb(item.coverUrl)} alt="" className="h-full w-full object-cover" /> : item.emoji}
              </button>
            }
          >
            <div className="grid grid-cols-5 gap-1 p-1">
              {CONTENT_EMOJIS.map((e) => (
                <button
                  key={e}
                  type="button"
                  onClick={() => void save({ emoji: e })}
                  className="grid h-10 w-10 place-items-center rounded-lg text-xl transition hover:scale-110 hover:bg-stone-900/5 dark:hover:bg-white/10"
                >
                  {e}
                </button>
              ))}
            </div>
          </Menu>
          <div className="min-w-0 flex-1">
            <div className="mb-1.5 flex flex-wrap gap-1.5">
              <StagePill stage={item.stage} className="bg-white/70 dark:bg-white/10" />
              <PriorityBadge priority={item.priority} className="bg-white/70 dark:bg-white/10" />
            </div>
            <DraftInput
              bare
              value={item.title}
              onCommit={(title) => void save({ title: title.trim() || 'Untitled video' })}
              aria-label="Title"
              className="w-full bg-transparent font-display text-2xl font-semibold leading-tight tracking-tight text-stone-900 outline-none placeholder:text-stone-500 dark:text-white sm:text-[28px]"
            />
            <p className="mt-1 text-xs text-stone-700/80 dark:text-stone-300/80">
              Updated {timeAgo(item.updatedAt)}
              {item.updatedBy ? ` by ${actorAlias(item.updatedBy)}` : ''}
            </p>
          </div>
          <div className="flex shrink-0 items-center gap-1">
            <Menu
              trigger={
                <Button variant="ghost" size="icon-sm" aria-label="More actions" className="bg-white/50 dark:bg-white/10">
                  <MoreHorizontal className="h-4 w-4" />
                </Button>
              }
            >
              <MenuItem icon={<Copy />} onSelect={() => void duplicate()}>
                Duplicate
              </MenuItem>
              <MenuSeparator />
              <MenuItem icon={<Trash2 />} danger onSelect={() => void deleteContent(item)}>
                Delete
              </MenuItem>
            </Menu>
            <Button variant="ghost" size="icon-sm" onClick={onClose} aria-label="Close" className="bg-white/50 dark:bg-white/10">
              <X className="h-4 w-4" />
            </Button>
          </div>
        </div>
        {progress.total > 0 && (
          <div className="relative mt-4 flex items-center gap-3">
            <ProgressBar value={(progress.done / progress.total) * 100} className="h-2 bg-white/50 dark:bg-white/10" label="Video progress" />
            <span className="tabular shrink-0 text-xs font-bold text-stone-800 dark:text-stone-100">
              {progress.done}/{progress.total} done
            </span>
          </div>
        )}
        <StageStepper item={item} />
      </div>

      {/* One page of sections */}
      <div className="scrollbar-thin min-h-0 flex-1 space-y-3 overflow-y-auto px-4 py-5 sm:px-7">
        <DetailsSection item={item} save={save} />
        <TodoSection item={item} tasks={tasks} />
        <InspirationSection item={item} save={save} />
        <IngredientsSection item={item} save={save} />
        <RecipeSection item={item} save={save} />
        <TitleIdeasSection item={item} save={save} />
        <CaptionSection item={item} save={save} />
        <AudioSection item={item} save={save} />
        <ShotsSection item={item} save={save} />
        <PlatformsSection item={item} save={save} />
        <ScriptSection item={item} />
        <NotesSection item={item} save={save} />
      </div>
    </div>
  );
}
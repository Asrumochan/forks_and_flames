import { useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { AnimatePresence, motion } from 'framer-motion';
import { Camera, ChevronRight, Loader2, Plus } from 'lucide-react';
import { ContentThumb, DateChip, StagePill } from '../components/ui/domain';
import { AnimatedCheck, EmptyState, ProgressBar, Segmented } from '../components/ui/motion';
import { Button, Card } from '../components/ui/primitives';
import { toggleTask, updateContent, videoProgress } from '../lib/actions';
import { uploadFile } from '../lib/api';
import { uploadProblem } from '../lib/config';
import { useContents, useSettings, useStages, useTasks } from '../lib/hooks';
import { toast } from '../lib/toast';
import type { ContentItem, Task } from '../lib/types';
import { cn, greeting, todayStr } from '../lib/utils';
import { useUI } from '../store/ui';

type Filter = 'active' | 'done' | 'all';
/** Position of each stage id in the pipeline (stages can be reordered). */
type StageOrder = Map<string, number>;
const coverThumb = (url?: string) =>
  url && url.includes('res.cloudinary.com/') && url.includes('/image/upload/')
    ? url.replace('/image/upload/', '/image/upload/c_fill,w_1000,h_600,q_auto,f_auto/')
    : url;

/** The date that matters next: the shoot date until it's shot, then the publish date. */
function nextDate(item: ContentItem, order: StageOrder): { date?: string; label: string } {
  const beforeShoot = (order.get(item.stage) ?? 0) <= (order.get('shoot') ?? 2);
  if (beforeShoot && item.shootDate) return { date: item.shootDate, label: 'Shoot' };
  return { date: item.publishDate, label: 'Upload' };
}

function VideoRow({ item, tasks, order }: { item: ContentItem; tasks: Task[]; order: StageOrder }) {
  const openContent = useUI((s) => s.openContent);
  const [uploading, setUploading] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const { done, total } = videoProgress(item, tasks);
  const uploaded = item.stage === 'published';
  const next = tasks.filter((t) => !t.done).sort((a, b) => a.order - b.order)[0];
  const date = nextDate(item, order);
  const longTitle = item.title.length > 32;
  const bg = coverThumb(item.coverUrl);
  const onPickCover = async (file?: File) => {
    if (!file) return;
    const problem = uploadProblem(file);
    if (problem) {
      toast.error('That photo is too big', { description: problem });
      return;
    }
    setUploading(true);
    const toastId = toast.loading('Uploading video icon…');
    try {
      const { url } = await uploadFile(`cover-${item.id}`, file, file.name);
      await updateContent(item.id, { coverUrl: url });
      toast.success('Video icon updated', { id: toastId });
    } catch (err) {
      toast.error("Couldn't upload video icon", { id: toastId, description: (err as Error).message });
    } finally {
      setUploading(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  return (
    <motion.li layout initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }}>
      <div
        className="relative flex w-full items-center gap-3 overflow-hidden rounded-3xl bg-white/70 p-3 text-left ring-1 ring-stone-200/70 transition hover:bg-white active:scale-[0.99] dark:bg-white/[0.04] dark:ring-white/10 dark:hover:bg-white/[0.07] sm:p-4"
      >
        {!!bg && (
          <>
            <img src={bg} alt="" className="pointer-events-none absolute inset-0 h-full w-full object-cover opacity-[0.18] dark:opacity-[0.22]" />
            <div className="pointer-events-none absolute inset-0 bg-white/60 dark:bg-espresso-950/45" />
          </>
        )}
        <button type="button" onClick={() => openContent(item.id)} className="relative z-10 flex min-w-0 flex-1 items-center gap-3 text-left">
          <ContentThumb emoji={item.emoji} coverUrl={item.coverUrl} category={item.category} />
          <div className="min-w-0 flex-1">
            {longTitle ? (
              <div className="title-marquee-wrap">
                <div className={cn('title-marquee font-semibold', uploaded && 'text-stone-500 dark:text-stone-400')}>
                  <span>{item.title}</span>
                  <span aria-hidden>{item.title}</span>
                </div>
              </div>
            ) : (
              <p className={cn('truncate font-semibold', uploaded && 'text-stone-500 dark:text-stone-400')}>{item.title}</p>
            )}
            <div className="mt-1 flex flex-wrap items-center gap-1.5">
              <StagePill stage={item.stage} />
              {!uploaded && <DateChip date={date.date} prefix={date.label} />}
            </div>
            {total > 0 && (
              <div className="mt-2 flex items-center gap-2">
                <ProgressBar value={(done / total) * 100} className="h-1.5" label={`${item.title}: ${done} of ${total} done`} />
                <span className="tabular shrink-0 text-[11px] font-semibold text-stone-500">
                  {done}/{total}
                </span>
              </div>
            )}
            {!uploaded && next && <p className="muted mt-1.5 truncate text-xs">Next: {next.title}</p>}
          </div>
        </button>
        <div className="relative z-10 flex items-center gap-1">
          <button
            type="button"
            className="focus-ring grid h-8 w-8 place-items-center rounded-lg text-stone-500 transition hover:bg-stone-900/5 hover:text-brand dark:text-stone-300 dark:hover:bg-white/10"
            onClick={() => fileInputRef.current?.click()}
            aria-label={`Pick icon for ${item.title}`}
            title="Pick icon"
            disabled={uploading}
          >
            {uploading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Camera className="h-4 w-4" />}
          </button>
          <input ref={fileInputRef} type="file" accept="image/*" className="hidden" onChange={(e) => void onPickCover(e.target.files?.[0])} />
          <ChevronRight className="h-4 w-4 shrink-0 text-stone-400" />
        </div>
      </div>
    </motion.li>
  );
}

export default function Dashboard() {
  const settings = useSettings();
  const contents = useContents();
  const tasks = useTasks();
  const stages = useStages();
  const order = useMemo<StageOrder>(() => new Map(stages.map((s, i) => [s.id, i])), [stages]);
  const openQuickAdd = useUI((s) => s.openQuickAdd);
  const [filter, setFilter] = useState<Filter>('active');
  const today = todayStr();

  const videoById = useMemo(() => new Map(contents.map((c) => [c.id, c])), [contents]);
  const tasksByVideo = useMemo(() => {
    const map = new Map<string, Task[]>();
    for (const t of tasks) if (t.contentId) map.set(t.contentId, [...(map.get(t.contentId) ?? []), t]);
    return map;
  }, [tasks]);

  const dueToday = tasks
    .filter((t) => !t.done && t.dueDate && t.dueDate <= today)
    .sort((a, b) => (a.dueDate ?? '').localeCompare(b.dueDate ?? '') || a.order - b.order);

  const { active, uploaded } = useMemo(() => {
    const byNext = (a: ContentItem, b: ContentItem) =>
      (nextDate(a, order).date ?? '9999').localeCompare(nextDate(b, order).date ?? '9999') || b.updatedAt.localeCompare(a.updatedAt);
    const byUpload = (a: ContentItem, b: ContentItem) => (b.publishedAt ?? b.publishDate ?? '').localeCompare(a.publishedAt ?? a.publishDate ?? '');
    return {
      active: contents.filter((c) => c.stage !== 'published').sort(byNext),
      uploaded: contents.filter((c) => c.stage === 'published').sort(byUpload),
    };
  }, [contents, order]);
  const list = filter === 'active' ? active : filter === 'done' ? uploaded : [...active, ...uploaded];

  const newVideo = () => openQuickAdd('content');

  return (
    <div className="mx-auto max-w-3xl space-y-5">
      <header className="flex items-end justify-between gap-3">
        <div className="min-w-0">
          <p className="muted truncate text-sm">
            {greeting()}, {settings.creatorName}
          </p>
          <h1 className="font-display text-3xl font-semibold tracking-tight sm:text-4xl">My videos</h1>
          <p className="muted mt-1 text-sm">
            {active.length} in progress · {uploaded.length} uploaded
          </p>
        </div>
        <Button variant="primary" icon={<Plus className="h-4 w-4" />} onClick={newVideo} className="shrink-0">
          New video
        </Button>
      </header>

      {dueToday.length > 0 && (
        <Card className="p-4">
          <p className="text-sm font-bold">
            ⏰ Due today <span className="muted font-semibold">· {dueToday.length}</span>
          </p>
          <ul className="mt-2 space-y-0.5">
            <AnimatePresence initial={false}>
              {dueToday.slice(0, 6).map((t) => {
                const video = t.contentId ? videoById.get(t.contentId) : undefined;
                return (
                  <motion.li key={t.id} layout exit={{ opacity: 0, x: 30 }} className="flex items-center gap-3 rounded-xl px-1 py-1.5">
                    <AnimatedCheck checked={t.done} label={t.title} onToggle={(el) => void toggleTask(t, el)} />
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-medium">{t.title}</p>
                      {video && (
                        <p className="muted truncate text-xs">
                          {video.emoji} {video.title}
                        </p>
                      )}
                    </div>
                    <DateChip date={t.dueDate} />
                  </motion.li>
                );
              })}
            </AnimatePresence>
          </ul>
          {dueToday.length > 6 && (
            <Link to="/tasks" className="mt-2 inline-block text-xs font-semibold text-brand hover:underline">
              See all {dueToday.length} →
            </Link>
          )}
        </Card>
      )}

      <div className="scrollbar-none overflow-x-auto">
        <Segmented<Filter>
          layoutId="video-filter"
          value={filter}
          onChange={setFilter}
          options={[
            { value: 'active', label: `In progress · ${active.length}` },
            { value: 'done', label: `Uploaded · ${uploaded.length}` },
            { value: 'all', label: 'All' },
          ]}
        />
      </div>

      <ul className="space-y-2.5">
        <AnimatePresence initial={false}>
          {list.map((item) => (
            <VideoRow key={item.id} item={item} tasks={tasksByVideo.get(item.id) ?? []} order={order} />
          ))}
        </AnimatePresence>
      </ul>
      {list.length === 0 && (
        <EmptyState
          emoji="🍳"
          title={filter === 'done' ? 'Nothing uploaded yet' : 'No videos yet'}
          description="Add a video to plan its ingredients, title, caption, audio and to-dos in one place."
          action={
            <Button variant="primary" icon={<Plus className="h-4 w-4" />} onClick={newVideo}>
              New video
            </Button>
          }
        />
      )}
    </div>
  );
}

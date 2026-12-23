import { useRef, useState, type ReactNode } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { AnimatePresence, motion } from 'framer-motion';
import { BarChart3, ChefHat, Copy, FileText, Info, Loader2, MoreHorizontal, Package, Send, Trash2, X } from 'lucide-react';
import { createContent, deleteContent, setContentStage, updateContent } from '../../lib/actions';
import { CATEGORY_MAP, CONTENT_EMOJIS, STAGES, STAGE_IDS } from '../../lib/constants';
import { db } from '../../lib/db';
import type { ContentItem } from '../../lib/types';
import { cn, timeAgo } from '../../lib/utils';
import { useUI } from '../../store/ui';
import { CategoryBadge, PriorityBadge, StagePill } from '../ui/domain';
import { DraftInput } from '../ui/DraftField';
import { Segmented } from '../ui/motion';
import { Drawer, Menu, MenuItem, MenuSeparator } from '../ui/overlays';
import { Button } from '../ui/primitives';
import AssetsTab from './tabs/AssetsTab';
import OverviewTab from './tabs/OverviewTab';
import ProductionTab from './tabs/ProductionTab';
import PublishTab from './tabs/PublishTab';
import RecipeTab from './tabs/RecipeTab';
import ScriptTab from './tabs/ScriptTab';
import StatsTab from './tabs/StatsTab';

type TabId = 'overview' | 'production' | 'script' | 'assets' | 'recipe' | 'publish' | 'stats';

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
  const idx = STAGE_IDS.indexOf(item.stage);
  return (
    <div className="relative mt-6">
      <div className="absolute left-[18px] right-[18px] top-[17px] h-[3px] rounded-full bg-white/60 dark:bg-white/10">
        <motion.div
          className="h-full rounded-full bg-stone-900/75 dark:bg-white/80"
          initial={false}
          animate={{ width: `${(idx / (STAGES.length - 1)) * 100}%` }}
          transition={{ type: 'spring', stiffness: 160, damping: 22 }}
        />
      </div>
      <div className="relative flex items-start justify-between">
        {STAGES.map((s, i) => {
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
  const [tab, setTab] = useState<TabId>('overview');
  const save = (changes: Partial<ContentItem>) => updateContent(item.id, changes);
  const hasRecipe = item.category === 'cooking' || item.category === 'foodtour';

  const duplicate = async () => {
    const { id: _id, createdAt: _c, updatedAt: _u, publishedAt: _p, ...rest } = item;
    await createContent({
      ...rest,
      title: `${item.title} (copy)`,
      stage: 'idea',
      order: Date.now(),
      uploads: rest.platforms.map((p) => ({ platform: p, state: 'none' as const })),
      editing: { step: 'not-started', progress: 0 },
    });
  };

  const tabs: { value: TabId; label: string; icon: ReactNode }[] = [
    { value: 'overview', label: 'Overview', icon: <Info className="h-3.5 w-3.5" /> },
    { value: 'production', label: 'Production', icon: <span className="text-xs">🎬</span> },
    { value: 'script', label: 'Script', icon: <FileText className="h-3.5 w-3.5" /> },
    { value: 'assets', label: 'Audio & media', icon: <Package className="h-3.5 w-3.5" /> },
    ...(hasRecipe ? [{ value: 'recipe' as const, label: 'Recipe', icon: <ChefHat className="h-3.5 w-3.5" /> }] : []),
    { value: 'publish', label: 'Publish', icon: <Send className="h-3.5 w-3.5" /> },
    { value: 'stats', label: 'Stats', icon: <BarChart3 className="h-3.5 w-3.5" /> },
  ];

  return (
    <div className="flex h-full min-h-0 flex-col">
      {/* Header */}
      <div className={cn('relative shrink-0 overflow-hidden bg-gradient-to-br px-5 pb-5 pt-5 sm:rounded-tl-[2rem] sm:px-7', CATEGORY_MAP[item.category].gradient)}>
        <div aria-hidden className="pointer-events-none absolute -right-6 -top-10 rotate-12 select-none text-[150px] opacity-20">
          {item.emoji}
        </div>
        <div className="relative flex items-start gap-4">
          <Menu
            align="start"
            trigger={
              <button
                type="button"
                title="Change emoji"
                className="grid h-16 w-16 shrink-0 place-items-center rounded-3xl bg-white/80 text-4xl shadow-soft transition hover:scale-105 hover:rotate-[-4deg] dark:bg-white/10"
              >
                {item.emoji}
              </button>
            }
          >
            <div className="grid grid-cols-5 gap-1 p-1">
              {CONTENT_EMOJIS.map((e) => (
                <button
                  key={e}
                  type="button"
                  onClick={() => void save({ emoji: e })}
                  className="grid h-9 w-9 place-items-center rounded-lg text-xl transition hover:scale-110 hover:bg-stone-900/5 dark:hover:bg-white/10"
                >
                  {e}
                </button>
              ))}
            </div>
          </Menu>
          <div className="min-w-0 flex-1">
            <div className="mb-1.5 flex flex-wrap gap-1.5">
              <CategoryBadge category={item.category} className="bg-white/70 dark:bg-white/10" />
              <StagePill stage={item.stage} className="bg-white/70 dark:bg-white/10" />
              <PriorityBadge priority={item.priority} className="bg-white/70 dark:bg-white/10" />
            </div>
            <DraftInput
              bare
              value={item.title}
              onCommit={(title) => void save({ title: title.trim() || 'Untitled content' })}
              aria-label="Title"
              className="w-full bg-transparent font-display text-2xl font-semibold leading-tight tracking-tight text-stone-900 outline-none placeholder:text-stone-500 dark:text-white sm:text-[28px]"
            />
            <p className="mt-1 text-xs text-stone-700/80 dark:text-stone-300/80">
              Created {timeAgo(item.createdAt)} · updated {timeAgo(item.updatedAt)}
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
        <StageStepper item={item} />
      </div>

      {/* Tabs */}
      <div className="hairline scrollbar-none shrink-0 overflow-x-auto border-b px-4 py-2.5 sm:px-6">
        <Segmented<TabId> size="sm" layoutId="drawer-tab" value={tab} onChange={setTab} options={tabs} />
      </div>

      <div className="scrollbar-thin min-h-0 flex-1 overflow-y-auto px-5 py-6 sm:px-7">
        <AnimatePresence mode="wait" initial={false}>
          <motion.div
            key={tab}
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -6 }}
            transition={{ duration: 0.18 }}
          >
            {tab === 'overview' && <OverviewTab item={item} save={save} />}
            {tab === 'production' && <ProductionTab item={item} save={save} />}
            {tab === 'script' && <ScriptTab item={item} save={save} />}
            {tab === 'assets' && <AssetsTab item={item} save={save} />}
            {tab === 'recipe' && hasRecipe && <RecipeTab item={item} save={save} />}
            {tab === 'publish' && <PublishTab item={item} save={save} />}
            {tab === 'stats' && <StatsTab item={item} save={save} />}
          </motion.div>
        </AnimatePresence>
      </div>
    </div>
  );
}

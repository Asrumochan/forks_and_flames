import { useMemo, useState, type FormEvent } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { AnimatePresence, motion } from 'framer-motion';
import { ArrowRight, Copy, Dices, ExternalLink, Flame, Hash, Plus, RefreshCw, Save, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { EmptyState, PageHeader, Segmented } from '../components/ui/motion';
import { Modal } from '../components/ui/overlays';
import { Badge, Button, Card, CardHeader, Chip, Field, Input, Select, Textarea } from '../components/ui/primitives';
import { deleteWithUndo, promoteIdea } from '../lib/actions';
import { CATEGORIES, CATEGORY_MAP, STICKY_COLORS } from '../lib/constants';
import { db, patchRow } from '../lib/db';
import { useIdeas } from '../lib/hooks';
import { generateHooks } from '../lib/templates';
import type { Category, HashtagSet, Idea } from '../lib/types';
import { cn, copyText, hostname, isValidUrl, nowISO, pick, timeAgo, uid } from '../lib/utils';

function Heat({ value, onChange, size = 'sm' }: { value: number; onChange?: (n: number) => void; size?: 'sm' | 'md' }) {
  return (
    <div className="flex items-center gap-0.5" aria-label={`Excitement ${value} of 5`}>
      {[1, 2, 3, 4, 5].map((n) => (
        <button
          key={n}
          type="button"
          disabled={!onChange}
          onClick={(e) => {
            e.stopPropagation();
            onChange?.(n);
          }}
          className={cn('transition-transform', onChange && 'hover:scale-125')}
          aria-label={`${n} of 5`}
        >
          <Flame className={cn(size === 'sm' ? 'h-3.5 w-3.5' : 'h-6 w-6', n <= value ? 'fill-orange-400 text-orange-500' : 'text-current opacity-25')} />
        </button>
      ))}
    </div>
  );
}

function StickyNote({ idea, index, highlight }: { idea: Idea; index: number; highlight?: boolean }) {
  const rot = ['-rotate-[1.5deg]', 'rotate-1', '-rotate-[0.5deg]', 'rotate-[1.8deg]'][index % 4];
  return (
    <motion.div
      layout
      initial={{ opacity: 0, scale: 0.85, y: 20 }}
      animate={{ opacity: 1, scale: highlight ? 1.06 : 1, y: 0 }}
      exit={{ opacity: 0, scale: 0.8 }}
      transition={{ type: 'spring', stiffness: 260, damping: 22 }}
      className={cn(
        'group relative mb-4 break-inside-avoid rounded-2xl p-5 shadow-soft transition-transform duration-300 hover:z-10 hover:rotate-0 hover:shadow-lift',
        STICKY_COLORS[idea.color] ?? STICKY_COLORS.amber,
        rot,
        highlight && 'ring-4 ring-brand',
        idea.promoted && 'opacity-60',
      )}
    >
      <span aria-hidden className="absolute -top-2 left-1/2 h-4 w-14 -translate-x-1/2 rounded-sm bg-white/60 shadow-sm dark:bg-white/20" />
      <div className="mb-2 flex items-center justify-between gap-2">
        <span className="text-xs font-bold uppercase tracking-wider opacity-70">
          {CATEGORY_MAP[idea.category].emoji} {CATEGORY_MAP[idea.category].label}
        </span>
        <Heat value={idea.heat} onChange={(heat) => void patchRow(db.ideas, idea.id, { heat })} />
      </div>
      <p className="font-hand text-[26px] leading-[1.15]">{idea.text}</p>
      {idea.url && isValidUrl(idea.url) && (
        <a href={idea.url} target="_blank" rel="noreferrer" className="mt-2 inline-flex items-center gap-1 text-xs font-semibold underline-offset-2 hover:underline">
          <ExternalLink className="h-3 w-3" /> {hostname(idea.url)}
        </a>
      )}
      {idea.tags.length > 0 && (
        <div className="mt-2 flex flex-wrap gap-1">
          {idea.tags.map((t) => (
            <span key={t} className="rounded-full bg-black/5 px-2 py-0.5 text-[10px] font-semibold dark:bg-white/10">
              #{t}
            </span>
          ))}
        </div>
      )}
      <div className="mt-4 flex items-center justify-between">
        <span className="text-[11px] opacity-60">{idea.promoted ? '✅ In pipeline' : timeAgo(idea.createdAt)}</span>
        <div className="flex gap-1 opacity-0 transition group-hover:opacity-100 focus-within:opacity-100">
          {!idea.promoted && (
            <button
              type="button"
              onClick={() => void promoteIdea(idea)}
              className="inline-flex items-center gap-1 rounded-full bg-black/80 px-2.5 py-1 text-[11px] font-semibold text-white transition hover:bg-black dark:bg-white dark:text-black"
            >
              Pipeline <ArrowRight className="h-3 w-3" />
            </button>
          )}
          <button
            type="button"
            aria-label="Delete idea"
            onClick={() => void deleteWithUndo(db.ideas, idea, 'idea')}
            className="grid h-6 w-6 place-items-center rounded-full bg-black/10 transition hover:bg-rose-500 hover:text-white dark:bg-white/10"
          >
            <Trash2 className="h-3 w-3" />
          </button>
        </div>
      </div>
    </motion.div>
  );
}

function HashtagSets() {
  const sets = useLiveQuery(() => db.hashtags.toArray(), [], [] as HashtagSet[]);
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<HashtagSet | null>(null);
  const [name, setName] = useState('');
  const [category, setCategory] = useState<Category>('cooking');
  const [tags, setTags] = useState('');

  const startNew = () => {
    setEditing(null);
    setName('');
    setCategory('cooking');
    setTags('');
    setOpen(true);
  };
  const startEdit = (s: HashtagSet) => {
    setEditing(s);
    setName(s.name);
    setCategory(s.category);
    setTags(s.tags.join(' '));
    setOpen(true);
  };
  const parsedTags = tags
    .split(/[\s,]+/)
    .map((t) => t.trim())
    .filter(Boolean)
    .map((t) => (t.startsWith('#') ? t : `#${t}`));

  const save = async (e: FormEvent) => {
    e.preventDefault();
    if (!name.trim() || !parsedTags.length) {
      toast.error('Add a name and at least one hashtag');
      return;
    }
    const row: HashtagSet = { id: editing?.id ?? uid(), name: name.trim(), category, tags: Array.from(new Set(parsedTags)), createdAt: editing?.createdAt ?? nowISO() };
    await db.hashtags.put(row);
    setOpen(false);
    toast.success('Hashtag set saved #️⃣');
  };

  return (
    <Card className="pb-5">
      <CardHeader
        title="Hashtag sets"
        subtitle="One-tap copy for every caption (Instagram allows up to 30)"
        icon={<Hash className="h-4 w-4" />}
        action={
          <Button size="sm" icon={<Plus className="h-3.5 w-3.5" />} onClick={startNew}>
            New set
          </Button>
        }
      />
      <div className="mt-4 grid gap-3 px-5 md:grid-cols-2 xl:grid-cols-3">
        {sets.map((s) => (
          <div key={s.id} className="group rounded-2xl bg-white/70 p-4 ring-1 ring-stone-200/70 dark:bg-white/[0.04] dark:ring-white/10">
            <div className="flex items-start justify-between gap-2">
              <div>
                <p className="font-semibold">{s.name}</p>
                <p className="muted text-xs">
                  {CATEGORY_MAP[s.category].emoji} {CATEGORY_MAP[s.category].label} · {s.tags.length} tags
                  {s.tags.length > 30 && <span className="text-rose-600"> · over Instagram’s 30</span>}
                </p>
              </div>
              <div className="flex gap-1">
                <Button
                  size="icon-sm"
                  variant="soft"
                  aria-label="Copy hashtags"
                  onClick={async () => {
                    if (await copyText(s.tags.join(' '))) toast.success(`Copied ${s.tags.length} hashtags`);
                  }}
                >
                  <Copy className="h-3.5 w-3.5" />
                </Button>
                <Button size="icon-sm" variant="ghost" aria-label="Delete set" onClick={() => void deleteWithUndo(db.hashtags, s, 'hashtag set')}>
                  <Trash2 className="h-3.5 w-3.5" />
                </Button>
              </div>
            </div>
            <button type="button" onClick={() => startEdit(s)} className="mt-3 flex flex-wrap gap-1 text-left">
              {s.tags.map((t) => (
                <span key={t} className="rounded-full bg-brand/10 px-2 py-0.5 text-[11px] font-semibold text-stone-700 dark:text-stone-200">
                  {t}
                </span>
              ))}
            </button>
          </div>
        ))}
        {sets.length === 0 && <p className="muted text-sm">No sets yet — save your go-to hashtags once and reuse forever.</p>}
      </div>
      <Modal
        open={open}
        onOpenChange={setOpen}
        title={editing ? 'Edit hashtag set' : 'New hashtag set'}
        footer={
          <>
            <Button variant="ghost" onClick={() => setOpen(false)}>
              Cancel
            </Button>
            <Button variant="primary" type="submit" form="hashtag-form">
              Save set
            </Button>
          </>
        }
      >
        <form id="hashtag-form" onSubmit={save} className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Name">
              <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="Monsoon recipes" autoFocus />
            </Field>
            <Field label="Category">
              <Select value={category} onChange={(e) => setCategory(e.target.value as Category)}>
                {CATEGORIES.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.emoji} {c.label}
                  </option>
                ))}
              </Select>
            </Field>
          </div>
          <Field label="Hashtags" hint={`${parsedTags.length} tags — separate with spaces or commas`}>
            <Textarea value={tags} onChange={(e) => setTags(e.target.value)} placeholder="#monsoon #chai #pakoda #rainyday" />
          </Field>
        </form>
      </Modal>
    </Card>
  );
}

export default function Ideas() {
  const ideas = useIdeas();
  const [text, setText] = useState('');
  const [category, setCategory] = useState<Category>('cooking');
  const [heat, setHeat] = useState(3);
  const [filter, setFilter] = useState<Category | 'all'>('all');
  const [sort, setSort] = useState<'new' | 'hot'>('hot');
  const [showPromoted, setShowPromoted] = useState(false);
  const [genCat, setGenCat] = useState<Category>('cooking');
  const [subject, setSubject] = useState('');
  const [seed, setSeed] = useState(0);
  const [spotlight, setSpotlight] = useState<string | null>(null);
  const [spinning, setSpinning] = useState(false);

  // eslint-disable-next-line react-hooks/exhaustive-deps
  const generated = useMemo(() => generateHooks(genCat, subject, 6), [genCat, subject, seed]);

  const visible = ideas
    .filter((i) => (filter === 'all' || i.category === filter) && (showPromoted || !i.promoted))
    .sort((a, b) => (sort === 'hot' ? b.heat - a.heat || b.createdAt.localeCompare(a.createdAt) : b.createdAt.localeCompare(a.createdAt)));

  const add = async (e: FormEvent) => {
    e.preventDefault();
    const t = text.trim();
    if (!t) return;
    const tags = (t.match(/#\w+/g) ?? []).map((m) => m.slice(1));
    await db.ideas.add({ id: uid(), text: t.replace(/#\w+/g, '').trim(), category, heat, tags, color: pick(Object.keys(STICKY_COLORS)), createdAt: nowISO() });
    setText('');
    toast.success('Idea pinned to the board 📌');
  };

  const surprise = () => {
    const pool = visible.filter((i) => !i.promoted);
    if (!pool.length) {
      toast('Add a few ideas first 💡');
      return;
    }
    setSpinning(true);
    let n = 0;
    const steps = 14;
    const tick = () => {
      setSpotlight(pick(pool).id);
      n++;
      if (n < steps) window.setTimeout(tick, 60 + n * 18);
      else {
        setSpinning(false);
        toast.success('Tonight’s pick is highlighted ✨');
      }
    };
    tick();
  };

  return (
    <div>
      <PageHeader
        title="Idea kitchen"
        emoji="💡"
        subtitle="Catch every spark, rate the heat, and send the best ones to your pipeline."
        actions={
          <Button icon={<Dices className={cn('h-4 w-4', spinning && 'animate-spin')} />} onClick={surprise} disabled={spinning}>
            Surprise me
          </Button>
        }
      />

      <div className="grid gap-6 lg:grid-cols-2">
        <Card className="p-5">
          <p className="text-[15px] font-bold">📌 Quick capture</p>
          <form onSubmit={add} className="mt-3 space-y-3">
            <Textarea value={text} onChange={(e) => setText(e.target.value)} placeholder="e.g. Recreate my grandmother's fish curry vs a chef's version #series" className="min-h-[84px]" />
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap gap-1.5">
                {CATEGORIES.map((c) => (
                  <Chip key={c.id} active={category === c.id} onClick={() => setCategory(c.id)}>
                    {c.emoji} {c.label}
                  </Chip>
                ))}
              </div>
              <div className="flex items-center gap-3">
                <span className="text-orange-500">
                  <Heat value={heat} onChange={setHeat} />
                </span>
                <Button type="submit" variant="primary" icon={<Plus className="h-4 w-4" />}>
                  Pin it
                </Button>
              </div>
            </div>
          </form>
        </Card>

        <Card className="p-5">
          <div className="flex items-center justify-between">
            <p className="text-[15px] font-bold">🪄 Hook & title generator</p>
            <Button variant="ghost" size="icon-sm" aria-label="Shuffle" onClick={() => setSeed((s) => s + 1)}>
              <RefreshCw className="h-4 w-4" />
            </Button>
          </div>
          <div className="mt-3 grid gap-2 sm:grid-cols-[150px_1fr]">
            <Select value={genCat} onChange={(e) => setGenCat(e.target.value as Category)} className="py-2">
              {CATEGORIES.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.emoji} {c.label}
                </option>
              ))}
            </Select>
            <Input value={subject} onChange={(e) => setSubject(e.target.value)} placeholder={genCat === 'cooking' ? 'Dish — e.g. dal makhani' : 'Place — e.g. Pondicherry'} className="py-2" />
          </div>
          <ul className="mt-3 grid gap-1.5">
            <AnimatePresence mode="popLayout" initial={false}>
              {generated.map((h, i) => (
                <motion.li
                  key={`${seed}-${h}`}
                  initial={{ opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0, transition: { delay: i * 0.04 } }}
                  exit={{ opacity: 0 }}
                  className="group flex items-center gap-2 rounded-xl bg-stone-900/[0.03] px-3 py-2 text-sm dark:bg-white/[0.04]"
                >
                  <span className="flex-1">{h}</span>
                  <button
                    type="button"
                    aria-label="Copy"
                    onClick={async () => {
                      if (await copyText(h)) toast.success('Copied 📋');
                    }}
                    className="rounded-md p-1 text-stone-400 opacity-0 transition hover:text-brand group-hover:opacity-100"
                  >
                    <Copy className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    aria-label="Save as idea"
                    onClick={async () => {
                      await db.ideas.add({ id: uid(), text: h, category: genCat, heat: 3, tags: ['hook'], color: pick(Object.keys(STICKY_COLORS)), createdAt: nowISO() });
                      toast.success('Saved to your idea board 📌');
                    }}
                    className="rounded-md p-1 text-stone-400 opacity-0 transition hover:text-brand group-hover:opacity-100"
                  >
                    <Save className="h-3.5 w-3.5" />
                  </button>
                </motion.li>
              ))}
            </AnimatePresence>
          </ul>
        </Card>
      </div>

      <div className="mb-5 mt-8 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="scrollbar-none flex gap-1.5 overflow-x-auto">
          <Chip active={filter === 'all'} onClick={() => setFilter('all')}>
            All · {ideas.filter((i) => showPromoted || !i.promoted).length}
          </Chip>
          {CATEGORIES.map((c) => (
            <Chip key={c.id} active={filter === c.id} onClick={() => setFilter(c.id)}>
              {c.emoji} {c.label}
            </Chip>
          ))}
        </div>
        <div className="flex items-center gap-2">
          <Chip active={showPromoted} onClick={() => setShowPromoted((v) => !v)}>
            Show sent to pipeline
          </Chip>
          <Segmented<'new' | 'hot'>
            size="sm"
            layoutId="idea-sort"
            value={sort}
            onChange={setSort}
            options={[
              { value: 'hot', label: '🔥 Hottest' },
              { value: 'new', label: '🕒 Newest' },
            ]}
          />
        </div>
      </div>

      {visible.length === 0 ? (
        <EmptyState emoji="💭" title="The idea board is empty" description="Capture anything — a dish, a place, a format. Rate how excited you are and promote the hottest ones." />
      ) : (
        <div className="columns-1 gap-4 sm:columns-2 xl:columns-3 2xl:columns-4">
          <AnimatePresence>
            {visible.map((idea, i) => (
              <StickyNote key={idea.id} idea={idea} index={i} highlight={spotlight === idea.id} />
            ))}
          </AnimatePresence>
        </div>
      )}

      <div className="mt-10">
        <HashtagSets />
      </div>
      <p className="muted mt-6 text-center text-xs">
        <Badge className="bg-brand/10 text-stone-700 ring-brand/20 dark:text-stone-200">Tip</Badge> Add #tags while capturing — they become tags on the note.
      </p>
    </div>
  );
}

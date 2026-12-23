import { useState, type FormEvent, type ReactNode } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useLiveQuery } from 'dexie-react-hooks';
import { AnimatePresence, motion } from 'framer-motion';
import { toast } from 'sonner';
import { ChevronDown, Clipboard, ExternalLink, Hash, Link2, ListPlus, MonitorPlay, Music2, Plus, Rocket, Trash2, Wand2, X } from 'lucide-react';
import { addStarterTodos, createTask, deleteWithUndo, logActivity, setContentStage, toggleTask, uploadsFor } from '../../lib/actions';
import { AUDIO_SOURCE_MAP, FORMATS, PLATFORMS, PLATFORM_MAP, PRIORITIES, UPLOAD_STATES } from '../../lib/constants';
import { db, patchRow } from '../../lib/db';
import { useAudio } from '../../lib/hooks';
import { CAPTION_LIMITS, SCRIPT_TEMPLATES, TEMPLATE_MAP, htmlToText, recipeCaption } from '../../lib/templates';
import type {
  AudioSource,
  CheckItem,
  ContentItem,
  Format,
  HashtagSet,
  Platform,
  Priority,
  Recipe,
  Script,
  Task,
  UploadInfo,
  UploadState,
} from '../../lib/types';
import { cn, copyText, hostname, isValidUrl, nowISO, sanitizeHtml, speakTime, timeAgo, uid, wordCount } from '../../lib/utils';
import { useUI } from '../../store/ui';
import Checklist from '../ui/Checklist';
import { DateChip, PlatformIcon, UploadStateChip } from '../ui/domain';
import { DraftInput, DraftTextarea } from '../ui/DraftField';
import { AnimatedCheck, ProgressBar } from '../ui/motion';
import { Button, Chip, Field, Input, Select } from '../ui/primitives';

type Save = (changes: Partial<ContentItem>) => Promise<void>;
interface SectionProps {
  item: ContentItem;
  save: Save;
}

const EMPTY_RECIPE: Recipe = { ingredients: [], steps: [] };
const ADD_BUTTON =
  'grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-brand-gradient text-white shadow-glow transition active:scale-95 sm:h-9 sm:w-9';
const ROW = 'flex items-center gap-3 rounded-2xl bg-white/70 px-3 py-2.5 ring-1 ring-stone-200/70 dark:bg-white/[0.04] dark:ring-white/10';
const REMOVE = 'reveal-on-hover shrink-0 rounded-lg p-2 text-stone-400 transition hover:bg-rose-500/10 hover:text-rose-600 sm:p-1.5';

/** Collapsible card; starts open when it already holds something (or when `defaultOpen`). */
function Section({
  emoji,
  title,
  summary,
  defaultOpen,
  children,
}: {
  emoji: string;
  title: string;
  summary?: ReactNode;
  defaultOpen?: boolean;
  children: ReactNode;
}) {
  const [open, setOpen] = useState(!!defaultOpen);
  return (
    <section className="rounded-3xl bg-stone-900/[0.025] ring-1 ring-stone-200/70 dark:bg-white/[0.03] dark:ring-white/10">
      <button type="button" onClick={() => setOpen((o) => !o)} aria-expanded={open} className="flex w-full items-center gap-3 px-4 py-3.5 text-left">
        <span className="text-lg" aria-hidden>
          {emoji}
        </span>
        <span className="flex-1 text-[15px] font-bold">{title}</span>
        {summary && <span className="tabular muted text-xs font-semibold">{summary}</span>}
        <ChevronDown className={cn('h-4 w-4 shrink-0 text-stone-400 transition-transform', open && 'rotate-180')} />
      </button>
      {open && <div className="space-y-3 px-4 pb-4">{children}</div>}
    </section>
  );
}

/** Single-line "type and press +" form used by the list sections. */
function AddRow({ placeholder, onAdd, label }: { placeholder: string; onAdd: (text: string) => void; label: string }) {
  const [text, setText] = useState('');
  const submit = (e: FormEvent) => {
    e.preventDefault();
    const t = text.trim();
    if (!t) return;
    onAdd(t);
    setText('');
  };
  return (
    <form onSubmit={submit} className="flex items-center gap-2">
      <input value={text} onChange={(e) => setText(e.target.value)} placeholder={placeholder} className="input-base py-2" />
      <button type="submit" aria-label={label} className={ADD_BUTTON}>
        <Plus className="h-4 w-4" />
      </button>
    </form>
  );
}

// ───────────────────────── Details ─────────────────────────
export function DetailsSection({ item, save }: SectionProps) {
  return (
    <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
      <Field label="Shoot date">
        <Input type="date" value={item.shootDate ?? ''} onChange={(e) => void save({ shootDate: e.target.value || undefined })} />
      </Field>
      <Field label="Publish date">
        <Input type="date" value={item.publishDate ?? ''} onChange={(e) => void save({ publishDate: e.target.value || undefined })} />
      </Field>
      <Field label="Format">
        <Select value={item.format} onChange={(e) => void save({ format: e.target.value as Format })}>
          {FORMATS.map((f) => (
            <option key={f.id} value={f.id}>
              {f.label}
            </option>
          ))}
        </Select>
      </Field>
      <Field label="Priority">
        <Select value={item.priority} onChange={(e) => void save({ priority: e.target.value as Priority })}>
          {PRIORITIES.map((p) => (
            <option key={p.id} value={p.id}>
              {p.label}
            </option>
          ))}
        </Select>
      </Field>
    </div>
  );
}

// ───────────────────────── To-do checklist ─────────────────────────
export function TodoSection({ item, tasks }: { item: ContentItem; tasks: Task[] }) {
  const sorted = [...tasks].sort((a, b) => Number(a.done) - Number(b.done) || a.order - b.order);
  const done = tasks.filter((t) => t.done).length;
  return (
    <Section emoji="✅" title="To-do checklist" summary={tasks.length ? `${done}/${tasks.length}` : undefined} defaultOpen>
      {tasks.length > 0 && <ProgressBar value={(done / tasks.length) * 100} className="h-1.5" label="To-dos done" />}
      <ul className="space-y-1">
        <AnimatePresence initial={false}>
          {sorted.map((t) => (
            <motion.li
              key={t.id}
              layout
              initial={{ opacity: 0, y: -4 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, height: 0 }}
              className="group flex items-center gap-3 rounded-xl px-1 py-1"
            >
              <AnimatedCheck size={22} checked={t.done} label={t.title} onToggle={(el) => void toggleTask(t, el)} />
              <DraftInput
                bare
                value={t.title}
                aria-label="To-do"
                onCommit={(v) => v.trim() && void patchRow(db.tasks, t.id, { title: v.trim() })}
                className={cn(
                  'min-w-0 flex-1 bg-transparent py-1 text-base outline-none sm:text-sm',
                  t.done && 'text-stone-400 line-through decoration-brand/60 decoration-2',
                )}
              />
              <DateChip date={t.dueDate} done={t.done} />
              <button type="button" aria-label={`Delete ${t.title}`} onClick={() => void deleteWithUndo(db.tasks, t, 'to-do')} className={REMOVE}>
                <Trash2 className="h-4 w-4" />
              </button>
            </motion.li>
          ))}
        </AnimatePresence>
      </ul>
      {tasks.length === 0 && (
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="muted text-sm">No to-dos yet.</p>
          <Button size="sm" icon={<ListPlus className="h-4 w-4" />} onClick={() => void addStarterTodos(item)}>
            Add starter checklist
          </Button>
        </div>
      )}
      <AddRow label="Add to-do" placeholder="Add a to-do…" onAdd={(title) => void createTask({ title, contentId: item.id })} />
    </Section>
  );
}

// ───────────────────────── Inspiration reels ─────────────────────────
function platformOf(url: string): Platform | undefined {
  const host = hostname(url);
  if (/instagram\.com$/.test(host)) return 'instagram';
  if (/youtube\.com$|youtu\.be$/.test(host)) return 'youtube';
  if (/tiktok\.com$/.test(host)) return 'tiktok';
  if (/facebook\.com$|fb\.watch$/.test(host)) return 'facebook';
  if (/pinterest\.|pin\.it$/.test(host)) return 'pinterest';
  if (/threads\.net$/.test(host)) return 'threads';
  return undefined;
}

export function InspirationSection({ item, save }: SectionProps) {
  const links = item.inspiration ?? [];
  const [url, setUrl] = useState('');
  const [note, setNote] = useState('');

  const add = (e: FormEvent) => {
    e.preventDefault();
    const u = url.trim();
    if (!isValidUrl(u)) {
      toast.error('Paste the full link, starting with https://');
      return;
    }
    void save({ inspiration: [...links, { id: uid(), url: u, note: note.trim() || undefined }] });
    setUrl('');
    setNote('');
  };

  return (
    <Section emoji="✨" title="Inspiration reels" summary={links.length || undefined} defaultOpen={links.length > 0}>
      <div className="space-y-2">
        {links.map((l) => {
          const platform = platformOf(l.url);
          return (
            <div key={l.id} className={cn(ROW, 'group')}>
              <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-white text-lg shadow-soft dark:bg-white/10">
                {platform ? <PlatformIcon platform={platform} /> : <Link2 className="h-4 w-4 text-stone-400" />}
              </span>
              <a href={l.url} target="_blank" rel="noreferrer" className="min-w-0 flex-1">
                <p className="truncate text-sm font-semibold">{l.note || hostname(l.url)}</p>
                <p className="muted truncate text-xs">{l.url}</p>
              </a>
              <a href={l.url} target="_blank" rel="noreferrer" aria-label="Open link" className="shrink-0 rounded-lg p-2 text-brand">
                <ExternalLink className="h-4 w-4" />
              </a>
              <button
                type="button"
                aria-label="Remove link"
                onClick={() => void save({ inspiration: links.filter((x) => x.id !== l.id) })}
                className={REMOVE}
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          );
        })}
      </div>
      {links.length === 0 && <p className="muted text-sm">Save the reels you want to recreate or learn from.</p>}
      <form onSubmit={add} className="space-y-2">
        <input type="url" value={url} onChange={(e) => setUrl(e.target.value)} placeholder="Paste a reel / video link" className="input-base py-2" />
        <div className="flex items-center gap-2">
          <input value={note} onChange={(e) => setNote(e.target.value)} placeholder="What do you like about it? (optional)" className="input-base py-2" />
          <button type="submit" aria-label="Add inspiration link" className={ADD_BUTTON}>
            <Plus className="h-4 w-4" />
          </button>
        </div>
      </form>
    </Section>
  );
}

// ───────────────────────── Ingredients ─────────────────────────
export function IngredientsSection({ item, save }: SectionProps) {
  const recipe = item.recipe ?? EMPTY_RECIPE;
  const have = new Set(recipe.have ?? []);
  const seen = new Map<string, number>();
  const items: CheckItem[] = recipe.ingredients.map((text) => {
    const n = (seen.get(text) ?? 0) + 1;
    seen.set(text, n);
    return { id: `${text}#${n}`, text, done: have.has(text) };
  });
  const ready = items.filter((i) => i.done).length;

  return (
    <Section emoji="🧂" title="Ingredients" summary={items.length ? `${ready}/${items.length} ready` : undefined} defaultOpen={items.length > 0}>
      <Checklist
        items={items}
        onChange={(next) =>
          void save({
            recipe: { ...recipe, ingredients: next.map((i) => i.text), have: next.filter((i) => i.done).map((i) => i.text) },
          })
        }
        placeholder="e.g. 500 g chicken"
        emptyText="Add each ingredient, then tick it off once you've bought or prepped it."
      />
    </Section>
  );
}

// ───────────────────────── Recipe steps ─────────────────────────
export function RecipeSection({ item, save }: SectionProps) {
  const recipe = item.recipe ?? EMPTY_RECIPE;
  const update = (changes: Partial<Recipe>) => void save({ recipe: { ...recipe, ...changes } });
  const num = (v: string) => (v.trim() === '' ? undefined : Math.max(0, Number(v) || 0));
  const caption = () => recipeCaption(item, recipe);

  return (
    <Section emoji="👩‍🍳" title="Recipe steps" summary={recipe.steps.length ? `${recipe.steps.length} steps` : undefined} defaultOpen={recipe.steps.length > 0}>
      <Field label="Method" hint="One step per line">
        <DraftTextarea
          rows={6}
          value={recipe.steps.join('\n')}
          onCommit={(v) => update({ steps: v.split('\n').map((s) => s.trim()).filter(Boolean) })}
          placeholder={'Marinate for 2 hours\nSear on high heat\nSimmer in gravy'}
        />
      </Field>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <Field label="Serves">
          <DraftInput type="number" inputMode="numeric" min={0} value={recipe.servings?.toString() ?? ''} onCommit={(v) => update({ servings: num(v) })} placeholder="4" />
        </Field>
        <Field label="Prep (min)">
          <DraftInput type="number" inputMode="numeric" min={0} value={recipe.prepMins?.toString() ?? ''} onCommit={(v) => update({ prepMins: num(v) })} placeholder="15" />
        </Field>
        <Field label="Cook (min)">
          <DraftInput type="number" inputMode="numeric" min={0} value={recipe.cookMins?.toString() ?? ''} onCommit={(v) => update({ cookMins: num(v) })} placeholder="30" />
        </Field>
        <Field label="Cuisine">
          <DraftInput value={recipe.cuisine ?? ''} onCommit={(v) => update({ cuisine: v || undefined })} placeholder="Mughlai" />
        </Field>
      </div>
      <div className="flex flex-wrap gap-2">
        <Button
          size="sm"
          icon={<Clipboard className="h-4 w-4" />}
          onClick={async () => {
            if (await copyText(caption())) toast.success('Recipe copied 📋');
          }}
        >
          Copy recipe
        </Button>
        <Button
          size="sm"
          variant="soft"
          icon={<Wand2 className="h-4 w-4" />}
          onClick={() => {
            void save({ caption: caption() });
            toast.success('Recipe added as the caption ✨');
          }}
        >
          Use as caption
        </Button>
      </div>
    </Section>
  );
}

// ───────────────────────── Title ideas ─────────────────────────
export function TitleIdeasSection({ item, save }: SectionProps) {
  const ideas = item.titleIdeas ?? [];
  return (
    <Section emoji="🏷️" title="Title / name ideas" summary={ideas.length || undefined} defaultOpen={ideas.length > 0}>
      <div className="space-y-2">
        {ideas.map((t) => {
          const current = t === item.title;
          return (
            <div key={t} className={cn(ROW, 'group')}>
              <p className="min-w-0 flex-1 text-sm font-medium">{t}</p>
              {current ? (
                <span className="shrink-0 rounded-full bg-emerald-500/10 px-2.5 py-1 text-[11px] font-semibold text-emerald-700 dark:text-emerald-300">In use</span>
              ) : (
                <Button size="sm" variant="ghost" onClick={() => void save({ title: t })}>
                  Use
                </Button>
              )}
              <button type="button" aria-label={`Remove ${t}`} onClick={() => void save({ titleIdeas: ideas.filter((x) => x !== t) })} className={REMOVE}>
                <X className="h-4 w-4" />
              </button>
            </div>
          );
        })}
      </div>
      {ideas.length === 0 && <p className="muted text-sm">Jot down title options and pick the best one later.</p>}
      <AddRow label="Add title idea" placeholder="e.g. 10-minute butter chicken" onAdd={(t) => !ideas.includes(t) && void save({ titleIdeas: [...ideas, t] })} />
    </Section>
  );
}

// ───────────────────────── Caption ─────────────────────────
export function CaptionSection({ item, save }: SectionProps) {
  const sets = useLiveQuery(() => db.hashtags.toArray(), [], [] as HashtagSet[]);
  const caption = item.caption ?? '';
  return (
    <Section emoji="💬" title="Caption & hashtags" summary={caption ? `${caption.length} chars` : undefined} defaultOpen={!!caption}>
      <DraftTextarea rows={7} value={caption} onCommit={(v) => void save({ caption: v || undefined })} placeholder="Hook line, story, call to action, hashtags…" />
      <div className="flex flex-wrap items-center gap-2">
        <Button
          size="sm"
          icon={<Clipboard className="h-4 w-4" />}
          disabled={!caption}
          onClick={async () => {
            if (await copyText(caption)) toast.success('Caption copied 📋');
          }}
        >
          Copy
        </Button>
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
        <div>
          <p className="label-base">Add a hashtag set</p>
          <div className="flex flex-wrap gap-2">
            {sets.map((s) => (
              <button
                key={s.id}
                type="button"
                onClick={() => void save({ caption: `${caption.trimEnd()}\n\n${s.tags.join(' ')}`.trim() })}
                className="inline-flex items-center gap-1 rounded-full bg-brand/10 px-3 py-2 text-xs font-semibold ring-1 ring-brand/20 transition hover:bg-brand/20 sm:py-1.5"
              >
                <Hash className="h-3 w-3" /> {s.name} <span className="muted">({s.tags.length})</span>
              </button>
            ))}
          </div>
        </div>
      )}
    </Section>
  );
}

// ───────────────────────── Audio ─────────────────────────
function audioSourceOf(url?: string): AudioSource {
  if (!url) return 'other';
  const host = hostname(url);
  if (/instagram\.com$/.test(host)) return 'instagram';
  if (/youtube\.com$|youtu\.be$/.test(host)) return 'youtube';
  if (/spotify\.com$/.test(host)) return 'spotify';
  if (/epidemicsound\.com$/.test(host)) return 'epidemic';
  if (/artlist\.io$/.test(host)) return 'artlist';
  return 'other';
}

export function AudioSection({ item, save }: SectionProps) {
  const audio = useAudio();
  const [pick, setPick] = useState('');
  const [name, setName] = useState('');
  const [link, setLink] = useState('');
  const attached = audio.filter((a) => item.audioIds.includes(a.id));
  const available = audio.filter((a) => !item.audioIds.includes(a.id));

  // New songs also go into the Audio library, so they can be reused for other videos.
  const addSong = async (e: FormEvent) => {
    e.preventDefault();
    const title = name.trim();
    const url = link.trim();
    if (!title) return;
    if (url && !isValidUrl(url)) {
      toast.error('Paste the full link, starting with https://');
      return;
    }
    const id = uid();
    await db.audio.add({
      id,
      title,
      source: audioSourceOf(url),
      url: url || undefined,
      moods: [],
      license: 'unknown',
      trending: false,
      favorite: false,
      createdAt: nowISO(),
    });
    await save({ audioIds: [...item.audioIds, id] });
    setName('');
    setLink('');
  };

  return (
    <Section emoji="🎵" title="Audio choices" summary={attached.length || undefined} defaultOpen={attached.length > 0}>
      <div className="space-y-2">
        {attached.map((a) => (
          <div key={a.id} className={cn(ROW, 'group')}>
            <div className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-brand-gradient text-white">
              <Music2 className="h-4 w-4" />
            </div>
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-semibold">{a.title}</p>
              <p className="muted truncate text-xs">
                {a.artist ? `${a.artist} · ` : ''}
                {AUDIO_SOURCE_MAP[a.source].label}
              </p>
            </div>
            {a.url && (
              <a href={a.url} target="_blank" rel="noreferrer" aria-label={`Open ${a.title}`} className="shrink-0 rounded-lg p-2 text-brand">
                <ExternalLink className="h-4 w-4" />
              </a>
            )}
            <button type="button" aria-label={`Remove ${a.title}`} onClick={() => void save({ audioIds: item.audioIds.filter((x) => x !== a.id) })} className={REMOVE}>
              <X className="h-4 w-4" />
            </button>
          </div>
        ))}
      </div>
      {attached.length === 0 && <p className="muted text-sm">Note the songs or sounds you want to use.</p>}
      <form onSubmit={(e) => void addSong(e)} className="space-y-2">
        <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Song or sound name" className="input-base py-2" />
        <div className="flex items-center gap-2">
          <input type="url" value={link} onChange={(e) => setLink(e.target.value)} placeholder="Link (optional)" className="input-base py-2" />
          <button type="submit" aria-label="Add song" className={ADD_BUTTON}>
            <Plus className="h-4 w-4" />
          </button>
        </div>
      </form>
      {available.length > 0 && (
        <div className="flex gap-2">
          <Select value={pick} onChange={(e) => setPick(e.target.value)} wrapperClassName="min-w-0 flex-1">
            <option value="">Or pick from your library…</option>
            {available.map((a) => (
              <option key={a.id} value={a.id}>
                {a.title}
                {a.artist ? ` — ${a.artist}` : ''}
              </option>
            ))}
          </Select>
          <Button
            disabled={!pick}
            onClick={() => {
              void save({ audioIds: [...item.audioIds, pick] });
              setPick('');
            }}
          >
            Add
          </Button>
        </div>
      )}
    </Section>
  );
}

// ───────────────────────── Shot list ─────────────────────────
export function ShotsSection({ item, save }: SectionProps) {
  const done = item.shots.filter((s) => s.done).length;
  return (
    <Section emoji="🎥" title="Shot list" summary={item.shots.length ? `${done}/${item.shots.length}` : undefined} defaultOpen={item.shots.length > 0}>
      <Checklist
        items={item.shots}
        onChange={(shots) => void save({ shots })}
        placeholder="e.g. Slow-mo ghee pour"
        emptyText="List the shots you need: hero shot, close-ups, the final plate…"
      />
    </Section>
  );
}

// ───────────────────────── Platforms ─────────────────────────
export function PlatformsSection({ item, save }: SectionProps) {
  const live = item.uploads.filter((u) => u.state === 'live').length;

  const togglePlatform = (p: Platform) => {
    const platforms = item.platforms.includes(p) ? item.platforms.filter((x) => x !== p) : [...item.platforms, p];
    void save({ platforms, uploads: uploadsFor(platforms, item.uploads) });
  };
  const setUpload = (platform: Platform, changes: Partial<UploadInfo>) =>
    void save({ uploads: item.uploads.map((u) => (u.platform === platform ? { ...u, ...changes } : u)) });
  const setState = (u: UploadInfo, state: UploadState) => {
    setUpload(u.platform, { state, publishedAt: state === 'live' ? u.publishedAt ?? nowISO() : u.publishedAt });
    if (state === 'live') toast.success(`Live on ${PLATFORM_MAP[u.platform].label}! 🎉`);
  };

  return (
    <Section emoji="🚀" title="Where to upload" summary={item.uploads.length ? `${live}/${item.uploads.length} live` : undefined} defaultOpen={live > 0}>
      <div className="flex flex-wrap gap-2">
        {PLATFORMS.map((p) => {
          const on = item.platforms.includes(p.id);
          return (
            <Chip key={p.id} active={on} onClick={() => togglePlatform(p.id)}>
              <PlatformIcon platform={p.id} colored={!on} /> {p.label}
            </Chip>
          );
        })}
      </div>
      {item.uploads.map((u) => (
        <div key={u.platform} className="space-y-2 rounded-2xl bg-white/70 p-3 ring-1 ring-stone-200/70 dark:bg-white/[0.04] dark:ring-white/10">
          <div className="flex items-center justify-between gap-2">
            <span className="flex items-center gap-2 text-sm font-bold">
              <PlatformIcon platform={u.platform} /> {PLATFORM_MAP[u.platform].label}
            </span>
            <UploadStateChip state={u.state} />
          </div>
          <div className="flex flex-wrap gap-1">
            {UPLOAD_STATES.map((s) => (
              <button
                key={s.id}
                type="button"
                onClick={() => setState(u, s.id)}
                className={cn(
                  'focus-ring rounded-full px-2.5 py-1.5 text-[11px] font-semibold ring-1 ring-inset transition-all sm:py-1',
                  u.state === s.id ? s.chip : 'text-stone-500 ring-stone-200 hover:bg-stone-900/5 dark:ring-white/10 dark:hover:bg-white/5',
                )}
              >
                {s.label}
              </button>
            ))}
          </div>
          <div className="flex items-center gap-2">
            <DraftInput
              value={u.url ?? ''}
              onCommit={(v) => setUpload(u.platform, { url: v.trim() || undefined })}
              placeholder={`${PLATFORM_MAP[u.platform].label} post link`}
              className="py-2"
            />
            {u.url && isValidUrl(u.url) && (
              <a href={u.url} target="_blank" rel="noreferrer" aria-label="Open post" className="shrink-0 rounded-lg p-2 text-brand">
                <ExternalLink className="h-4 w-4" />
              </a>
            )}
          </div>
        </div>
      ))}
      {item.stage !== 'published' && item.uploads.length > 0 && (
        <Button variant="primary" className="w-full" icon={<Rocket className="h-4 w-4" />} onClick={() => void setContentStage(item, 'published')}>
          Mark as uploaded
        </Button>
      )}
    </Section>
  );
}

// ───────────────────────── Script ─────────────────────────
function defaultTemplate(format: Format): string {
  return format === 'reel' || format === 'short' ? 'cooking-reel' : 'cooking-long';
}

export function ScriptSection({ item }: { item: ContentItem }) {
  const scripts = useLiveQuery(() => db.scripts.where('contentId').equals(item.id).toArray(), [item.id], [] as Script[]);
  const navigate = useNavigate();
  const closeContent = useUI((s) => s.closeContent);
  const openTeleprompter = useUI((s) => s.openTeleprompter);
  const [template, setTemplate] = useState(defaultTemplate(item.format));

  const openInStudio = (id: string) => {
    closeContent();
    navigate(`/scripts?id=${id}`);
  };

  const create = async () => {
    const tpl = TEMPLATE_MAP[template];
    const text = htmlToText(tpl.html);
    const script: Script = {
      id: uid(),
      title: item.title,
      contentId: item.id,
      template,
      html: tpl.html,
      text,
      words: wordCount(text),
      createdAt: nowISO(),
      updatedAt: nowISO(),
    };
    await db.scripts.add(script);
    await logActivity('✍️', `Started a script for “${item.title}”`, 'script');
    openInStudio(script.id);
  };

  return (
    <Section emoji="✍️" title="Script" summary={scripts.length || undefined} defaultOpen={scripts.length > 0}>
      {scripts.map((s) => (
        <div key={s.id} className="overflow-hidden rounded-2xl bg-white/70 ring-1 ring-stone-200/70 dark:bg-white/[0.04] dark:ring-white/10">
          <div className="flex flex-wrap items-center justify-between gap-2 px-4 pt-3">
            <div className="min-w-0">
              <p className="truncate font-semibold">{s.title}</p>
              <p className="muted text-xs">
                {s.words} words · ~{speakTime(s.words)} spoken · edited {timeAgo(s.updatedAt)}
              </p>
            </div>
            <div className="flex gap-2">
              <Button size="sm" icon={<MonitorPlay className="h-3.5 w-3.5" />} onClick={() => openTeleprompter(s.id)}>
                Teleprompter
              </Button>
              <Button size="sm" variant="primary" icon={<ExternalLink className="h-3.5 w-3.5" />} onClick={() => openInStudio(s.id)}>
                Open
              </Button>
            </div>
          </div>
          <div
            className="prose prose-sm prose-stone mask-fade-b max-h-40 overflow-hidden px-4 pb-3 pt-2 dark:prose-invert prose-headings:font-display prose-h2:mb-1 prose-h2:mt-3 prose-h2:text-base"
            dangerouslySetInnerHTML={{ __html: sanitizeHtml(s.html) }}
          />
        </div>
      ))}
      {scripts.length === 0 && <p className="muted text-sm">Start from a template with the hook, steps and call to action laid out.</p>}
      <div className="flex flex-col gap-2 sm:flex-row">
        <Select value={template} onChange={(e) => setTemplate(e.target.value)} wrapperClassName="min-w-0 flex-1">
          {SCRIPT_TEMPLATES.map((t) => (
            <option key={t.id} value={t.id}>
              {t.emoji} {t.label}
            </option>
          ))}
        </Select>
        <Button variant="primary" icon={<Plus className="h-4 w-4" />} onClick={() => void create()}>
          New script
        </Button>
      </div>
      <Link to="/scripts" onClick={closeContent} className="inline-block text-xs font-semibold text-brand hover:underline">
        All scripts →
      </Link>
    </Section>
  );
}

// ───────────────────────── Notes ─────────────────────────
export function NotesSection({ item, save }: SectionProps) {
  const filled = !!(item.notes || item.description);
  return (
    <Section emoji="📝" title="Notes & other info" defaultOpen={filled}>
      <Field label="Hook / story">
        <DraftTextarea rows={3} value={item.description ?? ''} onCommit={(v) => void save({ description: v || undefined })} placeholder="What will make people stop scrolling?" />
      </Field>
      <Field label="Notes">
        <DraftTextarea rows={5} value={item.notes ?? ''} onCommit={(v) => void save({ notes: v || undefined })} placeholder="Props, plating, people to tag, anything else…" />
      </Field>
    </Section>
  );
}

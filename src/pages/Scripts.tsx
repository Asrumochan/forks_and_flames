import { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import type { Editor } from '@tiptap/react';
import { AnimatePresence, motion } from 'framer-motion';
import { Clipboard, MonitorPlay, Plus, RefreshCw, Search, Sparkles, Trash2 } from 'lucide-react';
import { toast } from '../lib/toast';
import ScriptEditor from '../components/scripts/ScriptEditor';
import { EmptyState, PageHeader, ProgressBar } from '../components/ui/motion';
import { Menu, MenuItem, MenuLabel } from '../components/ui/overlays';
import { Button, Card, Input, Select } from '../components/ui/primitives';
import { deleteWithUndo } from '../lib/actions';
import { CATEGORIES } from '../lib/constants';
import { db, patchRow } from '../lib/db';
import { useContents, useScripts } from '../lib/hooks';
import { SCRIPT_TEMPLATES, TEMPLATE_MAP, generateHooks, htmlToText } from '../lib/templates';
import type { Category, Script } from '../lib/types';
import { actorAlias, cn, copyText, nowISO, speakTime, timeAgo, uid, wordCount } from '../lib/utils';
import { useUI } from '../store/ui';

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

export default function Scripts() {
  const scripts = useScripts();
  const contents = useContents();
  const openTeleprompter = useUI((s) => s.openTeleprompter);
  const [params, setParams] = useSearchParams();
  const [query, setQuery] = useState('');
  const [editor, setEditor] = useState<Editor | null>(null);
  const [words, setWords] = useState(0);
  const [hookSubject, setHookSubject] = useState('');
  const [hookSeed, setHookSeed] = useState(0);

  const activeId = params.get('id') ?? scripts[0]?.id;
  const active = scripts.find((s) => s.id === activeId);
  const linked = active?.contentId ? contents.find((c) => c.id === active.contentId) : undefined;
  const category: Category = linked?.category ?? (active?.template.startsWith('travel') ? 'travel' : active?.template === 'foodtour' ? 'foodtour' : 'cooking');
  const isShort = linked ? ['reel', 'short', 'story'].includes(linked.format) : (active?.template ?? '').endsWith('reel');
  const target = isShort ? 150 : 1500;

  useEffect(() => {
    setWords(active?.words ?? 0);
    setHookSubject(linked ? linked.title.split(/[—:(-]/)[0].trim().slice(0, 40) : '');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active?.id]);

  // eslint-disable-next-line react-hooks/exhaustive-deps
  const hooks = useMemo(() => generateHooks(category, hookSubject, 5), [category, hookSubject, hookSeed]);

  const filtered = scripts.filter((s) => !query.trim() || s.title.toLowerCase().includes(query.toLowerCase()) || s.text.toLowerCase().includes(query.toLowerCase()));

  const create = async (templateId: string) => {
    const tpl = TEMPLATE_MAP[templateId];
    const text = htmlToText(tpl.html);
    const s: Script = { id: uid(), title: `${tpl.emoji} New ${tpl.label.toLowerCase()}`, template: templateId, html: tpl.html, text, words: wordCount(text), createdAt: nowISO(), updatedAt: nowISO() };
    await db.scripts.add(s);
    setParams({ id: s.id });
  };

  const outline = useMemo(() => {
    if (!editor) return [] as { level: number; text: string; index: number }[];
    const json = editor.getJSON();
    let i = 0;
    return (json.content ?? [])
      .filter((n) => n.type === 'heading')
      .map((n) => ({
        level: Number(n.attrs?.level ?? 2),
        text: (n.content ?? []).map((c) => c.text ?? '').join(''),
        index: i++,
      }));
    // recompute as the word count changes (i.e. as the doc changes)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editor, words]);

  const jumpTo = (index: number) => {
    const el = editor?.view.dom.querySelectorAll('h1, h2, h3')[index] as HTMLElement | undefined;
    el?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  };

  const newMenu = (
    <Menu trigger={<Button variant="primary" icon={<Plus className="h-4 w-4" />}>New script</Button>}>
      <MenuLabel>Start from a template</MenuLabel>
      {SCRIPT_TEMPLATES.map((t) => (
        <MenuItem key={t.id} icon={<span>{t.emoji}</span>} onSelect={() => void create(t.id)}>
          <span className="flex flex-col">
            <span>{t.label}</span>
            <span className="text-[11px] font-normal text-stone-500">{t.description}</span>
          </span>
        </MenuItem>
      ))}
    </Menu>
  );

  return (
    <div>
      <PageHeader title="Script studio" emoji="✍️" subtitle="Write hooks, beats and voiceovers — then read them on the teleprompter." actions={newMenu} />

      {scripts.length === 0 ? (
        <EmptyState emoji="📝" title="No scripts yet" description="Pick a template — cooking reel, recipe video, travel vlog or street-food tour — and start writing." action={newMenu} />
      ) : (
        <div className="grid gap-6 xl:grid-cols-[280px_1fr_300px] lg:grid-cols-[260px_1fr]">
          {/* Script list */}
          <Card className="h-fit p-3 lg:sticky lg:top-24">
            <div className="relative mb-2">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-stone-400" />
              <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search scripts" className="input-base py-2 pl-9" />
            </div>
            <div className="scrollbar-thin max-h-[60vh] space-y-1 overflow-y-auto">
              {filtered.map((s) => {
                const c = s.contentId ? contents.find((x) => x.id === s.contentId) : undefined;
                const isActive = s.id === activeId;
                return (
                  <button
                    key={s.id}
                    type="button"
                    onClick={() => setParams({ id: s.id })}
                    className={cn('relative w-full rounded-2xl px-3 py-2.5 text-left transition-colors', !isActive && 'hover:bg-stone-900/[0.04] dark:hover:bg-white/[0.04]')}
                  >
                    {isActive && <motion.span layoutId="script-active" className="absolute inset-0 rounded-2xl bg-white shadow-soft ring-1 ring-brand/20 dark:bg-white/10" />}
                    <span className="relative block truncate text-sm font-semibold">
                      {c?.emoji ?? TEMPLATE_MAP[s.template]?.emoji ?? '📝'} {s.title}
                    </span>
                    <span className="muted relative block text-[11px]">
                      {s.words} words · {timeAgo(s.updatedAt)}
                      {s.updatedBy ? ` by ${actorAlias(s.updatedBy)}` : ''}
                    </span>
                  </button>
                );
              })}
            </div>
          </Card>

          {/* Editor */}
          {active ? (
            <Card className="min-w-0 px-5 pb-6 pt-5 sm:px-7">
              <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                <input
                  key={active.id}
                  defaultValue={active.title}
                  onBlur={(e) => {
                    const v = e.target.value.trim() || 'Untitled script';
                    if (v !== active.title) void patchRow(db.scripts, active.id, { title: v, updatedAt: nowISO() });
                  }}
                  aria-label="Script title"
                  className="w-full bg-transparent font-display text-3xl font-semibold tracking-tight outline-none placeholder:text-stone-400"
                />
                <div className="flex shrink-0 gap-2">
                  <Button variant="primary" icon={<MonitorPlay className="h-4 w-4" />} onClick={() => openTeleprompter(active.id)}>
                    Teleprompter
                  </Button>
                  <Button
                    variant="ghost"
                    size="icon"
                    aria-label="Copy script text"
                    onClick={async () => {
                      if (await copyText(editor?.getText() ?? active.text)) toast.success('Script copied 📋');
                    }}
                  >
                    <Clipboard className="h-4 w-4" />
                  </Button>
                  <Button
                    variant="ghost"
                    size="icon"
                    aria-label="Delete script"
                    onClick={() => {
                      setParams({});
                      void deleteWithUndo(db.scripts, active, 'script');
                    }}
                  >
                    <Trash2 className="h-4 w-4" />
                  </Button>
                </div>
              </div>
              <div className="mb-5 mt-2 flex flex-wrap items-center gap-3">
                <Select
                  value={active.contentId ?? ''}
                  onChange={(e) => void patchRow(db.scripts, active.id, { contentId: e.target.value || undefined, updatedAt: nowISO() })}
                  className="py-1.5 text-xs"
                  wrapperClassName="w-full sm:w-72"
                  aria-label="Linked content"
                >
                  <option value="">🔗 Not linked to content</option>
                  {contents.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.emoji} {c.title}
                    </option>
                  ))}
                </Select>
                <span className="muted text-xs">
                  <b className="text-stone-700 dark:text-stone-200">{words}</b> words · ~{speakTime(words)} spoken
                </span>
              </div>
              <ScriptEditor key={active.id} script={active} onReady={setEditor} onStats={setWords} />
            </Card>
          ) : (
            <Card className="grid place-items-center p-10">
              <EmptyState emoji="👈" title="Pick a script" description="Choose one from the list or create a new one." />
            </Card>
          )}

          {/* Helpers */}
          {active && (
            <div className="space-y-6 lg:col-span-2 xl:col-span-1">
              <Card className="p-5">
                <p className="text-[15px] font-bold">⏱️ Length meter</p>
                <p className="muted text-xs">
                  Target for {isShort ? 'a reel / short (~60s)' : 'long-form (~10 min)'}: {target.toLocaleString('en-US')} words
                </p>
                <ProgressBar value={(words / target) * 100} className="mt-3" label="Script length vs target" />
                <p className="mt-2 text-xs font-semibold">
                  {words < target * 0.6 ? 'Room to add a story beat 🌱' : words <= target * 1.15 ? 'Right in the sweet spot ✨' : 'Running long — trim for retention ✂️'}
                </p>
              </Card>

              <Card className="p-5">
                <div className="flex items-center justify-between">
                  <p className="text-[15px] font-bold">
                    <Sparkles className="mr-1 inline h-4 w-4 text-brand" /> Hook ideas
                  </p>
                  <Button variant="ghost" size="icon-sm" aria-label="Shuffle hooks" onClick={() => setHookSeed((s) => s + 1)}>
                    <RefreshCw className="h-4 w-4" />
                  </Button>
                </div>
                <Input value={hookSubject} onChange={(e) => setHookSubject(e.target.value)} placeholder={category === 'travel' ? 'Place, e.g. Goa' : 'Dish, e.g. biryani'} className="mt-3 py-2" />
                <p className="muted mt-1 text-[11px]">
                  Category: {CATEGORIES.find((c) => c.id === category)?.label} · click a hook to insert it
                </p>
                <ul className="mt-3 space-y-1.5">
                  <AnimatePresence mode="popLayout" initial={false}>
                    {hooks.map((h, i) => (
                      <motion.li key={`${hookSeed}-${h}`} initial={{ opacity: 0, x: 12 }} animate={{ opacity: 1, x: 0, transition: { delay: i * 0.04 } }} exit={{ opacity: 0 }}>
                        <button
                          type="button"
                          onClick={() => {
                            editor?.chain().focus().insertContent(`<p>${esc(h)}</p>`).run();
                            toast.success('Hook inserted ✨');
                          }}
                          className="w-full rounded-xl bg-stone-900/[0.03] px-3 py-2 text-left text-sm transition hover:bg-brand/10 dark:bg-white/[0.04]"
                        >
                          “{h}”
                        </button>
                      </motion.li>
                    ))}
                  </AnimatePresence>
                </ul>
              </Card>

              {outline.length > 0 && (
                <Card className="p-5">
                  <p className="text-[15px] font-bold">🧭 Outline</p>
                  <ol className="mt-3 space-y-1">
                    {outline.map((h) => (
                      <li key={h.index}>
                        <button
                          type="button"
                          onClick={() => jumpTo(h.index)}
                          className={cn('w-full truncate rounded-lg px-2 py-1 text-left text-sm transition hover:bg-stone-900/[0.04] dark:hover:bg-white/[0.05]', h.level > 2 && 'pl-5 text-xs text-stone-500')}
                        >
                          {h.text || 'Untitled section'}
                        </button>
                      </li>
                    ))}
                  </ol>
                </Card>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

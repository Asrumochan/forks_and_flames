import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { toast } from '../../lib/toast';
import { Camera, Flame, Loader2 } from 'lucide-react';
import { db } from '../../lib/db';
import { createContent, createTask, updateContent } from '../../lib/actions';
import { uploadFile } from '../../lib/api';
import {
  CATEGORIES,
  CONTENT_EMOJIS,
  FORMATS,
  PLATFORMS,
  PRIORITIES,
  STICKY_COLORS,
  TASK_TAGS,
} from '../../lib/constants';
import { uploadProblem } from '../../lib/config';
import { useContents, useStages } from '../../lib/hooks';
import type { Category, Format, Platform, Priority, Stage, TaskTag } from '../../lib/types';
import { cn, nowISO, pick, uid } from '../../lib/utils';
import { useUI, type QuickAddKind } from '../../store/ui';
import { Modal } from '../ui/overlays';
import { Button, Chip, DateInput, Field, Input, Select, Textarea } from '../ui/primitives';
import { Segmented } from '../ui/motion';
import { PlatformIcon } from '../ui/domain';

export default function QuickAdd() {
  const quickAdd = useUI((s) => s.quickAdd);
  const close = useUI((s) => s.closeQuickAdd);
  const openContent = useUI((s) => s.openContent);
  const contents = useContents();
  const stages = useStages();

  const [kind, setKind] = useState<QuickAddKind>('content');
  // content
  const [title, setTitle] = useState('');
  const [emoji, setEmoji] = useState('🍳');
  const [category, setCategory] = useState<Category>('cooking');
  const [format, setFormat] = useState<Format>('reel');
  const [stage, setStage] = useState<Stage>('idea');
  const [platforms, setPlatforms] = useState<Platform[]>(['instagram', 'youtube']);
  const [publishDate, setPublishDate] = useState('');
  const [shootDate, setShootDate] = useState('');
  const [priority, setPriority] = useState<Priority>('medium');
  const [coverFile, setCoverFile] = useState<File | null>(null);
  const [coverUploading, setCoverUploading] = useState(false);
  // task
  const [dueDate, setDueDate] = useState('');
  const [tag, setTag] = useState<TaskTag | ''>('');
  const [contentId, setContentId] = useState('');
  // idea
  const [heat, setHeat] = useState(3);
  const [url, setUrl] = useState('');

  useEffect(() => {
    if (!quickAdd) return;
    setKind(quickAdd.kind);
    setTitle(quickAdd.preset?.title ?? '');
    setStage(quickAdd.preset?.stage ?? 'idea');
    setCategory(quickAdd.preset?.category ?? 'cooking');
    setPublishDate(quickAdd.preset?.date ?? '');
    setDueDate(quickAdd.preset?.date ?? '');
    setContentId(quickAdd.preset?.contentId ?? '');
    setShootDate('');
    setPriority('medium');
    setTag('');
    setHeat(3);
    setUrl('');
    setCoverFile(null);
  }, [quickAdd]);

  const coverPreview = useMemo(() => (coverFile ? URL.createObjectURL(coverFile) : null), [coverFile]);
  useEffect(() => {
    return () => {
      if (coverPreview) URL.revokeObjectURL(coverPreview);
    };
  }, [coverPreview]);

  const togglePlatform = (p: Platform) =>
    setPlatforms((prev) => (prev.includes(p) ? prev.filter((x) => x !== p) : [...prev, p]));

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const text = title.trim();
    if (!text) {
      toast.error('Give it a name first ✍️');
      return;
    }
    if (kind === 'content') {
      const problem = coverFile ? uploadProblem(coverFile) : null;
      if (problem) {
        toast.error('That photo is too big', { description: problem });
        return;
      }
      const toastId = coverFile ? toast.loading('Adding video and uploading icon…') : undefined;
      const item = await createContent({
        title: text,
        emoji,
        category,
        format,
        stage,
        platforms: platforms.length ? platforms : ['instagram'],
        publishDate: publishDate || undefined,
        shootDate: shootDate || undefined,
        priority,
      }, { starterTodos: true });
      if (coverFile) {
        setCoverUploading(true);
        try {
          const { url } = await uploadFile(`cover-${item.id}`, coverFile, coverFile.name);
          await updateContent(item.id, { coverUrl: url });
          toast.success('Video added 🍳', { id: toastId, description: 'Starter checklist ready', action: { label: 'Open', onClick: () => openContent(item.id) } });
        } catch (err) {
          toast.error('Video added, but icon upload failed', { id: toastId, description: (err as Error).message });
        } finally {
          setCoverUploading(false);
        }
      } else {
        toast.success('Video added 🍳', { description: 'Starter checklist ready', action: { label: 'Open', onClick: () => openContent(item.id) } });
      }
    } else if (kind === 'task') {
      await createTask({ title: text, dueDate: dueDate || undefined, priority, tag: tag || undefined, contentId: contentId || undefined });
      toast.success('Task added ✅');
    } else {
      await db.ideas.add({ id: uid(), text, category, heat, url: url || undefined, tags: [], color: pick(Object.keys(STICKY_COLORS)), createdAt: nowISO() });
      toast.success('Idea captured 💡');
    }
    close();
  };

  const titles: Record<QuickAddKind, string> = { content: 'New video', task: 'New task', idea: 'Capture an idea' };

  return (
    <Modal
      open={!!quickAdd}
      onOpenChange={(o) => !o && close()}
      title={titles[kind]}
      description="Everything saves instantly to your studio."
      footer={
        <>
          <Button variant="ghost" onClick={close}>
            Cancel
          </Button>
          <Button variant="primary" type="submit" form="quick-add-form">
            Save
          </Button>
        </>
      }
    >
      <form id="quick-add-form" onSubmit={submit} className="space-y-5">
        <Segmented<QuickAddKind>
          layoutId="quickadd-kind"
          value={kind}
          onChange={setKind}
          options={[
            { value: 'content', label: '🍳 Video' },
            { value: 'task', label: '✅ Task' },
            { value: 'idea', label: '💡 Idea' },
          ]}
        />

        {kind === 'idea' ? (
          <Field label="Your idea">
            <Textarea autoFocus value={title} onChange={(e) => setTitle(e.target.value)} placeholder="e.g. Ranking every momo stall in Darjeeling…" />
          </Field>
        ) : (
          <Field label={kind === 'content' ? 'Video title' : 'What needs doing?'}>
            <Input
              autoFocus
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder={kind === 'content' ? 'e.g. Hyderabadi biryani — step by step' : 'e.g. Buy saffron & fresh mint'}
            />
          </Field>
        )}

        {kind === 'content' && (
          <>
            <Field label="Cover emoji" as="div">
              <div className="flex flex-wrap gap-1.5">
                {CONTENT_EMOJIS.map((e) => (
                  <button
                    key={e}
                    type="button"
                    onClick={() => setEmoji(e)}
                    className={cn(
                      'grid h-9 w-9 place-items-center rounded-xl text-lg transition-all hover:scale-110',
                      emoji === e ? 'bg-brand/15 ring-2 ring-brand' : 'bg-stone-900/[0.04] dark:bg-white/5',
                    )}
                  >
                    {e}
                  </button>
                ))}
              </div>
            </Field>
            <Field label="Cover image (optional)" as="div">
              <label className="focus-ring flex cursor-pointer items-center gap-3 rounded-2xl bg-white/70 px-3 py-2.5 ring-1 ring-stone-200 transition hover:bg-white dark:bg-white/[0.04] dark:ring-white/10 dark:hover:bg-white/[0.07]">
                <span className="grid h-10 w-10 place-items-center overflow-hidden rounded-xl bg-gradient-to-br from-brand/20 to-brand-2/20">
                  {coverPreview ? <img src={coverPreview} alt="" className="h-full w-full object-cover" /> : <span className="text-xl">🍳</span>}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-semibold">{coverFile?.name ?? 'Pick an image from your phone'}</span>
                  <span className="muted text-xs">If skipped, the default bowl icon is used.</span>
                </span>
                <span className="grid h-8 w-8 place-items-center rounded-lg bg-stone-900/[0.05] text-stone-600 dark:bg-white/10 dark:text-stone-200">
                  {coverUploading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Camera className="h-4 w-4" />}
                </span>
                <input type="file" accept="image/*" className="hidden" onChange={(e) => setCoverFile(e.target.files?.[0] ?? null)} />
              </label>
            </Field>
            <div className="grid gap-4 sm:grid-cols-3">
              <Field label="Format">
                <Select value={format} onChange={(e) => setFormat(e.target.value as Format)}>
                  {FORMATS.map((f) => (
                    <option key={f.id} value={f.id}>
                      {f.label}
                    </option>
                  ))}
                </Select>
              </Field>
              <Field label="Stage">
                <Select value={stage} onChange={(e) => setStage(e.target.value as Stage)}>
                  {stages.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.emoji} {s.label}
                    </option>
                  ))}
                </Select>
              </Field>
              <Field label="Priority">
                <Select value={priority} onChange={(e) => setPriority(e.target.value as Priority)}>
                  {PRIORITIES.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.label}
                    </option>
                  ))}
                </Select>
              </Field>
            </div>
            <Field label="Platforms" as="div">
              <div className="flex flex-wrap gap-2">
                {PLATFORMS.map((p) => (
                  <Chip key={p.id} active={platforms.includes(p.id)} onClick={() => togglePlatform(p.id)}>
                    <PlatformIcon platform={p.id} colored={!platforms.includes(p.id)} /> {p.label}
                  </Chip>
                ))}
              </div>
            </Field>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Shoot date">
                <DateInput value={shootDate} onChange={(e) => setShootDate(e.target.value)} />
              </Field>
              <Field label="Publish date">
                <DateInput value={publishDate} onChange={(e) => setPublishDate(e.target.value)} />
              </Field>
            </div>
          </>
        )}

        {kind === 'task' && (
          <>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Due date">
                <DateInput value={dueDate} onChange={(e) => setDueDate(e.target.value)} />
              </Field>
              <Field label="Priority">
                <Select value={priority} onChange={(e) => setPriority(e.target.value as Priority)}>
                  {PRIORITIES.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.label}
                    </option>
                  ))}
                </Select>
              </Field>
            </div>
            <Field label="Type" as="div">
              <div className="flex flex-wrap gap-2">
                {TASK_TAGS.map((t) => (
                  <Chip key={t.id} active={tag === t.id} onClick={() => setTag(tag === t.id ? '' : t.id)}>
                    {t.emoji} {t.label}
                  </Chip>
                ))}
              </div>
            </Field>
            <Field label="Linked content (optional)">
              <Select value={contentId} onChange={(e) => setContentId(e.target.value)}>
                <option value="">— None —</option>
                {contents.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.emoji} {c.title}
                  </option>
                ))}
              </Select>
            </Field>
          </>
        )}

        {kind === 'idea' && (
          <>
            <Field label="Category" as="div">
              <div className="flex flex-wrap gap-2">
                {CATEGORIES.map((c) => (
                  <Chip key={c.id} active={category === c.id} onClick={() => setCategory(c.id)}>
                    {c.emoji} {c.label}
                  </Chip>
                ))}
              </div>
            </Field>
            <Field label="How excited are you?" as="div">
              <div className="flex gap-1">
                {[1, 2, 3, 4, 5].map((n) => (
                  <button key={n} type="button" onClick={() => setHeat(n)} aria-label={`${n} of 5`} className="p-1 transition-transform hover:scale-125">
                    <Flame className={cn('h-6 w-6', n <= heat ? 'fill-orange-400 text-orange-500' : 'text-stone-300 dark:text-stone-600')} />
                  </button>
                ))}
              </div>
            </Field>
            <Field label="Inspiration link (optional)">
              <Input type="url" value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://instagram.com/reel/…" />
            </Field>
          </>
        )}
      </form>
    </Modal>
  );
}

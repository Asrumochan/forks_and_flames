import { useState, type FormEvent } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { AnimatePresence, motion } from 'framer-motion';
import { Plus } from 'lucide-react';
import { createTask, toggleTask, uploadsFor } from '../../../lib/actions';
import { CATEGORIES, FORMATS, PLATFORMS, PRIORITIES } from '../../../lib/constants';
import { db } from '../../../lib/db';
import type { Category, Format, Platform, Priority, Task } from '../../../lib/types';
import { cn } from '../../../lib/utils';
import { DateChip, PlatformIcon } from '../../ui/domain';
import { DraftInput, DraftTextarea } from '../../ui/DraftField';
import { AnimatedCheck } from '../../ui/motion';
import { Chip, Field, Input, Select } from '../../ui/primitives';
import { SectionTitle, type TabProps } from '../shared';

export default function OverviewTab({ item, save }: TabProps) {
  const tasks = useLiveQuery(() => db.tasks.where('contentId').equals(item.id).toArray(), [item.id], [] as Task[]);
  const [taskText, setTaskText] = useState('');
  const sorted = [...tasks].sort((a, b) => Number(a.done) - Number(b.done) || (a.dueDate ?? '9').localeCompare(b.dueDate ?? '9'));

  const togglePlatform = (p: Platform) => {
    const platforms = item.platforms.includes(p) ? item.platforms.filter((x) => x !== p) : [...item.platforms, p];
    void save({ platforms, uploads: uploadsFor(platforms, item.uploads) });
  };

  const addTask = async (e: FormEvent) => {
    e.preventDefault();
    const title = taskText.trim();
    if (!title) return;
    await createTask({ title, contentId: item.id });
    setTaskText('');
  };

  return (
    <div className="space-y-7">
      <div className="grid gap-4 sm:grid-cols-3">
        <Field label="Category">
          <Select value={item.category} onChange={(e) => void save({ category: e.target.value as Category })}>
            {CATEGORIES.map((c) => (
              <option key={c.id} value={c.id}>
                {c.emoji} {c.label}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Format">
          <Select value={item.format} onChange={(e) => void save({ format: e.target.value as Format })}>
            {FORMATS.map((f) => (
              <option key={f.id} value={f.id}>
                {f.label} · {f.hint}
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
        <Field label="Shoot date">
          <Input type="date" value={item.shootDate ?? ''} onChange={(e) => void save({ shootDate: e.target.value || undefined })} />
        </Field>
        <Field label="Publish date">
          <Input type="date" value={item.publishDate ?? ''} onChange={(e) => void save({ publishDate: e.target.value || undefined })} />
        </Field>
        <Field label="Location">
          <DraftInput value={item.location ?? ''} onCommit={(v) => void save({ location: v.trim() || undefined })} placeholder="Home studio, Goa…" />
        </Field>
      </div>

      <Field label="Platforms" as="div">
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
      </Field>

      <Field label="Story / angle">
        <DraftTextarea
          value={item.description ?? ''}
          onCommit={(v) => void save({ description: v || undefined })}
          placeholder="What's the hook? Why will people stop scrolling for this?"
        />
      </Field>

      <Field label="Tags" hint="Comma separated — e.g. festive, budget, sponsored">
        <DraftInput
          value={item.tags.join(', ')}
          onCommit={(v) => void save({ tags: v.split(',').map((s) => s.trim()).filter(Boolean) })}
          placeholder="festive, monsoon, budget"
        />
      </Field>

      <section>
        <SectionTitle
          emoji="✅"
          title="Tasks for this content"
          subtitle={tasks.length ? `${tasks.filter((t) => t.done).length} of ${tasks.length} done` : 'Break it down into small wins'}
        />
        <ul className="space-y-1.5">
          <AnimatePresence initial={false}>
            {sorted.map((t) => (
              <motion.li
                key={t.id}
                layout
                initial={{ opacity: 0, y: -4 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, height: 0 }}
                className="flex items-center gap-3 rounded-xl px-2 py-1.5 hover:bg-stone-900/[0.03] dark:hover:bg-white/[0.04]"
              >
                <AnimatedCheck size={20} checked={t.done} label={t.title} onToggle={(el) => void toggleTask(t, el)} />
                <span className={cn('flex-1 text-sm', t.done && 'text-stone-400 line-through decoration-brand/60 decoration-2')}>{t.title}</span>
                <DateChip date={t.dueDate} done={t.done} />
              </motion.li>
            ))}
          </AnimatePresence>
        </ul>
        <form onSubmit={addTask} className="mt-2 flex items-center gap-2">
          <input value={taskText} onChange={(e) => setTaskText(e.target.value)} placeholder="Add a task…" className="input-base py-2" />
          <button
            type="submit"
            aria-label="Add task"
            className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-brand-gradient text-white shadow-glow transition active:scale-95"
          >
            <Plus className="h-4 w-4" />
          </button>
        </form>
      </section>

      <Field label="Notes">
        <DraftTextarea value={item.notes ?? ''} onCommit={(v) => void save({ notes: v || undefined })} placeholder="Props, references, people to tag…" />
      </Field>
    </div>
  );
}

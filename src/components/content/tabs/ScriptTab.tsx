import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useLiveQuery } from 'dexie-react-hooks';
import { ExternalLink, MonitorPlay, Plus } from 'lucide-react';
import { logActivity } from '../../../lib/actions';
import { db } from '../../../lib/db';
import { SCRIPT_TEMPLATES, TEMPLATE_MAP, htmlToText } from '../../../lib/templates';
import type { Category, Script } from '../../../lib/types';
import { nowISO, sanitizeHtml, speakTime, timeAgo, uid, wordCount } from '../../../lib/utils';
import { useUI } from '../../../store/ui';
import { EmptyState } from '../../ui/motion';
import { Button, Select } from '../../ui/primitives';
import { SectionTitle, type TabProps } from '../shared';

export function defaultTemplateFor(category: Category, format: string): string {
  const short = format === 'reel' || format === 'short';
  if (category === 'cooking') return short ? 'cooking-reel' : 'cooking-long';
  if (category === 'travel') return short ? 'travel-reel' : 'travel-vlog';
  if (category === 'foodtour') return 'foodtour';
  return 'blank';
}

export default function ScriptTab({ item }: TabProps) {
  const scripts = useLiveQuery(() => db.scripts.where('contentId').equals(item.id).toArray(), [item.id], [] as Script[]);
  const navigate = useNavigate();
  const closeContent = useUI((s) => s.closeContent);
  const openTeleprompter = useUI((s) => s.openTeleprompter);
  const [template, setTemplate] = useState(defaultTemplateFor(item.category, item.format));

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
    <div className="space-y-6">
      <SectionTitle emoji="✍️" title="Scripts" subtitle="Hooks, beats and voiceover — written in the Script Studio" />
      {scripts.length === 0 && (
        <EmptyState
          emoji="📝"
          title="No script yet"
          description="Start from a proven template — hooks, steps and CTA already laid out."
          className="py-6"
        />
      )}
      <div className="space-y-4">
        {scripts.map((s) => (
          <div key={s.id} className="overflow-hidden rounded-3xl bg-white/70 ring-1 ring-stone-200/70 dark:bg-white/[0.04] dark:ring-white/10">
            <div className="flex flex-wrap items-center justify-between gap-3 px-5 pt-4">
              <div>
                <p className="font-semibold">{s.title}</p>
                <p className="muted text-xs">
                  {s.words} words · ~{speakTime(s.words)} spoken · edited {timeAgo(s.updatedAt)}
                </p>
              </div>
              <div className="flex gap-2">
                <Button size="sm" variant="secondary" icon={<MonitorPlay className="h-3.5 w-3.5" />} onClick={() => openTeleprompter(s.id)}>
                  Teleprompter
                </Button>
                <Button size="sm" variant="primary" icon={<ExternalLink className="h-3.5 w-3.5" />} onClick={() => openInStudio(s.id)}>
                  Open
                </Button>
              </div>
            </div>
            <div
              className="prose prose-sm prose-stone mask-fade-b max-h-56 overflow-hidden px-5 pb-4 pt-2 dark:prose-invert prose-headings:font-display prose-h2:mb-1 prose-h2:mt-3 prose-h2:text-base"
              dangerouslySetInnerHTML={{ __html: sanitizeHtml(s.html) }}
            />
          </div>
        ))}
      </div>
      <div className="flex flex-col gap-2 rounded-2xl bg-brand/[0.07] p-4 ring-1 ring-brand/15 sm:flex-row sm:items-center">
        <Select value={template} onChange={(e) => setTemplate(e.target.value)} wrapperClassName="flex-1">
          {SCRIPT_TEMPLATES.map((t) => (
            <option key={t.id} value={t.id}>
              {t.emoji} {t.label} — {t.description}
            </option>
          ))}
        </Select>
        <Button variant="primary" icon={<Plus className="h-4 w-4" />} onClick={() => void create()}>
          New script
        </Button>
      </div>
    </div>
  );
}

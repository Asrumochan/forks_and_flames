import { useEffect, useState } from 'react';
import { motion } from 'framer-motion';
import { setContentStage } from '../../../lib/actions';
import { EDIT_STEPS, EDIT_STEP_MAP, STAGE_IDS } from '../../../lib/constants';
import { cn } from '../../../lib/utils';
import Checklist from '../../ui/Checklist';
import { DraftInput, DraftTextarea } from '../../ui/DraftField';
import { ProgressRing } from '../../ui/motion';
import { Button, Field } from '../../ui/primitives';
import { SectionTitle, type TabProps } from '../shared';

export default function ProductionTab({ item, save }: TabProps) {
  const [progress, setProgress] = useState(item.editing.progress);
  useEffect(() => setProgress(item.editing.progress), [item.editing.progress]);
  const currentIdx = EDIT_STEPS.findIndex((s) => s.id === item.editing.step);
  const commitProgress = () => {
    if (progress === item.editing.progress) return;
    // keep the step roughly in sync with the slider
    const step = [...EDIT_STEPS].reverse().find((s) => progress >= s.progress) ?? EDIT_STEPS[0];
    void save({ editing: { ...item.editing, progress, step: step.id } });
  };
  const beforeReady = STAGE_IDS.indexOf(item.stage) < STAGE_IDS.indexOf('ready');

  return (
    <div className="space-y-9">
      <section>
        <SectionTitle emoji="🎥" title="Shot list" subtitle="Every shot you need before you wrap" />
        <Checklist
          items={item.shots}
          onChange={(shots) => void save({ shots })}
          placeholder="e.g. Slow-mo ghee pour, drone reveal…"
          emptyText="No shots planned yet — list your hero shots, B-roll and transitions."
        />
      </section>

      <section>
        <SectionTitle emoji="✂️" title="Editing status" subtitle={`${EDIT_STEP_MAP[item.editing.step].label} · ${item.editing.progress}% done`} />
        <div className="flex flex-col gap-5 rounded-3xl bg-stone-900/[0.03] p-4 dark:bg-white/[0.03] sm:flex-row sm:items-center">
          <ProgressRing value={item.editing.progress / 100} size={92} stroke={9} label={`Editing ${item.editing.progress}% done`}>
            <div className="text-center leading-none">
              <span className="text-xl font-bold">{item.editing.progress}%</span>
              <span className="mt-1 block text-lg">{EDIT_STEP_MAP[item.editing.step].emoji}</span>
            </div>
          </ProgressRing>
          <div className="flex-1 space-y-4">
            <div className="grid grid-cols-3 gap-2 sm:grid-cols-6">
              {EDIT_STEPS.map((s, i) => {
                const reached = i <= currentIdx;
                const active = i === currentIdx;
                return (
                  <button
                    key={s.id}
                    type="button"
                    onClick={() => void save({ editing: { ...item.editing, step: s.id, progress: s.progress } })}
                    className={cn(
                      'focus-ring relative flex flex-col items-center gap-1 rounded-2xl px-1.5 py-2.5 text-center text-[11px] font-semibold transition-all',
                      reached ? 'text-stone-900 dark:text-white' : 'text-stone-400 hover:text-stone-600 dark:hover:text-stone-300',
                    )}
                  >
                    {active && (
                      <motion.span
                        layoutId={`edit-step-${item.id}`}
                        className="absolute inset-0 rounded-2xl bg-white shadow-soft ring-1 ring-brand/30 dark:bg-white/10"
                        transition={{ type: 'spring', bounce: 0.2, duration: 0.45 }}
                      />
                    )}
                    <span className={cn('relative text-lg', !reached && 'opacity-50 grayscale')}>{s.emoji}</span>
                    <span className="relative leading-tight">{s.label}</span>
                  </button>
                );
              })}
            </div>
            <label className="block">
              <span className="label-base">Fine-tune progress · {progress}%</span>
              <input
                type="range"
                min={0}
                max={100}
                step={5}
                value={progress}
                onChange={(e) => setProgress(Number(e.target.value))}
                onPointerUp={commitProgress}
                onKeyUp={commitProgress}
                onBlur={commitProgress}
                className="w-full accent-[rgb(var(--brand))]"
              />
            </label>
          </div>
        </div>

        <div className="mt-4 grid gap-4 sm:grid-cols-2">
          <Field label="Editor">
            <DraftInput
              value={item.editing.editor ?? ''}
              onCommit={(v) => void save({ editing: { ...item.editing, editor: v || undefined } })}
              placeholder="Me / freelancer name"
            />
          </Field>
          <div className="flex items-end">
            {item.editing.step === 'done' && beforeReady ? (
              <Button variant="primary" className="w-full" onClick={() => void setContentStage(item, 'ready')}>
                📦 Export done — move to Ready
              </Button>
            ) : (
              <p className="muted text-xs">Tip: mark “Exported” and this item can jump straight to your Ready column.</p>
            )}
          </div>
        </div>
        <Field label="Editing notes" className="mt-4">
          <DraftTextarea
            value={item.editing.notes ?? ''}
            onCommit={(v) => void save({ editing: { ...item.editing, notes: v || undefined } })}
            placeholder="Cut list, colour LUT, music cues, captions to add…"
          />
        </Field>
      </section>
    </div>
  );
}

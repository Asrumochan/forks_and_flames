import { useState } from 'react';
import { motion } from 'framer-motion';
import { toast } from '../../lib/toast';
import { celebrate } from '../../lib/actions';
import { useAuth } from '../../lib/auth';
import { AVATARS } from '../../lib/constants';
import { db, defaultSettings } from '../../lib/db';
import { useSettingsRow } from '../../lib/hooks';
import { seedDemo } from '../../lib/seed';
import { cn } from '../../lib/utils';
import { Modal } from '../ui/overlays';
import { Button, Field, Input } from '../ui/primitives';

export default function Onboarding() {
  const row = useSettingsRow();
  const accountName = useAuth((s) => s.user?.name);
  const [name, setName] = useState(accountName ?? '');
  const [channel, setChannel] = useState('');
  const [avatar, setAvatar] = useState('🧑‍🍳');
  const [busy, setBusy] = useState<'demo' | 'fresh' | null>(null);

  // `undefined` = still loading; only show once we know there are no settings.
  const open = row === null;

  const finish = async (withDemo: boolean) => {
    setBusy(withDemo ? 'demo' : 'fresh');
    const overrides = {
      creatorName: name.trim() || 'Creator',
      channelName: channel.trim() || 'My Food & Travel Diaries',
      avatar,
    };
    try {
      if (withDemo) await seedDemo(overrides);
      else await db.settings.put(defaultSettings(overrides));
      celebrate(undefined, true);
      toast.success(`Welcome to your studio, ${overrides.creatorName}! ✨`);
    } catch (err) {
      toast.error('Could not set things up', { description: String(err) });
    } finally {
      setBusy(null);
    }
  };

  return (
    <Modal
      open={open}
      onOpenChange={() => undefined}
      closeOnBack={false}
      size="md"
      title={
        <span>
          Welcome to <span className="text-gradient">Forks and Flames</span>
        </span>
      }
      description="Your to-do list for cooking videos: ingredients, captions, audio and every step from idea to upload."
    >
      <div className="space-y-5">
        <motion.div
          initial={{ opacity: 0, scale: 0.9 }}
          animate={{ opacity: 1, scale: 1 }}
          className="flex items-center justify-center gap-3 py-2 text-5xl"
        >
          {['🍳', '🧂', '🎬', '🚀'].map((e, i) => (
            <motion.span key={e} animate={{ y: [0, -8, 0] }} transition={{ duration: 2.4, repeat: Infinity, delay: i * 0.2 }}>
              {e}
            </motion.span>
          ))}
        </motion.div>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="What should we call you?">
            <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="Your name" autoFocus />
          </Field>
          <Field label="Channel / page name">
            <Input value={channel} onChange={(e) => setChannel(e.target.value)} placeholder="e.g. Spice & Suitcase" />
          </Field>
        </div>
        <Field label="Pick an avatar" as="div">
          <div className="flex flex-wrap gap-1.5">
            {AVATARS.map((a) => (
              <button
                key={a}
                type="button"
                onClick={() => setAvatar(a)}
                className={cn(
                  'grid h-10 w-10 place-items-center rounded-xl text-xl transition-all hover:scale-110',
                  avatar === a ? 'bg-brand/15 ring-2 ring-brand' : 'bg-stone-900/[0.04] dark:bg-white/5',
                )}
              >
                {a}
              </button>
            ))}
          </div>
        </Field>
        <div className="grid gap-3 pt-2 sm:grid-cols-2">
          <button
            type="button"
            disabled={!!busy}
            onClick={() => finish(true)}
            className="group rounded-2xl bg-brand-gradient p-4 text-left text-white shadow-glow transition hover:brightness-110 disabled:opacity-60"
          >
            <p className="text-lg font-bold">✨ Explore with demo data</p>
            <p className="mt-1 text-xs text-white/85">See the studio with sample cooking videos and to-dos. Reset anytime in Settings.</p>
          </button>
          <button
            type="button"
            disabled={!!busy}
            onClick={() => finish(false)}
            className="rounded-2xl bg-white/80 p-4 text-left ring-1 ring-stone-200 transition hover:bg-white disabled:opacity-60 dark:bg-white/5 dark:ring-white/10 dark:hover:bg-white/10"
          >
            <p className="text-lg font-bold">🌱 Start fresh</p>
            <p className="muted mt-1 text-xs">A clean, empty studio — ready for your first idea.</p>
          </button>
        </div>
        {busy && (
          <div className="flex justify-center">
            <Button variant="ghost" loading>
              Setting up your studio…
            </Button>
          </div>
        )}
      </div>
    </Modal>
  );
}

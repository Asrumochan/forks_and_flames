import { useRef, useState, type FormEvent } from 'react';
import { motion } from 'framer-motion';
import { Check, Database, Download, Eye, EyeOff, KeyRound, Monitor, Moon, Palette, Sun, Trash2, Upload, User } from 'lucide-react';
import { toast } from 'sonner';
import { DraftInput } from '../components/ui/DraftField';
import { PageHeader, Switch } from '../components/ui/motion';
import { Modal } from '../components/ui/overlays';
import { Button, Card, CardHeader, Field, Input, Kbd, Select } from '../components/ui/primitives';
import { celebrate, clearAllData, getSettings, saveSettings } from '../lib/actions';
import { useAuth, changePin } from '../lib/auth';
import { exportBackup, importBackup } from '../lib/backup';
import { ACCENTS, AVATARS } from '../lib/constants';
import { useSettings } from '../lib/hooks';
import { apiBase, checkServer, serverOf } from '../lib/notify';
import { seedDemo } from '../lib/seed';
import { pushAll } from '../lib/sync';
import type { ThemeMode } from '../lib/types';
import { cn } from '../lib/utils';
import { useUI } from '../store/ui';

const CURRENCIES = ['₹', '$', '€', '£', 'AED ', 'S$', 'A$'];

/** A reset or restore replaces the whole studio, so the server copy is replaced too. */
async function syncWholeStudio() {
  try {
    await pushAll();
  } catch {
    toast.error("Couldn't update your other devices", { description: 'The server is unreachable. Try again when you are back online.' });
  }
}

const digits4 = (v: string) => v.replace(/\D/g, '').slice(0, 4);

function ChangePin() {
  const base = apiBase(useSettings());
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [busy, setBusy] = useState(false);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      await changePin(base, current, next);
      toast.success('PIN changed. Use it next time you sign in.');
      setCurrent('');
      setNext('');
    } catch (err) {
      toast.error((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <form onSubmit={submit} className="hairline grid gap-4 border-t pt-4 sm:grid-cols-[1fr_1fr_auto] sm:items-end">
      <Field label="Current password or PIN">
        <Input type="password" required value={current} onChange={(e) => setCurrent(e.target.value)} autoComplete="current-password" />
      </Field>
      <Field label="New PIN">
        <Input
          type="password"
          inputMode="numeric"
          pattern="[0-9]{4}"
          maxLength={4}
          required
          value={next}
          onChange={(e) => setNext(digits4(e.target.value))}
          autoComplete="new-password"
          placeholder="4 digits"
        />
      </Field>
      <Button type="submit" loading={busy} disabled={next.length !== 4}>
        Change PIN
      </Button>
    </form>
  );
}

export default function Settings() {
  const settings = useSettings();
  const accountName = useAuth((s) => s.user?.name);
  const theme = useUI((s) => s.theme);
  const setTheme = useUI((s) => s.setTheme);
  const accent = useUI((s) => s.accent);
  const setAccent = useUI((s) => s.setAccent);
  const [showKey, setShowKey] = useState(false);
  const [includeFiles, setIncludeFiles] = useState(true);
  const [resetOpen, setResetOpen] = useState(false);
  const [confirmText, setConfirmText] = useState('');
  const [busy, setBusy] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  const themes: { id: ThemeMode; label: string; icon: JSX.Element; preview: string }[] = [
    { id: 'light', label: 'Light', icon: <Sun className="h-4 w-4" />, preview: 'bg-gradient-to-br from-cream-50 to-orange-100' },
    { id: 'dark', label: 'Dark', icon: <Moon className="h-4 w-4" />, preview: 'bg-gradient-to-br from-espresso-800 to-espresso-950' },
    { id: 'system', label: 'System', icon: <Monitor className="h-4 w-4" />, preview: 'bg-gradient-to-br from-cream-50 via-stone-400 to-espresso-900' },
  ];

  const testServer = async () => {
    setBusy('server');
    const h = await checkServer(serverOf(settings));
    setBusy(null);
    if (h.online) toast.success('Server is online ✅', { description: `Email ${h.channels.email ? '✓' : '✗'} · SMS ${h.channels.sms ? '✓' : '✗'} · WhatsApp ${h.channels.whatsapp ? '✓' : '✗'}` });
    else toast.error('Could not reach the server', { description: 'Is it running? Check the URL (leave blank when using npm run dev:all).' });
  };

  const doImport = async (file?: File) => {
    if (!file) return;
    setBusy('import');
    try {
      const n = await importBackup(file);
      toast.success(`Restored ${n} records 🎉`);
      void syncWholeStudio();
    } catch (err) {
      toast.error('Import failed', { description: (err as Error).message });
    } finally {
      setBusy(null);
      if (fileRef.current) fileRef.current.value = '';
    }
  };

  const reset = async (withDemo: boolean) => {
    setBusy(withDemo ? 'demo' : 'reset');
    const keep = await getSettings();
    await clearAllData();
    if (withDemo) {
      await seedDemo({
        creatorName: keep.creatorName,
        channelName: keep.channelName,
        avatar: keep.avatar,
        currency: keep.currency,
        contacts: keep.contacts,
        channels: keep.channels,
        serverUrl: keep.serverUrl,
        serverKey: keep.serverKey ?? '',
        youtubeApiKey: keep.youtubeApiKey,
      });
      celebrate(undefined, true);
      toast.success('Demo studio loaded ✨');
    } else {
      toast.success('Everything cleared — fresh start 🌱');
    }
    void syncWholeStudio();
    setBusy(null);
    setResetOpen(false);
    setConfirmText('');
  };

  return (
    <div>
      <PageHeader title="Settings" emoji="⚙️" subtitle="Make the studio yours." />
      <div className="grid gap-6 lg:grid-cols-2">
        {/* Profile */}
        <Card className="pb-5">
          <CardHeader title="Profile" subtitle="How the studio greets you" icon={<User className="h-4 w-4" />} />
          <div className="space-y-4 px-5 pt-4">
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Your name" hint={accountName ? 'Your account name, used across the studio.' : undefined}>
                {accountName ? (
                  <Input value={accountName} readOnly disabled />
                ) : (
                  <DraftInput value={settings.creatorName} onCommit={(v) => void saveSettings({ creatorName: v.trim() || 'Creator' })} />
                )}
              </Field>
              <Field label="Channel / page">
                <DraftInput value={settings.channelName} onCommit={(v) => void saveSettings({ channelName: v.trim() || 'My channel' })} />
              </Field>
            </div>
            <Field label="Avatar" as="div">
              <div className="flex flex-wrap gap-1.5">
                {AVATARS.map((a) => (
                  <button
                    key={a}
                    type="button"
                    onClick={() => void saveSettings({ avatar: a })}
                    className={cn('grid h-10 w-10 place-items-center rounded-xl text-xl transition hover:scale-110', settings.avatar === a ? 'bg-brand/15 ring-2 ring-brand' : 'bg-stone-900/[0.04] dark:bg-white/5')}
                  >
                    {a}
                  </button>
                ))}
              </div>
            </Field>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label={`Weekly posting goal · ${settings.weeklyGoal} posts`}>
                <input
                  type="range"
                  min={1}
                  max={14}
                  value={settings.weeklyGoal}
                  onChange={(e) => void saveSettings({ weeklyGoal: Number(e.target.value) })}
                  className="mt-3 w-full accent-[rgb(var(--brand))]"
                />
              </Field>
              <Field label="Currency">
                <Select value={settings.currency} onChange={(e) => void saveSettings({ currency: e.target.value })}>
                  {CURRENCIES.map((c) => (
                    <option key={c} value={c}>
                      {c.trim()}
                    </option>
                  ))}
                </Select>
              </Field>
            </div>
            {accountName && <ChangePin />}
          </div>
        </Card>

        {/* Appearance */}
        <Card className="pb-5">
          <CardHeader title="Appearance" subtitle="Theme & accent colour" icon={<Palette className="h-4 w-4" />} />
          <div className="space-y-5 px-5 pt-4">
            <div className="grid grid-cols-3 gap-3">
              {themes.map((t) => (
                <button key={t.id} type="button" onClick={() => setTheme(t.id)} className={cn('group rounded-2xl p-2 text-left ring-1 transition', theme === t.id ? 'ring-2 ring-brand' : 'ring-stone-200 hover:ring-stone-300 dark:ring-white/10')}>
                  <div className={cn('relative h-16 overflow-hidden rounded-xl', t.preview)}>
                    <div className="absolute left-2 top-2 h-2 w-10 rounded-full bg-white/70" />
                    <div className="absolute left-2 top-6 h-6 w-14 rounded-lg bg-white/50" />
                    <div className="absolute bottom-2 right-2 h-4 w-8 rounded-md bg-brand-gradient" />
                  </div>
                  <span className="mt-2 flex items-center justify-between text-xs font-semibold">
                    <span className="flex items-center gap-1.5">
                      {t.icon} {t.label}
                    </span>
                    {theme === t.id && <Check className="h-3.5 w-3.5 text-brand" />}
                  </span>
                </button>
              ))}
            </div>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              {ACCENTS.map((a) => (
                <motion.button
                  key={a.id}
                  whileHover={{ y: -2 }}
                  whileTap={{ scale: 0.96 }}
                  type="button"
                  onClick={() => setAccent(a.id)}
                  className={cn('rounded-2xl p-2 ring-1 transition', accent === a.id ? 'ring-2 ring-stone-900 dark:ring-white' : 'ring-stone-200 dark:ring-white/10')}
                >
                  <span className="block h-10 rounded-xl" style={{ background: `linear-gradient(135deg, ${a.from}, ${a.to})` }} />
                  <span className="mt-1.5 block text-[11px] font-semibold">{a.label}</span>
                </motion.button>
              ))}
            </div>
          </div>
        </Card>

        {/* Integrations */}
        <Card className="pb-5">
          <CardHeader title="Integrations" subtitle="Notification server & YouTube stats" icon={<KeyRound className="h-4 w-4" />} />
          <div className="space-y-4 px-5 pt-4">
            <Field label="Notification server URL" hint="Leave blank to use the studio's own server (the /api proxy when running locally).">
              <div className="flex gap-2">
                <DraftInput value={settings.serverUrl} onCommit={(v) => void saveSettings({ serverUrl: v.trim() })} placeholder="https://cook-api-atci.onrender.com" />
                <Button onClick={() => void testServer()} loading={busy === 'server'}>
                  Test
                </Button>
              </div>
            </Field>
            <Field label="Server key (optional)" hint="Not needed while you're signed in. Only for API_KEY access without an account.">
              <DraftInput
                value={settings.serverKey ?? ''}
                onCommit={(v) => void saveSettings({ serverKey: v.trim() })}
                type="password"
                placeholder="Leave blank for local use"
                autoComplete="off"
              />
            </Field>
            <Field
              label="YouTube Data API key (optional)"
              hint={
                <>
                  Enables “Sync YouTube” on Analytics. Create a free key in Google Cloud Console → APIs & Services → enable “YouTube Data API v3” → Credentials. Stored only in this browser.
                </>
              }
            >
              <div className="relative">
                <DraftInput
                  value={settings.youtubeApiKey}
                  onCommit={(v) => void saveSettings({ youtubeApiKey: v.trim() })}
                  type={showKey ? 'text' : 'password'}
                  placeholder="AIza…"
                  className="pr-10"
                  autoComplete="off"
                />
                <button type="button" aria-label={showKey ? 'Hide key' : 'Show key'} onClick={() => setShowKey((s) => !s)} className="absolute right-3 top-1/2 -translate-y-1/2 text-stone-400 hover:text-stone-700">
                  {showKey ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
            </Field>
          </div>
        </Card>

        {/* Data */}
        <Card className="pb-5">
          <CardHeader title="Your data" subtitle="Everything lives in this browser — back it up regularly" icon={<Database className="h-4 w-4" />} />
          <div className="space-y-4 px-5 pt-4">
            <div className="flex items-center justify-between rounded-2xl bg-stone-900/[0.03] px-4 py-3 dark:bg-white/[0.04]">
              <div>
                <p className="text-sm font-semibold">Include uploaded files</p>
                <p className="muted text-xs">Images, videos & audio — bigger file, complete backup</p>
              </div>
              <Switch checked={includeFiles} onChange={setIncludeFiles} label="Include uploaded files" />
            </div>
            <div className="flex flex-wrap gap-2">
              <Button
                variant="primary"
                icon={<Download className="h-4 w-4" />}
                loading={busy === 'export'}
                onClick={async () => {
                  setBusy('export');
                  try {
                    await exportBackup(includeFiles);
                    toast.success('Backup downloaded 💾');
                  } finally {
                    setBusy(null);
                  }
                }}
              >
                Export backup
              </Button>
              <Button icon={<Upload className="h-4 w-4" />} loading={busy === 'import'} onClick={() => fileRef.current?.click()}>
                Restore from file
              </Button>
              <input ref={fileRef} type="file" accept="application/json,.json" className="hidden" onChange={(e) => void doImport(e.target.files?.[0])} />
            </div>
            <p className="muted text-xs">Restoring replaces everything currently in the studio. Tip: move the backup file to another device to continue there.</p>
            <div className="hairline flex flex-wrap gap-2 border-t pt-4">
              <Button variant="soft" loading={busy === 'demo'} onClick={() => setResetOpen(true)}>
                ✨ Reset & load demo
              </Button>
              <Button variant="danger" icon={<Trash2 className="h-4 w-4" />} onClick={() => setResetOpen(true)}>
                Erase everything
              </Button>
            </div>
          </div>
        </Card>

        {/* Shortcuts */}
        <Card className="p-5 lg:col-span-2">
          <p className="text-[15px] font-bold">⌨️ Shortcuts & tricks</p>
          <div className="mt-3 grid gap-3 text-sm sm:grid-cols-2 lg:grid-cols-4">
            <p>
              <Kbd>Ctrl</Kbd> <Kbd>K</Kbd> <span className="muted">command palette</span>
            </p>
            <p>
              <Kbd>!high</Kbd> <Kbd>#edit</Kbd> <Kbd>@fri</Kbd> <span className="muted">smart task input</span>
            </p>
            <p>
              <Kbd>Space</Kbd> <Kbd>↑</Kbd> <Kbd>↓</Kbd> <Kbd>M</Kbd> <span className="muted">teleprompter</span>
            </p>
            <p className="muted">Drag cards on the Pipeline & Planner to reschedule.</p>
          </div>
        </Card>
      </div>

      <Modal
        open={resetOpen}
        onOpenChange={(o) => {
          setResetOpen(o);
          if (!o) setConfirmText('');
        }}
        size="sm"
        title="Start over?"
        description="This erases all content, tasks, scripts, files and stats stored in this browser. Export a backup first if you might want it back."
        footer={
          <>
            <Button variant="soft" disabled={confirmText !== 'RESET'} loading={busy === 'demo'} onClick={() => void reset(true)}>
              Reset & load demo
            </Button>
            <Button variant="danger" disabled={confirmText !== 'RESET'} loading={busy === 'reset'} onClick={() => void reset(false)}>
              Erase everything
            </Button>
          </>
        }
      >
        <Field label='Type "RESET" to confirm'>
          <Input value={confirmText} onChange={(e) => setConfirmText(e.target.value)} placeholder="RESET" autoFocus />
        </Field>
      </Modal>
    </div>
  );
}

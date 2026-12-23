import { useCallback, useEffect, useMemo, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { AnimatePresence, motion } from 'framer-motion';
import { FaWhatsapp } from 'react-icons/fa6';
import { BellRing, CheckCircle2, Mail, MessageSquare, MonitorSmartphone, RefreshCw, Send, Server, XCircle } from 'lucide-react';
import { toast } from 'sonner';
import { DraftInput } from '../components/ui/DraftField';
import { PageHeader, Segmented, Switch } from '../components/ui/motion';
import { Badge, Button, Card, CardHeader, Field, Input, Textarea } from '../components/ui/primitives';
import { saveSettings } from '../lib/actions';
import { groupPairs, latestSnapshots, perContent, totalsBetween } from '../lib/analytics';
import { db } from '../lib/db';
import { useCollabs, useContents, useMetrics, useSettings, useTasks } from '../lib/hooks';
import {
  apiBase,
  buildDailyDigest,
  buildDeadlineAlert,
  buildWeeklyReport,
  checkServer,
  mailtoLink,
  sendViaServer,
  serverOf,
  smsLink,
  whatsappLink,
  type ServerHealth,
} from '../lib/notify';
import type { Channel, NotificationLog } from '../lib/types';
import { addDaysStr, cn, nowISO, timeAgo, todayStr, uid } from '../lib/utils';

type Template = 'digest' | 'weekly' | 'deadlines' | 'custom';

const CHANNELS: { id: Channel; label: string; icon: JSX.Element; hint: string }[] = [
  { id: 'whatsapp', label: 'WhatsApp', icon: <FaWhatsapp className="h-4 w-4 text-[#25D366]" />, hint: 'Twilio WhatsApp sandbox or Business number' },
  { id: 'email', label: 'Email', icon: <Mail className="h-4 w-4 text-sky-600" />, hint: 'Any SMTP — Gmail app password, Outlook, Brevo…' },
  { id: 'sms', label: 'SMS', icon: <MessageSquare className="h-4 w-4 text-violet-600" />, hint: 'Twilio phone number' },
];

const CHANNEL_ICON: Record<NotificationLog['channel'], JSX.Element> = {
  whatsapp: <FaWhatsapp className="h-4 w-4 text-[#25D366]" />,
  email: <Mail className="h-4 w-4 text-sky-600" />,
  sms: <MessageSquare className="h-4 w-4 text-violet-600" />,
  browser: <MonitorSmartphone className="h-4 w-4 text-amber-600" />,
};

export default function Updates() {
  const settings = useSettings();
  const tasks = useTasks();
  const contents = useContents();
  const collabs = useCollabs();
  const metrics = useMetrics();
  const logs = useLiveQuery(() => db.notifications.orderBy('createdAt').reverse().limit(25).toArray(), [], [] as NotificationLog[]);
  const [health, setHealth] = useState<ServerHealth | null>(null);
  const [checking, setChecking] = useState(false);
  const [template, setTemplate] = useState<Template>('digest');
  const [subject, setSubject] = useState('');
  const [message, setMessage] = useState('');
  const [selected, setSelected] = useState<Channel[]>(['whatsapp', 'email']);
  const [sending, setSending] = useState(false);
  const [permission, setPermission] = useState(typeof Notification !== 'undefined' ? Notification.permission : 'denied');
  const base = apiBase(settings);
  const serverKey = settings.serverKey;

  const ping = useCallback(async () => {
    setChecking(true);
    setHealth(await checkServer(serverOf({ serverUrl: base, serverKey })));
    setChecking(false);
  }, [base, serverKey]);

  useEffect(() => {
    void ping();
  }, [ping]);

  const generated = useMemo(() => {
    if (template === 'digest') return buildDailyDigest(settings.creatorName, { tasks, contents, collabs });
    if (template === 'deadlines') return buildDeadlineAlert(contents);
    if (template === 'weekly') {
      const pairs = groupPairs(metrics);
      const week = totalsBetween(pairs, addDaysStr(-7), todayStr());
      const prev = totalsBetween(pairs, addDaysStr(-14), addDaysStr(-7));
      const published = contents.filter((c) => c.stage === 'published' && (c.publishedAt?.slice(0, 10) ?? c.publishDate ?? '') > addDaysStr(-7));
      const top = perContent(contents, latestSnapshots(metrics))[0];
      return buildWeeklyReport(settings.creatorName, week, prev, published, top?.item.title);
    }
    return { subject: `Update from ${settings.channelName}`, message: '' };
  }, [template, settings.creatorName, settings.channelName, tasks, contents, collabs, metrics]);

  // Refresh the editable draft when the template (or its data) changes
  useEffect(() => {
    setSubject(generated.subject);
    setMessage(generated.message);
  }, [generated]);

  const contactFor = (c: Channel) => (c === 'email' ? settings.contacts.email : c === 'sms' ? settings.contacts.phone : settings.contacts.whatsapp);
  const active = selected.filter((c) => settings.channels[c] && contactFor(c));

  const send = async () => {
    if (!message.trim()) return void toast.error('Write a message first');
    if (!active.length) return void toast.error('Add a contact and enable at least one channel');
    setSending(true);
    try {
      const results = await sendViaServer(serverOf(settings), { channels: active, to: settings.contacts, subject, message });
      for (const r of results) {
        await db.notifications.add({ id: uid(), channel: r.channel, to: contactFor(r.channel), subject, message, status: r.ok ? 'sent' : 'failed', error: r.error, createdAt: nowISO() });
      }
      const ok = results.filter((r) => r.ok).length;
      if (ok === results.length) toast.success(`Sent via ${results.map((r) => r.channel).join(', ')} 📨`);
      else toast.error(`${results.length - ok} channel(s) failed`, { description: results.filter((r) => !r.ok).map((r) => `${r.channel}: ${r.error}`).join(' · ') });
    } catch (err) {
      toast.error('Notification server is not reachable', { description: 'Use the quick-send buttons below, or start the server (see README).' });
    } finally {
      setSending(false);
    }
  };

  const quickSend = async (c: Channel) => {
    const to = contactFor(c);
    if (!to) return void toast.error(`Add your ${c === 'email' ? 'email' : 'number'} first`);
    const url = c === 'whatsapp' ? whatsappLink(to, message) : c === 'sms' ? smsLink(to, message) : mailtoLink(to, subject, message);
    window.open(url, '_blank', 'noopener');
    await db.notifications.add({ id: uid(), channel: c, to, subject, message, status: 'fallback', createdAt: nowISO() });
  };

  const enableBrowser = async () => {
    if (typeof Notification === 'undefined') return void toast.error('This browser does not support notifications');
    const p = await Notification.requestPermission();
    setPermission(p);
    if (p === 'granted') {
      await saveSettings({ automation: { ...settings.automation, browserReminders: true } });
      new Notification('🔔 Reminders on', { body: 'We will nudge you about tasks, shoots and publishes due today.', icon: `${import.meta.env.BASE_URL}favicon.svg` });
    }
  };

  const setAutomation = (changes: Partial<typeof settings.automation>) => void saveSettings({ automation: { ...settings.automation, ...changes } });

  return (
    <div>
      <PageHeader title="Updates & reminders" emoji="🔔" subtitle="Get your digest, deadlines and weekly numbers on WhatsApp, SMS or email." />

      <div className="grid gap-6 lg:grid-cols-[1fr_380px]">
        <div className="space-y-6">
          {/* Compose */}
          <Card className="pb-5">
            <CardHeader title="Send an update" subtitle="Pick a template, tweak the text, send it anywhere" icon={<Send className="h-4 w-4" />} />
            <div className="space-y-4 px-5 pt-4">
              <Segmented<Template>
                layoutId="notify-template"
                value={template}
                onChange={setTemplate}
                options={[
                  { value: 'digest', label: '☀️ Daily digest' },
                  { value: 'weekly', label: '📊 Weekly report' },
                  { value: 'deadlines', label: '⏰ Deadlines' },
                  { value: 'custom', label: '✍️ Custom' },
                ]}
              />
              <Field label="Subject (email)">
                <Input value={subject} onChange={(e) => setSubject(e.target.value)} />
              </Field>
              <Field label="Message" hint={`${message.length} characters · WhatsApp & SMS get plain text, email gets this as the body`}>
                <Textarea value={message} onChange={(e) => setMessage(e.target.value)} rows={11} className="font-mono text-base sm:text-[13px]" placeholder="Write your update…" />
              </Field>
              <div className="flex flex-wrap items-center gap-2">
                {CHANNELS.map((c) => {
                  const on = selected.includes(c.id);
                  const usable = settings.channels[c.id] && !!contactFor(c.id);
                  return (
                    <button
                      key={c.id}
                      type="button"
                      aria-pressed={on}
                      onClick={() => setSelected((s) => (on ? s.filter((x) => x !== c.id) : [...s, c.id]))}
                      className={cn(
                        'inline-flex items-center gap-2 rounded-full px-3 py-1.5 text-xs font-semibold ring-1 ring-inset transition',
                        on ? 'bg-stone-900 text-white ring-stone-900 dark:bg-white dark:text-stone-900' : 'ring-stone-200 hover:bg-stone-900/5 dark:ring-white/10',
                        !usable && 'opacity-50',
                      )}
                      title={usable ? '' : 'Add the contact & enable this channel on the right'}
                    >
                      {c.icon} {c.label}
                    </button>
                  );
                })}
                <Button variant="primary" className="ml-auto" icon={<Send className="h-4 w-4" />} loading={sending} disabled={!health?.online} onClick={() => void send()}>
                  Send via server
                </Button>
              </div>
              <div className="rounded-2xl bg-stone-900/[0.03] p-4 dark:bg-white/[0.04]">
                <p className="text-xs font-semibold text-stone-600 dark:text-stone-300">⚡ Quick send — works without the server (opens the app with your message ready)</p>
                <div className="mt-3 flex flex-wrap gap-2">
                  <Button size="sm" icon={<FaWhatsapp className="h-4 w-4 text-[#25D366]" />} onClick={() => void quickSend('whatsapp')}>
                    WhatsApp
                  </Button>
                  <Button size="sm" icon={<MessageSquare className="h-4 w-4 text-violet-600" />} onClick={() => void quickSend('sms')}>
                    SMS
                  </Button>
                  <Button size="sm" icon={<Mail className="h-4 w-4 text-sky-600" />} onClick={() => void quickSend('email')}>
                    Email
                  </Button>
                </div>
              </div>
            </div>
          </Card>

          {/* History */}
          <Card className="pb-4">
            <CardHeader title="History" subtitle="Everything sent from the studio" icon={<BellRing className="h-4 w-4" />} />
            <ul className="mt-3 space-y-1 px-4">
              <AnimatePresence initial={false}>
                {logs.map((l) => (
                  <motion.li key={l.id} layout initial={{ opacity: 0, y: -6 }} animate={{ opacity: 1, y: 0 }} className="flex items-start gap-3 rounded-2xl px-2 py-2.5 hover:bg-stone-900/[0.03] dark:hover:bg-white/[0.04]">
                    <span className="mt-0.5 grid h-8 w-8 shrink-0 place-items-center rounded-full bg-stone-900/[0.04] dark:bg-white/[0.06]">{CHANNEL_ICON[l.channel]}</span>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-semibold">{l.subject ?? l.message.split('\n')[0]}</p>
                      <p className="muted truncate text-xs">{l.error ? `⚠️ ${l.error}` : l.message.split('\n').slice(0, 2).join(' · ')}</p>
                    </div>
                    <div className="flex shrink-0 flex-col items-end gap-1">
                      <Badge
                        className={cn(
                          l.status === 'sent' && 'bg-emerald-500/10 text-emerald-700 ring-emerald-500/20 dark:text-emerald-300',
                          l.status === 'failed' && 'bg-rose-500/10 text-rose-700 ring-rose-500/20 dark:text-rose-300',
                          l.status === 'fallback' && 'bg-sky-500/10 text-sky-700 ring-sky-500/20 dark:text-sky-300',
                        )}
                      >
                        {l.status === 'sent' ? <CheckCircle2 className="h-3 w-3" /> : l.status === 'failed' ? <XCircle className="h-3 w-3" /> : <Send className="h-3 w-3" />}
                        {l.status === 'fallback' ? 'Opened app' : l.status === 'sent' ? 'Sent' : 'Failed'}
                      </Badge>
                      <span className="muted text-[11px]">{timeAgo(l.createdAt)}</span>
                    </div>
                  </motion.li>
                ))}
              </AnimatePresence>
              {logs.length === 0 && <p className="muted py-6 text-center text-sm">Nothing sent yet.</p>}
            </ul>
          </Card>
        </div>

        <div className="space-y-6">
          {/* Server status */}
          <Card className="p-5">
            <div className="flex items-center justify-between">
              <p className="flex items-center gap-2 text-[15px] font-bold">
                <Server className="h-4 w-4 text-brand" /> Notification server
              </p>
              <Button variant="ghost" size="icon-sm" aria-label="Re-check server" onClick={() => void ping()}>
                <RefreshCw className={cn('h-4 w-4', checking && 'animate-spin')} />
              </Button>
            </div>
            <div className="mt-3 flex items-center gap-2.5">
              <span className="relative flex h-3 w-3">
                {health?.online && <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-75" />}
                <span className={cn('relative inline-flex h-3 w-3 rounded-full', health?.online ? 'bg-emerald-500' : 'bg-stone-400')} />
              </span>
              <span className="text-sm font-semibold">{health === null ? 'Checking…' : health.online ? 'Online' : 'Offline'}</span>
              <span className="muted truncate text-xs">{base || 'same origin (/api)'}</span>
            </div>
            {health?.online ? (
              <div className="mt-3 flex flex-wrap gap-1.5">
                {CHANNELS.map((c) => (
                  <Badge
                    key={c.id}
                    className={health.channels[c.id] ? 'bg-emerald-500/10 text-emerald-700 ring-emerald-500/20 dark:text-emerald-300' : 'bg-stone-500/10 text-stone-500 ring-stone-500/20'}
                  >
                    {health.channels[c.id] ? <CheckCircle2 className="h-3 w-3" /> : <XCircle className="h-3 w-3" />} {c.label} {health.channels[c.id] ? 'ready' : 'not configured'}
                  </Badge>
                ))}
              </div>
            ) : (
              <p className="muted mt-3 text-xs leading-relaxed">
                Start it with <code className="rounded bg-stone-900/5 px-1 py-0.5 dark:bg-white/10">npm run server</code> after adding your Twilio / SMTP keys to <code className="rounded bg-stone-900/5 px-1 py-0.5 dark:bg-white/10">server/.env</code>. Until then, quick-send still works.
              </p>
            )}
          </Card>

          {/* Contacts & channels */}
          <Card className="p-5">
            <p className="text-[15px] font-bold">📇 Where should updates go?</p>
            <div className="mt-4 space-y-4">
              {CHANNELS.map((c) => (
                <div key={c.id}>
                  <div className="mb-1.5 flex items-center justify-between">
                    <span className="flex items-center gap-2 text-sm font-semibold">
                      {c.icon} {c.label}
                    </span>
                    <Switch checked={settings.channels[c.id]} onChange={(v) => void saveSettings({ channels: { ...settings.channels, [c.id]: v } })} label={`Enable ${c.label}`} />
                  </div>
                  <DraftInput
                    value={contactFor(c.id)}
                    onCommit={(v) => {
                      const key = c.id === 'email' ? 'email' : c.id === 'sms' ? 'phone' : 'whatsapp';
                      void saveSettings({ contacts: { ...settings.contacts, [key]: v.trim() } });
                    }}
                    type={c.id === 'email' ? 'email' : 'tel'}
                    placeholder={c.id === 'email' ? 'you@example.com' : '+91 98765 43210'}
                    className="py-2"
                  />
                  <p className="muted mt-1 text-[11px]">{c.hint}</p>
                </div>
              ))}
            </div>
          </Card>

          {/* Automation */}
          <Card className="p-5">
            <p className="text-[15px] font-bold">🤖 Automatic updates</p>
            <p className="muted text-xs">Sent by the server even when this tab is closed.</p>
            <div className="mt-4 space-y-4">
              <div className="flex items-center justify-between gap-3">
                <div>
                  <p className="text-sm font-semibold">☀️ Morning digest</p>
                  <p className="muted text-xs">Tasks, shoots, publishes & brand deadlines</p>
                </div>
                <Switch checked={settings.automation.dailyDigest} onChange={(v) => setAutomation({ dailyDigest: v })} label="Daily digest" />
              </div>
              {settings.automation.dailyDigest && (
                <Field label="Send at">
                  <Input type="time" value={settings.automation.digestTime} onChange={(e) => setAutomation({ digestTime: e.target.value })} className="py-2" />
                </Field>
              )}
              <div className="flex items-center justify-between gap-3">
                <div>
                  <p className="text-sm font-semibold">⏰ Deadline alerts</p>
                  <p className="muted text-xs">Before a shoot or publish date</p>
                </div>
                <Switch checked={settings.automation.deadlineAlerts} onChange={(v) => setAutomation({ deadlineAlerts: v })} label="Deadline alerts" />
              </div>
              {settings.automation.deadlineAlerts && (
                <Field label="How far ahead">
                  <select value={settings.automation.hoursBefore} onChange={(e) => setAutomation({ hoursBefore: Number(e.target.value) })} className="input-base py-2">
                    {[3, 6, 12, 24, 48].map((h) => (
                      <option key={h} value={h}>
                        {h} hours before
                      </option>
                    ))}
                  </select>
                </Field>
              )}
              <div className="hairline border-t pt-4">
                <div className="flex items-center justify-between gap-3">
                  <div>
                    <p className="text-sm font-semibold">🖥️ Browser reminders</p>
                    <p className="muted text-xs">{permission === 'granted' ? 'Pop-ups while the studio is open' : 'Needs your permission'}</p>
                  </div>
                  {permission === 'granted' ? (
                    <Switch checked={settings.automation.browserReminders} onChange={(v) => setAutomation({ browserReminders: v })} label="Browser reminders" />
                  ) : (
                    <Button size="sm" variant="soft" onClick={() => void enableBrowser()}>
                      Allow
                    </Button>
                  )}
                </div>
              </div>
            </div>
          </Card>
        </div>
      </div>
    </div>
  );
}

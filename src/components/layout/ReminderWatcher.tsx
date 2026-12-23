import { useEffect, useRef } from 'react';
import { db } from '../../lib/db';
import { useCollabs, useContents, useNow, useSettings, useTasks } from '../../lib/hooks';
import { serverOf, syncToServer } from '../../lib/notify';
import { nowISO, todayStr, uid } from '../../lib/utils';

const NOTIFIED_KEY = 'ww-notified';

function alreadyNotified(key: string): boolean {
  try {
    const list: string[] = JSON.parse(localStorage.getItem(NOTIFIED_KEY) || '[]');
    return list.includes(key);
  } catch {
    return false;
  }
}

function markNotified(key: string) {
  try {
    const list: string[] = JSON.parse(localStorage.getItem(NOTIFIED_KEY) || '[]');
    localStorage.setItem(NOTIFIED_KEY, JSON.stringify([...list.slice(-200), key]));
  } catch {
    /* storage full or blocked — reminders just repeat */
  }
}

/**
 * Invisible helper:
 * 1. Browser notifications for today's tasks / publishes while the studio is open.
 * 2. Keeps the optional notification server in sync so it can send WhatsApp / SMS /
 *    email digests even when this tab is closed.
 */
export default function ReminderWatcher() {
  const settings = useSettings();
  const tasks = useTasks();
  const contents = useContents();
  const collabs = useCollabs();
  const now = useNow(60_000);
  const syncTimer = useRef<number>();

  // 1 — in-browser reminders
  useEffect(() => {
    if (!settings.automation.browserReminders) return;
    if (typeof Notification === 'undefined' || Notification.permission !== 'granted') return;
    const today = todayStr();
    const due = [
      ...tasks.filter((t) => !t.done && t.dueDate === today).map((t) => ({ key: `task:${t.id}:${today}`, title: '✅ Task due today', body: t.title })),
      ...contents
        .filter((c) => c.stage !== 'published' && c.publishDate === today)
        .map((c) => ({ key: `pub:${c.id}:${today}`, title: '🚀 Publishing today', body: c.title })),
      ...contents
        .filter((c) => c.shootDate === today)
        .map((c) => ({ key: `shoot:${c.id}:${today}`, title: '🎬 Shoot day!', body: c.title })),
    ];
    for (const d of due) {
      if (alreadyNotified(d.key)) continue;
      try {
        new Notification(d.title, { body: d.body, icon: `${import.meta.env.BASE_URL}favicon.svg`, tag: d.key });
        markNotified(d.key);
        void db.notifications.add({ id: uid(), channel: 'browser', subject: d.title, message: d.body, status: 'sent', createdAt: nowISO() });
      } catch {
        /* some mobile browsers only allow notifications from a service worker */
      }
    }
  }, [tasks, contents, settings.automation.browserReminders, now]);

  // 2 — server sync (debounced; silently skipped when the server is offline)
  useEffect(() => {
    const a = settings.automation;
    if (!a.dailyDigest && !a.deadlineAlerts) return;
    window.clearTimeout(syncTimer.current);
    syncTimer.current = window.setTimeout(() => {
      void syncToServer(serverOf(settings), {
        creatorName: settings.creatorName,
        contacts: settings.contacts,
        channels: settings.channels,
        automation: settings.automation,
        timezoneOffset: new Date().getTimezoneOffset(),
        snapshot: {
          tasks: tasks.map((t) => ({ id: t.id, title: t.title, dueDate: t.dueDate, done: t.done })),
          contents: contents.map((c) => ({ id: c.id, title: c.title, stage: c.stage, shootDate: c.shootDate, publishDate: c.publishDate })),
          collabs: collabs.map((c) => ({ id: c.id, brand: c.brand, status: c.status, dueDate: c.dueDate })),
        },
      }).catch(() => undefined);
    }, 2500);
    return () => window.clearTimeout(syncTimer.current);
  }, [settings, tasks, contents, collabs]);

  return null;
}

import cron from 'node-cron';
import { sendAll } from './channels.js';
import { loadState, saveState } from './store.js';

/** Wall-clock time in the creator's timezone (the browser sends getTimezoneOffset()). */
function localNow(offsetMinutes = 0) {
  const d = new Date(Date.now() - offsetMinutes * 60_000);
  const date = d.toISOString().slice(0, 10);
  const hhmm = d.toISOString().slice(11, 16);
  return { date, hhmm, ms: d.getTime() };
}

/** "Local" epoch for a yyyy-MM-dd date at a given hour — comparable with localNow().ms. */
const localMs = (date, hour = 9) => Date.parse(`${date}T${String(hour).padStart(2, '0')}:00:00Z`);

function daysBetween(from, to) {
  return Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000);
}

function friendly(today, date) {
  const d = daysBetween(today, date);
  if (d === 0) return 'today';
  if (d === 1) return 'tomorrow';
  if (d === -1) return 'yesterday';
  if (d < 0) return `${-d} days ago`;
  return `in ${d} days`;
}

export function buildDigest(state, today) {
  const { tasks = [], contents = [], collabs = [] } = state.snapshot ?? {};
  const open = tasks.filter((t) => !t.done);
  const dueToday = open.filter((t) => t.dueDate === today);
  const overdue = open.filter((t) => t.dueDate && t.dueDate < today);
  const soon = contents
    .filter((c) => c.stage !== 'published')
    .flatMap((c) => [
      c.shootDate && { date: c.shootDate, text: `🎬 Shoot: ${c.title}` },
      c.publishDate && { date: c.publishDate, text: `🚀 Publish: ${c.title}` },
    ])
    .filter((x) => x && daysBetween(today, x.date) >= 0 && daysBetween(today, x.date) <= 3)
    .sort((a, b) => a.date.localeCompare(b.date));
  const editing = contents.filter((c) => c.stage === 'edit');
  const deals = collabs.filter((d) => d.dueDate && d.status !== 'paid' && daysBetween(today, d.dueDate) <= 5);

  const lines = [`☀️ Good morning ${state.creatorName || 'creator'}! Your studio digest for ${today}.`, ''];
  lines.push(`✅ Today: ${dueToday.length} task${dueToday.length === 1 ? '' : 's'}`);
  dueToday.slice(0, 6).forEach((t) => lines.push(`   • ${t.title}`));
  if (overdue.length) {
    lines.push(`⚠️ Overdue: ${overdue.length}`);
    overdue.slice(0, 4).forEach((t) => lines.push(`   • ${t.title} (${friendly(today, t.dueDate)})`));
  }
  if (soon.length) {
    lines.push('', '📆 Next 3 days');
    soon.slice(0, 6).forEach((s) => lines.push(`   • ${friendly(today, s.date)} — ${s.text}`));
  }
  if (editing.length) {
    lines.push('', `✂️ On the editing desk: ${editing.map((c) => c.title).slice(0, 4).join(', ')}`);
  }
  if (deals.length) {
    lines.push('', '💼 Brand deadlines');
    deals.forEach((d) => lines.push(`   • ${d.brand} — ${friendly(today, d.dueDate)}`));
  }
  lines.push('', 'Have a delicious day of creating! 🍳✈️');
  return { subject: `Your studio digest — ${today}`, message: lines.join('\n') };
}

const enabledChannels = (state) => Object.entries(state.channels ?? {}).filter(([, on]) => on).map(([c]) => c);

export function nextDigestAt(state) {
  const a = state.automation;
  if (!a?.dailyDigest || !a.digestTime) return null;
  const now = localNow(state.timezoneOffset);
  const date = now.hhmm < a.digestTime && state.sent?.digest !== now.date ? now.date : new Date(Date.parse(`${now.date}T00:00:00Z`) + 86_400_000).toISOString().slice(0, 10);
  return `${date} ${a.digestTime} (your time)`;
}

async function tick() {
  const state = await loadState();
  const a = state.automation;
  if (!a || !state.snapshot) return;
  const channels = enabledChannels(state);
  if (!channels.length) return;
  const now = localNow(state.timezoneOffset);
  let dirty = false;

  // 1 — morning digest (sent once per day, at or after the chosen time)
  if (a.dailyDigest && a.digestTime && now.hhmm >= a.digestTime && state.sent.digest !== now.date) {
    const { subject, message } = buildDigest(state, now.date);
    const results = await sendAll(channels, state.contacts, subject, message);
    state.sent.digest = now.date;
    dirty = true;
    console.log(`[digest] ${now.date}`, results.map((r) => `${r.channel}:${r.ok ? 'ok' : r.error}`).join(' '));
  }

  // 2 — deadline alerts (each event alerts once, `hoursBefore` ahead of 9am on the day)
  if (a.deadlineAlerts) {
    const windowMs = (Number(a.hoursBefore) || 24) * 3_600_000;
    const due = [];
    for (const c of state.snapshot.contents ?? []) {
      const events = [];
      if (c.shootDate) events.push({ key: `shoot:${c.id}:${c.shootDate}`, date: c.shootDate, text: `🎬 Shoot “${c.title}”` });
      if (c.publishDate && c.stage !== 'published') events.push({ key: `publish:${c.id}:${c.publishDate}`, date: c.publishDate, text: `🚀 Publish “${c.title}”` });
      for (const e of events) {
        const at = localMs(e.date);
        if (now.ms >= at - windowMs && now.ms <= at + 12 * 3_600_000 && !state.sent[e.key]) due.push(e);
      }
    }
    for (const d of state.snapshot.collabs ?? []) {
      if (!d.dueDate || d.status === 'paid') continue;
      const key = `deal:${d.id}:${d.dueDate}`;
      const at = localMs(d.dueDate);
      if (now.ms >= at - windowMs && now.ms <= at + 12 * 3_600_000 && !state.sent[key]) due.push({ key, date: d.dueDate, text: `💼 ${d.brand} deliverable` });
    }
    if (due.length) {
      const message = ['⏰ Coming up', '', ...due.map((e) => `• ${e.text} — ${friendly(now.date, e.date)}`), '', 'You’ve got this! ✨'].join('\n');
      const results = await sendAll(channels, state.contacts, `Heads up: ${due.length} deadline${due.length > 1 ? 's' : ''}`, message);
      due.forEach((e) => (state.sent[e.key] = new Date().toISOString()));
      dirty = true;
      console.log(`[alerts] ${due.length} event(s)`, results.map((r) => `${r.channel}:${r.ok ? 'ok' : r.error}`).join(' '));
    }
  }

  if (dirty) await saveState(state);
}

export function startScheduler() {
  cron.schedule('* * * * *', () => {
    tick().catch((err) => console.error('[scheduler]', err));
  });
  console.log('⏰ Scheduler running (checks every minute)');
}

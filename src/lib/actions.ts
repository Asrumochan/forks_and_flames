import confetti from 'canvas-confetti';
import type { Table } from 'dexie';
import { toast } from 'sonner';
import { useUI } from '../store/ui';
import { CATEGORY_MAP, STAGE_MAP, STARTER_TODOS } from './constants';
import { db, defaultSettings, patchRow } from './db';
import type {
  ActivityKind,
  AppSettings,
  ContentItem,
  Idea,
  Platform,
  Stage,
  Task,
  UploadInfo,
} from './types';
import { cssVarHex, nowISO, todayStr, uid } from './utils';

// ───────────────────────── Celebrations ─────────────────────────
export function celebrate(origin?: { x: number; y: number }, big = false) {
  const colors = [cssVarHex('--brand'), cssVarHex('--brand-2', '#e8506c'), '#fbbf24', '#fff7ed'];
  const base = { colors, disableForReducedMotion: true, zIndex: 9999, scalar: 0.95 };
  confetti({
    ...base,
    particleCount: big ? 140 : 60,
    spread: big ? 100 : 62,
    startVelocity: big ? 46 : 30,
    ticks: 220,
    origin: origin ?? { x: 0.5, y: 0.6 },
  });
  if (big) {
    window.setTimeout(() => {
      confetti({ ...base, particleCount: 70, angle: 60, spread: 70, origin: { x: 0, y: 0.75 } });
      confetti({ ...base, particleCount: 70, angle: 120, spread: 70, origin: { x: 1, y: 0.75 } });
    }, 200);
  }
}

export function originOf(el?: Element | null): { x: number; y: number } | undefined {
  if (!el) return undefined;
  const r = el.getBoundingClientRect();
  return { x: (r.left + r.width / 2) / window.innerWidth, y: (r.top + r.height / 2) / window.innerHeight };
}

// ───────────────────────── Activity feed ─────────────────────────
export async function logActivity(emoji: string, text: string, kind: ActivityKind = 'other') {
  await db.activity.add({ id: uid(), emoji, text, kind, createdAt: nowISO() });
  const count = await db.activity.count();
  if (count > 300) {
    const old = await db.activity.orderBy('createdAt').limit(count - 300).primaryKeys();
    await db.activity.bulkDelete(old);
  }
}

// ───────────────────────── Settings ─────────────────────────
export async function getSettings(): Promise<AppSettings> {
  return (await db.settings.get('app')) ?? defaultSettings();
}

export async function saveSettings(changes: Partial<AppSettings>) {
  const current = await getSettings();
  await db.settings.put({ ...current, ...changes, id: 'app' });
}

// ───────────────────────── Generic delete with undo ─────────────────────────
export async function deleteWithUndo<T extends { id: string }>(table: Table<T, string>, item: T, label: string) {
  await table.delete(item.id);
  toast(`Deleted ${label}`, {
    action: {
      label: 'Undo',
      onClick: () => {
        void table.put(item);
      },
    },
  });
}

// ───────────────────────── Content ─────────────────────────
export function uploadsFor(platforms: Platform[], existing: UploadInfo[] = []): UploadInfo[] {
  return platforms.map((p) => existing.find((u) => u.platform === p) ?? { platform: p, state: 'none' as const });
}

export function newContent(partial: Partial<ContentItem> = {}): ContentItem {
  const now = nowISO();
  const item: ContentItem = {
    id: uid(),
    title: 'Untitled video',
    emoji: '🍳',
    category: 'cooking',
    format: 'reel',
    stage: 'idea',
    order: Date.now(),
    priority: 'medium',
    platforms: ['instagram', 'youtube'],
    tags: [],
    editing: { step: 'not-started', progress: 0 },
    uploads: [],
    shots: [],
    audioIds: [],
    createdAt: now,
    updatedAt: now,
    ...partial,
  };
  item.uploads = uploadsFor(item.platforms, item.uploads);
  return item;
}

export async function createContent(partial: Partial<ContentItem>, options: { starterTodos?: boolean } = {}): Promise<ContentItem> {
  const item = newContent(partial);
  await db.contents.add(item);
  if (options.starterTodos) await addStarterTodos(item);
  await logActivity(item.emoji, `Added “${item.title}” to ${STAGE_MAP[item.stage].label}`, 'create');
  return item;
}

/** Adds the standard cooking-video to-dos to a video, dated from its shoot / publish dates. */
export async function addStarterTodos(item: ContentItem) {
  const dates = { shoot: item.shootDate, publish: item.publishDate };
  const base = Date.now();
  await db.tasks.bulkAdd(
    STARTER_TODOS.map((t, i) => ({
      id: uid(),
      title: t.title,
      tag: t.tag,
      dueDate: t.due ? dates[t.due] : undefined,
      contentId: item.id,
      done: false,
      priority: 'medium' as const,
      order: base + i,
      createdAt: nowISO(),
    })),
  );
}

/** A video's progress: its to-dos, ticked ingredients and planned shots, counted together. */
export function videoProgress(item: ContentItem, tasks: Task[]): { done: number; total: number } {
  const ingredients = item.recipe?.ingredients ?? [];
  const have = new Set(item.recipe?.have ?? []);
  return {
    done: tasks.filter((t) => t.done).length + ingredients.filter((i) => have.has(i)).length + item.shots.filter((s) => s.done).length,
    total: tasks.length + ingredients.length + item.shots.length,
  };
}

export async function updateContent(id: string, changes: Partial<ContentItem>) {
  await patchRow(db.contents, id, { ...changes, updatedAt: nowISO() });
}

export async function setContentStage(item: ContentItem, stage: Stage, order?: number) {
  if (item.stage === stage && order === undefined) return;
  const changes: Partial<ContentItem> = { stage, updatedAt: nowISO() };
  if (order !== undefined) changes.order = order;
  const becamePublished = stage === 'published' && item.stage !== 'published';
  if (becamePublished) {
    changes.publishedAt = nowISO();
    if (!item.publishDate) changes.publishDate = todayStr();
  }
  await patchRow(db.contents, item.id, changes);
  if (item.stage !== stage) {
    await logActivity(
      STAGE_MAP[stage].emoji,
      `“${item.title}” moved to ${STAGE_MAP[stage].label}`,
      becamePublished ? 'publish' : 'stage',
    );
    if (becamePublished) {
      celebrate(undefined, true);
      toast.success('Published! 🚀', { description: item.title });
    }
  }
}

export async function deleteContent(item: ContentItem) {
  if (useUI.getState().contentId === item.id) useUI.getState().closeContent();
  await deleteWithUndo(db.contents, item, `“${item.title}”`);
}

// ───────────────────────── Tasks ─────────────────────────
export async function createTask(partial: Partial<Task> & { title: string }): Promise<Task> {
  const task: Task = {
    id: uid(),
    done: false,
    priority: 'medium',
    order: Date.now(),
    createdAt: nowISO(),
    ...partial,
  };
  await db.tasks.add(task);
  return task;
}

export async function toggleTask(task: Task, el?: Element | null) {
  const done = !task.done;
  await patchRow(db.tasks, task.id, { done, completedAt: done ? nowISO() : undefined });
  if (done) {
    celebrate(originOf(el));
    await logActivity('✅', `Completed “${task.title}”`, 'task');
  }
}

// ───────────────────────── Ideas ─────────────────────────
export async function promoteIdea(idea: Idea) {
  const item = await createContent({
    title: idea.text.length > 90 ? `${idea.text.slice(0, 87)}…` : idea.text,
    category: idea.category,
    emoji: CATEGORY_MAP[idea.category].emoji,
    stage: 'idea',
    tags: idea.tags,
    inspiration: idea.url ? [{ id: uid(), url: idea.url }] : undefined,
  }, { starterTodos: true });
  await patchRow(db.ideas, idea.id, { promoted: true });
  toast.success('Added to your videos ✨', {
    description: item.title,
    action: { label: 'Open', onClick: () => useUI.getState().openContent(item.id) },
  });
}

// ───────────────────────── Danger zone ─────────────────────────
export async function clearAllData() {
  await db.transaction('rw', db.tables, async () => {
    await Promise.all(db.tables.map((t) => t.clear()));
  });
}

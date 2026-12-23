import confetti from 'canvas-confetti';
import { toast } from './toast';
import { useUI } from '../store/ui';
import { BUILT_IN_STAGES, CATEGORY_MAP, DEFAULT_STAGES, STARTER_TODOS } from './constants';
import { db, defaultSettings, patchRow, type Table } from './db';
import type {
  AppSettings,
  ContentItem,
  Idea,
  PipelineStage,
  Platform,
  Stage,
  StageColor,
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

// ───────────────────────── Settings ─────────────────────────
export async function getSettings(): Promise<AppSettings> {
  return (await db.settings.get('app')) ?? defaultSettings();
}

export async function saveSettings(changes: Partial<AppSettings>) {
  const current = await getSettings();
  await db.settings.put({ ...current, ...changes, id: 'app' });
}

// ───────────────────────── Generic delete with undo ─────────────────────────
export async function deleteWithUndo<T extends { id: string }>(table: Table<T>, item: T, label: string) {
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
  if (becamePublished) {
    celebrate(undefined, true);
    toast.success('Published! 🚀', { description: item.title });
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
  if (done) celebrate(originOf(el));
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

// ───────────────────────── Pipeline stages ─────────────────────────
/** Gives the account the default stages if it has none yet. */
export async function ensurePipeline() {
  if ((await db.pipeline.count()) > 0) return;
  const now = nowISO();
  await db.pipeline.bulkPut(DEFAULT_STAGES.map((s) => ({ ...s, createdAt: now })));
}

const COLOR_CYCLE: StageColor[] = ['orange', 'sky', 'violet', 'emerald', 'rose', 'amber', 'teal', 'stone'];

/** Just the saved fields (the screens pass stages with extra display-only fields). */
function toStageRow({ id, label, emoji, hint, color, order, createdAt }: PipelineStage): PipelineStage {
  return { id, label, emoji, hint, color, order, createdAt: createdAt || nowISO() };
}

/** Renames / re-colours a stage. */
export async function updateStage(stage: PipelineStage, changes: Partial<Pick<PipelineStage, 'label' | 'emoji' | 'color' | 'hint'>>) {
  const current = (await db.pipeline.get(stage.id)) ?? stage;
  await db.pipeline.put(toStageRow({ ...current, ...changes }));
}

/** Adds a stage just before Published. */
export async function addStage(label: string, stages: PipelineStage[]) {
  const ordered = [...stages];
  const published = ordered.findIndex((s) => s.id === 'published');
  const index = published >= 0 ? published : ordered.length;
  const stage: PipelineStage = {
    id: uid(),
    label: label.trim() || 'New stage',
    emoji: '⭐',
    color: COLOR_CYCLE[stages.length % COLOR_CYCLE.length],
    order: index,
    createdAt: nowISO(),
  };
  ordered.splice(index, 0, stage);
  await db.pipeline.put(stage);
  await saveStageOrder(ordered);
}

/** Saves the stages in this order (only rows whose position changed are written). */
export async function saveStageOrder(stages: PipelineStage[]) {
  const rows: PipelineStage[] = [];
  for (let order = 0; order < stages.length; order++) {
    const current = (await db.pipeline.get(stages[order].id)) ?? stages[order];
    if (current.order !== order || !current.createdAt) rows.push(toStageRow({ ...current, order }));
  }
  await db.pipeline.bulkPut(rows);
}

/** Deletes an added stage; its videos move to the stage before it. Built-in stages can only be renamed. */
export async function deleteStage(stage: PipelineStage, stages: PipelineStage[]) {
  if (BUILT_IN_STAGES.has(stage.id)) return;
  const index = stages.findIndex((s) => s.id === stage.id);
  const fallback = stages[index - 1] ?? stages.find((s) => s.id !== stage.id);
  if (!fallback) return;
  const videos = (await db.contents.toArray()).filter((c) => c.stage === stage.id);
  await db.contents.bulkPut(videos.map((c) => ({ ...c, stage: fallback.id, updatedAt: nowISO() })));
  await db.pipeline.delete(stage.id);
  await saveStageOrder(stages.filter((s) => s.id !== stage.id));
}

// ───────────────────────── Danger zone ─────────────────────────
export async function clearAllData() {
  await Promise.all(db.tables.map((t) => t.clear()));
  await ensurePipeline();
}

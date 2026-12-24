import type { IconType } from 'react-icons';
import { FaFacebook, FaInstagram, FaPinterest, FaThreads, FaTiktok, FaYoutube } from 'react-icons/fa6';
import type {
  AccentKey,
  AudioSource,
  Category,
  EditStep,
  Format,
  License,
  Mood,
  Platform,
  Priority,
  SpotType,
  PipelineStage,
  StageColor,
  TaskTag,
  UploadState,
} from './types';

export const APP_NAME = 'Forks and Flames';

// ───────────────────────── Pipeline stages ─────────────────────────
// Every account gets these stages (in its `pipeline` collection) and can rename, reorder or add to them.
// The app's logic looks for the built-in ids — e.g. a video in 'published' counts as uploaded — whatever they're called.
export const DEFAULT_STAGES: Omit<PipelineStage, 'createdAt'>[] = [
  { id: 'idea', label: 'Ideas', emoji: '💡', hint: 'Sparks & concepts', color: 'violet', order: 0 },
  { id: 'script', label: 'Scripting', emoji: '✍️', hint: 'Hooks, scripts & shot lists', color: 'sky', order: 1 },
  { id: 'shoot', label: 'Shooting', emoji: '🎬', hint: 'Lights, camera, action', color: 'amber', order: 2 },
  { id: 'edit', label: 'Editing', emoji: '✂️', hint: 'Cut, colour, sound', color: 'rose', order: 3 },
  { id: 'ready', label: 'Ready', emoji: '📦', hint: 'Scheduled & queued', color: 'emerald', order: 4 },
  { id: 'published', label: 'Published', emoji: '🚀', hint: 'Live in the wild', color: 'teal', order: 5 },
];
export const BUILT_IN_STAGES = new Set(DEFAULT_STAGES.map((s) => s.id));

/** Stage colours (class names written out in full so Tailwind keeps them). */
export const STAGE_COLORS: Record<StageColor, { label: string; dot: string; chip: string }> = {
  violet: { label: 'Violet', dot: 'bg-violet-500', chip: 'bg-violet-500/10 text-violet-700 ring-violet-500/20 dark:text-violet-300' },
  sky: { label: 'Blue', dot: 'bg-sky-500', chip: 'bg-sky-500/10 text-sky-700 ring-sky-500/20 dark:text-sky-300' },
  amber: { label: 'Amber', dot: 'bg-amber-500', chip: 'bg-amber-500/10 text-amber-700 ring-amber-500/25 dark:text-amber-300' },
  rose: { label: 'Rose', dot: 'bg-rose-500', chip: 'bg-rose-500/10 text-rose-700 ring-rose-500/20 dark:text-rose-300' },
  emerald: { label: 'Green', dot: 'bg-emerald-500', chip: 'bg-emerald-500/10 text-emerald-700 ring-emerald-500/20 dark:text-emerald-300' },
  teal: { label: 'Teal', dot: 'bg-teal-500', chip: 'bg-teal-500/10 text-teal-700 ring-teal-500/20 dark:text-teal-300' },
  orange: { label: 'Orange', dot: 'bg-orange-500', chip: 'bg-orange-500/10 text-orange-700 ring-orange-500/20 dark:text-orange-300' },
  stone: { label: 'Grey', dot: 'bg-stone-400', chip: 'bg-stone-500/10 text-stone-600 ring-stone-500/20 dark:text-stone-300' },
};
// ───────────────────────── Categories ─────────────────────────
export interface CategoryMeta {
  id: Category;
  label: string;
  emoji: string;
  chip: string;
  gradient: string;
}

export const CATEGORIES: CategoryMeta[] = [
  {
    id: 'cooking',
    label: 'Cooking',
    emoji: '🍳',
    chip: 'bg-orange-500/10 text-orange-700 ring-orange-500/20 dark:text-orange-300',
    gradient: 'from-orange-300 via-amber-300 to-rose-300 dark:from-orange-500/40 dark:via-amber-500/30 dark:to-rose-500/40',
  },
  {
    id: 'travel',
    label: 'Travel',
    emoji: '✈️',
    chip: 'bg-sky-500/10 text-sky-700 ring-sky-500/20 dark:text-sky-300',
    gradient: 'from-sky-300 via-cyan-200 to-teal-300 dark:from-sky-500/40 dark:via-cyan-500/30 dark:to-teal-500/40',
  },
  {
    id: 'foodtour',
    label: 'Food Tour',
    emoji: '🍜',
    chip: 'bg-amber-500/10 text-amber-800 ring-amber-500/25 dark:text-amber-300',
    gradient: 'from-amber-300 via-yellow-200 to-orange-300 dark:from-amber-500/40 dark:via-yellow-500/25 dark:to-orange-500/40',
  },
  {
    id: 'vlog',
    label: 'Vlog / BTS',
    emoji: '🎥',
    chip: 'bg-violet-500/10 text-violet-700 ring-violet-500/20 dark:text-violet-300',
    gradient: 'from-violet-300 via-fuchsia-200 to-pink-300 dark:from-violet-500/40 dark:via-fuchsia-500/25 dark:to-pink-500/40',
  },
];

export const CATEGORY_MAP = Object.fromEntries(CATEGORIES.map((c) => [c.id, c])) as Record<Category, CategoryMeta>;

// ───────────────────────── Platforms ─────────────────────────
export interface PlatformMeta {
  id: Platform;
  label: string;
  icon: IconType;
  /** Brand colour — used for icons only, never for chart series. */
  color: string;
}

export const PLATFORMS: PlatformMeta[] = [
  { id: 'youtube', label: 'YouTube', icon: FaYoutube, color: '#ff0033' },
  { id: 'instagram', label: 'Instagram', icon: FaInstagram, color: '#e1306c' },
  { id: 'facebook', label: 'Facebook', icon: FaFacebook, color: '#1877f2' },
  { id: 'tiktok', label: 'TikTok', icon: FaTiktok, color: 'currentColor' },
  { id: 'pinterest', label: 'Pinterest', icon: FaPinterest, color: '#e60023' },
  { id: 'threads', label: 'Threads', icon: FaThreads, color: 'currentColor' },
];

export const PLATFORM_MAP = Object.fromEntries(PLATFORMS.map((p) => [p.id, p])) as Record<Platform, PlatformMeta>;

// ───────────────────────── Formats & priority ─────────────────────────
export const FORMATS: { id: Format; label: string; hint: string }[] = [
  { id: 'reel', label: 'Reel', hint: '15–90s vertical' },
  { id: 'short', label: 'Short', hint: '< 60s vertical' },
  { id: 'long', label: 'Long-form', hint: '8–25 min' },
  { id: 'story', label: 'Story', hint: '24h ephemeral' },
  { id: 'carousel', label: 'Carousel', hint: 'Swipeable photos' },
  { id: 'post', label: 'Post', hint: 'Single photo' },
];
export const FORMAT_MAP = Object.fromEntries(FORMATS.map((f) => [f.id, f])) as Record<Format, (typeof FORMATS)[number]>;

export const PRIORITIES: { id: Priority; label: string; chip: string; dot: string }[] = [
  { id: 'low', label: 'Low', chip: 'text-stone-500 bg-stone-500/10 ring-stone-500/20', dot: 'bg-stone-400' },
  { id: 'medium', label: 'Medium', chip: 'text-amber-700 bg-amber-500/10 ring-amber-500/25 dark:text-amber-300', dot: 'bg-amber-500' },
  { id: 'high', label: 'High', chip: 'text-rose-700 bg-rose-500/10 ring-rose-500/20 dark:text-rose-300', dot: 'bg-rose-500' },
];
export const PRIORITY_MAP = Object.fromEntries(PRIORITIES.map((p) => [p.id, p])) as Record<Priority, (typeof PRIORITIES)[number]>;

// ───────────────────────── Editing & uploads ─────────────────────────
export const EDIT_STEPS: { id: EditStep; label: string; emoji: string; progress: number }[] = [
  { id: 'not-started', label: 'Not started', emoji: '⏳', progress: 0 },
  { id: 'rough-cut', label: 'Rough cut', emoji: '✂️', progress: 25 },
  { id: 'color', label: 'Colour grade', emoji: '🎨', progress: 50 },
  { id: 'sound', label: 'Sound & music', emoji: '🎚️', progress: 70 },
  { id: 'review', label: 'Final review', emoji: '👀', progress: 90 },
  { id: 'done', label: 'Exported', emoji: '✅', progress: 100 },
];
export const EDIT_STEP_MAP = Object.fromEntries(EDIT_STEPS.map((s) => [s.id, s])) as Record<EditStep, (typeof EDIT_STEPS)[number]>;

export const UPLOAD_STATES: { id: UploadState; label: string; chip: string; dot: string }[] = [
  { id: 'none', label: 'Not started', chip: 'text-stone-500 bg-stone-500/10 ring-stone-500/15', dot: 'bg-stone-300 dark:bg-stone-600' },
  { id: 'scheduled', label: 'Scheduled', chip: 'text-sky-700 bg-sky-500/10 ring-sky-500/20 dark:text-sky-300', dot: 'bg-sky-500' },
  { id: 'uploading', label: 'Uploading', chip: 'text-amber-700 bg-amber-500/10 ring-amber-500/25 dark:text-amber-300', dot: 'bg-amber-500' },
  { id: 'live', label: 'Live', chip: 'text-emerald-700 bg-emerald-500/10 ring-emerald-500/20 dark:text-emerald-300', dot: 'bg-emerald-500' },
  { id: 'failed', label: 'Failed', chip: 'text-rose-700 bg-rose-500/10 ring-rose-500/20 dark:text-rose-300', dot: 'bg-rose-500' },
];
export const UPLOAD_STATE_MAP = Object.fromEntries(UPLOAD_STATES.map((s) => [s.id, s])) as Record<UploadState, (typeof UPLOAD_STATES)[number]>;

// ───────────────────────── Tasks ─────────────────────────
export const TASK_TAGS: { id: TaskTag; label: string; emoji: string }[] = [
  { id: 'script', label: 'Script', emoji: '✍️' },
  { id: 'shoot', label: 'Shoot', emoji: '🎬' },
  { id: 'edit', label: 'Edit', emoji: '✂️' },
  { id: 'upload', label: 'Upload', emoji: '🚀' },
  { id: 'shopping', label: 'Groceries', emoji: '🛒' },
  { id: 'travel', label: 'Travel', emoji: '🧳' },
  { id: 'admin', label: 'Admin', emoji: '📋' },
];
export const TASK_TAG_MAP = Object.fromEntries(TASK_TAGS.map((t) => [t.id, t])) as Record<TaskTag, (typeof TASK_TAGS)[number]>;

/** To-dos every new cooking video starts with (each can be edited or deleted). `due` ties a to-do to the shoot or publish date. */
export const STARTER_TODOS: { title: string; tag: TaskTag; due?: 'shoot' | 'publish' }[] = [
  { title: 'Buy ingredients', tag: 'shopping', due: 'shoot' },
  { title: 'Prep ingredients & props', tag: 'shoot', due: 'shoot' },
  { title: 'Shoot the video', tag: 'shoot', due: 'shoot' },
  { title: 'Edit the video', tag: 'edit' },
  { title: 'Pick the audio', tag: 'edit' },
  { title: 'Write caption & hashtags', tag: 'upload' },
  { title: 'Upload & share', tag: 'upload', due: 'publish' },
];

// ───────────────────────── Audio ─────────────────────────
export const MOODS: { id: Mood; label: string; emoji: string }[] = [
  { id: 'chill', label: 'Chill', emoji: '😌' },
  { id: 'upbeat', label: 'Upbeat', emoji: '🎉' },
  { id: 'cinematic', label: 'Cinematic', emoji: '🎞️' },
  { id: 'lofi', label: 'Lo-fi', emoji: '🎧' },
  { id: 'romantic', label: 'Romantic', emoji: '💞' },
  { id: 'energetic', label: 'Energetic', emoji: '⚡' },
  { id: 'traditional', label: 'Traditional', emoji: '🪕' },
  { id: 'dramatic', label: 'Dramatic', emoji: '🎭' },
  { id: 'happy', label: 'Happy', emoji: '😊' },
];
export const MOOD_MAP = Object.fromEntries(MOODS.map((m) => [m.id, m])) as Record<Mood, (typeof MOODS)[number]>;

export const AUDIO_SOURCES: { id: AudioSource; label: string }[] = [
  { id: 'instagram', label: 'Instagram audio' },
  { id: 'youtube', label: 'YouTube Audio Library' },
  { id: 'epidemic', label: 'Epidemic Sound' },
  { id: 'artlist', label: 'Artlist' },
  { id: 'spotify', label: 'Spotify (reference)' },
  { id: 'original', label: 'Original / voiceover' },
  { id: 'other', label: 'Other' },
];
export const AUDIO_SOURCE_MAP = Object.fromEntries(AUDIO_SOURCES.map((s) => [s.id, s])) as Record<AudioSource, (typeof AUDIO_SOURCES)[number]>;

export const LICENSES: { id: License; label: string; chip: string }[] = [
  { id: 'free', label: 'Royalty-free', chip: 'text-emerald-700 bg-emerald-500/10 ring-emerald-500/20 dark:text-emerald-300' },
  { id: 'licensed', label: 'Licensed', chip: 'text-sky-700 bg-sky-500/10 ring-sky-500/20 dark:text-sky-300' },
  { id: 'platform', label: 'In-app only', chip: 'text-violet-700 bg-violet-500/10 ring-violet-500/20 dark:text-violet-300' },
  { id: 'unknown', label: 'Check licence', chip: 'text-amber-800 bg-amber-500/10 ring-amber-500/25 dark:text-amber-300' },
];
export const LICENSE_MAP = Object.fromEntries(LICENSES.map((l) => [l.id, l])) as Record<License, (typeof LICENSES)[number]>;

// ───────────────────────── Trips ─────────────────────────
export const SPOT_TYPES: { id: SpotType; label: string; emoji: string }[] = [
  { id: 'food', label: 'Food stop', emoji: '🍜' },
  { id: 'shoot', label: 'Shoot spot', emoji: '📸' },
  { id: 'view', label: 'Viewpoint', emoji: '🌄' },
  { id: 'stay', label: 'Stay', emoji: '🏨' },
  { id: 'activity', label: 'Activity', emoji: '🎒' },
];
export const SPOT_TYPE_MAP = Object.fromEntries(SPOT_TYPES.map((s) => [s.id, s])) as Record<SpotType, (typeof SPOT_TYPES)[number]>;

export const GEAR_PRESET = [
  'Camera body + charged batteries',
  'Wide lens (16–35mm)',
  'Lav / wireless mic',
  'Gimbal or travel tripod',
  'Drone + permits checked',
  'ND filters',
  'Spare SD cards (formatted)',
  'Power bank + cables',
  'Portable LED light',
  'Rain cover / dry bag',
];

// ───────────────────────── Look & feel ─────────────────────────
export const ACCENTS: { id: AccentKey; label: string; from: string; to: string }[] = [
  { id: 'sunset', label: 'Saffron Sunset', from: '#ee7c36', to: '#e8506c' },
  { id: 'ocean', label: 'Ocean Breeze', from: '#0d9488', to: '#3b82f6' },
  { id: 'matcha', label: 'Matcha Latte', from: '#65a30d', to: '#10b981' },
  { id: 'berry', label: 'Berry Crush', from: '#db2777', to: '#7c3aed' },
];

export const AVATARS = ['👩‍🍳', '👨‍🍳', '🧑‍🍳', '🧳', '🌍', '🍜', '🍳', '📸', '🎬', '🌶️', '🥘', '🍣', '🏝️', '⛰️', '🚐', '🥭'];
/** A video's avatar, chosen by its main ingredient (the pickers show the names). 🍳 is the default for new videos. */
export const VIDEO_AVATARS: { emoji: string; label: string }[] = [
  { emoji: '🍳', label: 'Any dish' },
  { emoji: '🍗', label: 'Chicken' },
  { emoji: '🍖', label: 'Mutton' },
  { emoji: '🥚', label: 'Egg' },
  { emoji: '🐟', label: 'Fish' },
  { emoji: '🦐', label: 'Prawns' },
  { emoji: '🦀', label: 'Crab' },
  { emoji: '🥦', label: 'Veggies' },
  { emoji: '🍄', label: 'Mushroom' },
  { emoji: '🧀', label: 'Paneer' },
  { emoji: '🥔', label: 'Potato' },
  { emoji: '🍲', label: 'Dal & curry' },
  { emoji: '🥬', label: 'Greens' },
  { emoji: '🌽', label: 'Corn' },
  { emoji: '🍚', label: 'Rice' },
  { emoji: '🫓', label: 'Roti & bread' },
  { emoji: '🍜', label: 'Noodles' },
  { emoji: '🥗', label: 'Salad' },
  { emoji: '🍰', label: 'Dessert' },
  { emoji: '🥭', label: 'Fruit' },
  { emoji: '☕', label: 'Drinks' },
  { emoji: '✈️', label: 'Travel' },
];

export const STICKY_COLORS: Record<string, string> = {
  amber: 'bg-amber-100 text-amber-950 dark:bg-amber-300/15 dark:text-amber-50',
  rose: 'bg-rose-100 text-rose-950 dark:bg-rose-300/15 dark:text-rose-50',
  sky: 'bg-sky-100 text-sky-950 dark:bg-sky-300/15 dark:text-sky-50',
  lime: 'bg-lime-100 text-lime-950 dark:bg-lime-300/15 dark:text-lime-50',
  violet: 'bg-violet-100 text-violet-950 dark:bg-violet-300/15 dark:text-violet-50',
};

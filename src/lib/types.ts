// ───────────────────────── Enumerations ─────────────────────────
export type Category = 'cooking' | 'travel' | 'foodtour' | 'vlog';
/**
 * Id of a pipeline stage (a row in the `pipeline` table). Built-in stages keep their ids
 * ('idea', 'script', 'shoot', 'edit', 'ready', 'published') even when renamed; added stages get a random id.
 */
export type Stage = string;
export type StageColor = 'violet' | 'sky' | 'amber' | 'rose' | 'emerald' | 'teal' | 'orange' | 'stone';
export type Platform = 'youtube' | 'instagram' | 'facebook' | 'tiktok' | 'pinterest' | 'threads';
export type Format = 'reel' | 'short' | 'long' | 'story' | 'carousel' | 'post';
export type Priority = 'low' | 'medium' | 'high';
export type EditStep = 'not-started' | 'rough-cut' | 'color' | 'sound' | 'review' | 'done';
export type UploadState = 'none' | 'scheduled' | 'uploading' | 'live' | 'failed';
export type TaskTag = 'script' | 'shoot' | 'edit' | 'upload' | 'shopping' | 'travel' | 'admin';
export type Mood =
  | 'chill'
  | 'upbeat'
  | 'cinematic'
  | 'lofi'
  | 'romantic'
  | 'energetic'
  | 'traditional'
  | 'dramatic'
  | 'happy';
export type AudioSource = 'instagram' | 'youtube' | 'epidemic' | 'artlist' | 'spotify' | 'original' | 'other';
export type License = 'free' | 'licensed' | 'platform' | 'unknown';
export type SpotType = 'food' | 'shoot' | 'stay' | 'view' | 'activity';
export type AccentKey = 'sunset' | 'ocean' | 'matcha' | 'berry';
export type ThemeMode = 'light' | 'dark' | 'system';

// ───────────────────────── Building blocks ─────────────────────────
export interface CheckItem {
  id: string;
  text: string;
  done: boolean;
}

export interface UploadInfo {
  platform: Platform;
  state: UploadState;
  url?: string;
  scheduledAt?: string; // yyyy-MM-dd'T'HH:mm (local)
  publishedAt?: string; // ISO
}

export interface Recipe {
  servings?: number;
  prepMins?: number;
  cookMins?: number;
  cuisine?: string;
  ingredients: string[];
  /** Ingredients ticked off (bought / prepped), matched by their text. */
  have?: string[];
  steps: string[];
}

/** A reel or video that inspired this one. */
export interface InspirationLink {
  id: string;
  url: string;
  note?: string;
}

export interface EditingInfo {
  step: EditStep;
  progress: number; // 0–100
  editor?: string;
  notes?: string;
}

export interface AuditInfo {
  createdBy?: string;
  updatedBy?: string;
}

// ───────────────────────── Tables ─────────────────────────
/** One column of the pipeline. Stored per user so stages can be renamed, reordered or added. */
export interface PipelineStage {
  id: Stage;
  label: string;
  emoji: string;
  hint?: string;
  color: StageColor;
  order: number;
  createdAt: string;
}
export interface ContentItem extends AuditInfo {
  id: string;
  title: string;
  description?: string;
  /** The video's avatar (see VIDEO_AVATARS). */
  emoji: string;
  category: Category;
  format: Format;
  stage: Stage;
  order: number;
  priority: Priority;
  platforms: Platform[];
  shootDate?: string; // yyyy-MM-dd
  publishDate?: string; // yyyy-MM-dd
  location?: string;
  tags: string[];
  editing: EditingInfo;
  uploads: UploadInfo[];
  shots: CheckItem[];
  audioIds: string[];
  recipe?: Recipe;
  titleIdeas?: string[];
  inspiration?: InspirationLink[];
  caption?: string;
  notes?: string;
  publishedAt?: string;
  createdAt: string;
  updatedAt: string;
}

export interface Task {
  id: string;
  title: string;
  notes?: string;
  done: boolean;
  priority: Priority;
  dueDate?: string; // yyyy-MM-dd
  contentId?: string;
  tag?: TaskTag;
  order: number;
  createdAt: string;
  completedAt?: string;
}

export interface Script extends AuditInfo {
  id: string;
  title: string;
  contentId?: string;
  template: string;
  html: string;
  text: string;
  words: number;
  createdAt: string;
  updatedAt: string;
}

export interface AudioTrack {
  id: string;
  title: string;
  artist?: string;
  source: AudioSource;
  url?: string;
  /** The picked audio file, in memory only while it uploads. */
  fileBlob?: Blob;
  /** The uploaded audio file on Cloudinary. */
  fileUrl?: string;
  fileName?: string;
  moods: Mood[];
  bpm?: number;
  license: License;
  trending: boolean;
  favorite: boolean;
  notes?: string;
  createdAt: string;
}

export interface MediaAsset {
  id: string;
  name: string;
  kind: 'image' | 'video' | 'link';
  source: 'upload' | 'link';
  /** The picked file, in memory only while it uploads. */
  blob?: Blob;
  /** The link, or for uploads the file's Cloudinary URL. */
  url?: string;
  mime?: string;
  size?: number;
  contentId?: string;
  tags: string[];
  favorite: boolean;
  createdAt: string;
}

export interface Idea {
  id: string;
  text: string;
  category: Category;
  tags: string[];
  url?: string;
  heat: number; // 1–5 excitement
  color: string;
  promoted?: boolean;
  createdAt: string;
}

export interface HashtagSet {
  id: string;
  name: string;
  category: Category;
  tags: string[];
  createdAt: string;
}

export interface Spot {
  id: string;
  name: string;
  lat: number;
  lng: number;
  type: SpotType;
  notes?: string;
  visited: boolean;
}

export interface Expense {
  id: string;
  label: string;
  amount: number;
}

export interface Trip {
  id: string;
  name: string;
  destination: string;
  emoji: string;
  startDate?: string;
  endDate?: string;
  budget: number;
  center: [number, number];
  spots: Spot[];
  packing: CheckItem[];
  expenses: Expense[];
  notes?: string;
  createdAt: string;
}

export interface AppSettings {
  id: 'app';
  creatorName: string;
  channelName: string;
  avatar: string;
  currency: string;
  createdAt: string;
}

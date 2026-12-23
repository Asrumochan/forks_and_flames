import Dexie, { type Table } from 'dexie';
import type {
  Activity,
  AppSettings,
  AudioTrack,
  Collab,
  ContentItem,
  FollowerLog,
  HashtagSet,
  Idea,
  MediaAsset,
  MetricSnapshot,
  NotificationLog,
  Script,
  Task,
  Trip,
} from './types';
import { nowISO } from './utils';

/**
 * Everything lives in the browser's IndexedDB (via Dexie) — works offline, and
 * images / videos / audio files are stored as Blobs, not squeezed into localStorage.
 */
export type StudioDB = Dexie & {
  contents: Table<ContentItem, string>;
  tasks: Table<Task, string>;
  scripts: Table<Script, string>;
  audio: Table<AudioTrack, string>;
  media: Table<MediaAsset, string>;
  metrics: Table<MetricSnapshot, string>;
  followers: Table<FollowerLog, string>;
  ideas: Table<Idea, string>;
  hashtags: Table<HashtagSet, string>;
  collabs: Table<Collab, string>;
  trips: Table<Trip, string>;
  notifications: Table<NotificationLog, string>;
  activity: Table<Activity, string>;
  settings: Table<AppSettings, string>;
};

export const db = new Dexie('whisk-and-wander') as StudioDB;

// Note: booleans are not valid IndexedDB keys, so flags like `done` are filtered in JS.
db.version(1).stores({
  contents: 'id, stage, category, publishDate, shootDate, updatedAt, createdAt',
  tasks: 'id, dueDate, contentId, createdAt',
  scripts: 'id, contentId, updatedAt',
  audio: 'id, source, createdAt',
  media: 'id, kind, contentId, createdAt',
  metrics: 'id, contentId, platform, date',
  followers: 'id, platform, date',
  ideas: 'id, category, createdAt',
  hashtags: 'id, category',
  collabs: 'id, status, dueDate',
  trips: 'id, startDate, createdAt',
  notifications: 'id, createdAt',
  activity: 'id, createdAt',
  settings: 'id',
});

/** Shallow-merge a partial update into a row (type-safe alternative to keypath updates). */
export async function patchRow<T extends { id: string }>(
  table: Table<T, string>,
  id: string,
  changes: Partial<T>,
): Promise<void> {
  const current = await table.get(id);
  if (!current) return;
  await table.put({ ...current, ...changes });
}

export function defaultSettings(overrides: Partial<AppSettings> = {}): AppSettings {
  return {
    id: 'app',
    creatorName: 'Creator',
    channelName: 'My Food & Travel Diaries',
    avatar: '🧑‍🍳',
    weeklyGoal: 3,
    currency: '₹',
    contacts: { email: '', phone: '', whatsapp: '' },
    channels: { email: true, sms: false, whatsapp: true },
    automation: {
      dailyDigest: false,
      digestTime: '08:30',
      deadlineAlerts: false,
      hoursBefore: 24,
      browserReminders: true,
    },
    serverUrl: '',
    serverKey: '',
    youtubeApiKey: '',
    createdAt: nowISO(),
    ...overrides,
  };
}

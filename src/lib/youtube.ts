import { db } from './db';
import type { ContentItem, MetricSnapshot } from './types';
import { todayStr, uid, youtubeId } from './utils';

interface YTStats {
  viewCount?: string;
  likeCount?: string;
  commentCount?: string;
}

/**
 * Pulls live view / like / comment counts for every YouTube upload that has a URL,
 * using the public YouTube Data API v3 (only an API key is needed — no OAuth).
 * Shares & saves are not exposed by the API, so the last known values are kept.
 */
export async function syncYouTubeStats(apiKey: string, contents: ContentItem[]): Promise<{ updated: number; skipped: number }> {
  const targets = contents
    .map((c) => {
      const up = c.uploads.find((u) => u.platform === 'youtube' && u.url);
      const id = youtubeId(up?.url);
      return id ? { content: c, videoId: id } : null;
    })
    .filter((x): x is { content: ContentItem; videoId: string } => !!x);

  if (!targets.length) return { updated: 0, skipped: 0 };

  const stats = new Map<string, YTStats>();
  for (let i = 0; i < targets.length; i += 50) {
    const ids = targets.slice(i, i + 50).map((t) => t.videoId).join(',');
    const res = await fetch(
      `https://www.googleapis.com/youtube/v3/videos?part=statistics&id=${ids}&key=${encodeURIComponent(apiKey)}`,
    );
    const body = await res.json();
    if (!res.ok) throw new Error(body?.error?.message ?? `YouTube API error ${res.status}`);
    for (const item of body.items ?? []) stats.set(item.id, item.statistics ?? {});
  }

  const today = todayStr();
  let updated = 0;
  let skipped = 0;
  for (const { content, videoId } of targets) {
    const s = stats.get(videoId);
    if (!s) {
      skipped++;
      continue;
    }
    const previous = (await db.metrics.where('contentId').equals(content.id).toArray())
      .filter((m) => m.platform === 'youtube')
      .sort((a, b) => a.date.localeCompare(b.date))
      .pop();
    const existingToday = previous?.date === today ? previous : undefined;
    const snap: MetricSnapshot = {
      id: existingToday?.id ?? uid(),
      contentId: content.id,
      platform: 'youtube',
      date: today,
      views: Number(s.viewCount ?? 0),
      likes: Number(s.likeCount ?? 0),
      comments: Number(s.commentCount ?? 0),
      shares: previous?.shares ?? 0,
      saves: previous?.saves ?? 0,
    };
    await db.metrics.put(snap);
    updated++;
  }
  return { updated, skipped };
}

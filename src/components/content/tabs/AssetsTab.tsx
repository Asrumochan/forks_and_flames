import { useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { useLiveQuery } from 'dexie-react-hooks';
import { useDropzone } from 'react-dropzone';
import { toast } from 'sonner';
import { Flame, Link2, Music2, UploadCloud, X } from 'lucide-react';
import { AUDIO_SOURCE_MAP, MOOD_MAP } from '../../../lib/constants';
import { db } from '../../../lib/db';
import { useAudio } from '../../../lib/hooks';
import type { MediaAsset } from '../../../lib/types';
import { cn, isImageUrl, isValidUrl, isVideoFileUrl, nowISO, uid, youtubeId } from '../../../lib/utils';
import MediaThumb, { mediaSrc } from '../../media/MediaThumb';
import { Badge, Button, Select } from '../../ui/primitives';
import { SectionTitle, type TabProps } from '../shared';

export function linkKind(url: string): MediaAsset['kind'] {
  if (isImageUrl(url)) return 'image';
  if (youtubeId(url) || isVideoFileUrl(url) || /vimeo\.com|instagram\.com\/(reel|p)\//i.test(url)) return 'video';
  return 'link';
}

export default function AssetsTab({ item, save }: TabProps) {
  const audio = useAudio();
  const media = useLiveQuery(() => db.media.where('contentId').equals(item.id).toArray(), [item.id], [] as MediaAsset[]);
  const [pick, setPick] = useState('');
  const [link, setLink] = useState('');
  const attached = audio.filter((a) => item.audioIds.includes(a.id));
  const available = audio.filter((a) => !item.audioIds.includes(a.id));

  const onDrop = async (files: File[]) => {
    for (const f of files) {
      await db.media.add({
        id: uid(),
        name: f.name,
        kind: f.type.startsWith('video') ? 'video' : 'image',
        source: 'upload',
        blob: f,
        mime: f.type,
        size: f.size,
        contentId: item.id,
        tags: [],
        favorite: false,
        createdAt: nowISO(),
      });
    }
    if (files.length) toast.success(`${files.length} file${files.length > 1 ? 's' : ''} added 📸`);
  };
  const { getRootProps, getInputProps, isDragActive } = useDropzone({ onDrop, accept: { 'image/*': [], 'video/*': [] } });

  const addLink = async (e: FormEvent) => {
    e.preventDefault();
    const url = link.trim();
    if (!isValidUrl(url)) {
      toast.error('That does not look like a valid link');
      return;
    }
    await db.media.add({ id: uid(), name: url, kind: linkKind(url), source: 'link', url, contentId: item.id, tags: [], favorite: false, createdAt: nowISO() });
    setLink('');
    toast.success('Link saved 🔗');
  };

  return (
    <div className="space-y-9">
      <section>
        <SectionTitle
          emoji="🎵"
          title="Audio choices"
          subtitle="Tracks picked for this video"
          action={
            <Link to="/audio" className="text-xs font-semibold text-brand hover:underline">
              Open library →
            </Link>
          }
        />
        <div className="space-y-2">
          {attached.map((a) => (
            <div key={a.id} className="flex items-center gap-3 rounded-2xl bg-white/70 px-3 py-2.5 ring-1 ring-stone-200/70 dark:bg-white/[0.04] dark:ring-white/10">
              <div className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-brand-gradient text-white">
                <Music2 className="h-4 w-4" />
              </div>
              <div className="min-w-0 flex-1">
                <p className="flex items-center gap-1.5 truncate text-sm font-semibold">
                  {a.title}
                  {a.trending && <Flame className="h-3.5 w-3.5 shrink-0 fill-orange-400 text-orange-500" aria-label="Trending" />}
                </p>
                <p className="muted truncate text-xs">
                  {a.artist ? `${a.artist} · ` : ''}
                  {AUDIO_SOURCE_MAP[a.source].label}
                  {a.bpm ? ` · ${a.bpm} BPM` : ''}
                </p>
              </div>
              <div className="hidden gap-1 sm:flex">
                {a.moods.slice(0, 2).map((m) => (
                  <Badge key={m} className="bg-stone-900/[0.04] text-stone-600 ring-stone-900/10 dark:bg-white/5 dark:text-stone-300 dark:ring-white/10">
                    {MOOD_MAP[m].emoji} {MOOD_MAP[m].label}
                  </Badge>
                ))}
              </div>
              <button
                type="button"
                aria-label={`Detach ${a.title}`}
                onClick={() => void save({ audioIds: item.audioIds.filter((x) => x !== a.id) })}
                className="rounded-lg p-1.5 text-stone-400 transition hover:bg-rose-500/10 hover:text-rose-600"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          ))}
          {attached.length === 0 && <p className="muted text-sm">No tracks attached yet.</p>}
        </div>
        {available.length > 0 && (
          <div className="mt-3 flex gap-2">
            <Select value={pick} onChange={(e) => setPick(e.target.value)} wrapperClassName="flex-1">
              <option value="">Attach a track from your library…</option>
              {available.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.trending ? '🔥 ' : ''}
                  {a.title}
                  {a.artist ? ` — ${a.artist}` : ''}
                </option>
              ))}
            </Select>
            <Button
              variant="primary"
              disabled={!pick}
              onClick={() => {
                void save({ audioIds: [...item.audioIds, pick] });
                setPick('');
              }}
            >
              Attach
            </Button>
          </div>
        )}
      </section>

      <section>
        <SectionTitle
          emoji="🖼️"
          title="Images & video"
          subtitle="Thumbnails, B-roll, references and links"
          action={
            <Link to="/media" className="text-xs font-semibold text-brand hover:underline">
              Media vault →
            </Link>
          }
        />
        <div
          {...getRootProps()}
          className={cn(
            'cursor-pointer rounded-3xl border-2 border-dashed px-4 py-6 text-center transition-all',
            isDragActive ? 'scale-[1.01] border-brand bg-brand/10' : 'border-stone-300/80 hover:border-brand/60 hover:bg-brand/[0.04] dark:border-white/15',
          )}
        >
          <input {...getInputProps()} />
          <UploadCloud className={cn('mx-auto h-7 w-7 text-brand transition-transform', isDragActive && 'scale-125')} />
          <p className="mt-2 text-sm font-semibold">{isDragActive ? 'Drop it like it’s hot 🔥' : 'Drag images or videos here, or click to browse'}</p>
          <p className="muted text-xs">Stored privately in this browser</p>
        </div>
        <form onSubmit={addLink} className="mt-3 flex gap-2">
          <div className="relative flex-1">
            <Link2 className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-stone-400" />
            <input value={link} onChange={(e) => setLink(e.target.value)} placeholder="Paste a YouTube / Instagram / Drive link" className="input-base pl-9" />
          </div>
          <Button type="submit">Add link</Button>
        </form>
        {media.length > 0 && (
          <div className="mt-4 grid grid-cols-3 gap-2 sm:grid-cols-4">
            {media.map((m) => (
              <button
                key={m.id}
                type="button"
                title={m.name}
                onClick={() => {
                  const src = mediaSrc(m);
                  if (src) window.open(src, '_blank', 'noopener');
                }}
                className="group relative aspect-square overflow-hidden rounded-2xl ring-1 ring-stone-200/70 dark:ring-white/10"
              >
                <MediaThumb asset={m} className="transition-transform duration-500 group-hover:scale-110" />
              </button>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}

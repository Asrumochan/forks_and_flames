import { useMemo, useState, type FormEvent } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { useDropzone } from 'react-dropzone';
import { AlertTriangle, ChevronDown, ExternalLink, FileAudio, Flame, Heart, Loader2, MoreHorizontal, Pencil, Plus, Search, Trash2 } from 'lucide-react';
import { toast } from '../lib/toast';
import Waveform from '../components/audio/Waveform';
import { EmptyState, PageHeader, Switch } from '../components/ui/motion';
import { Menu, MenuItem, MenuSeparator, Modal } from '../components/ui/overlays';
import { Badge, Button, Card, Chip, Field, Input, Select, Textarea } from '../components/ui/primitives';
import { deleteWithUndo } from '../lib/actions';
import { uploadProblem } from '../lib/config';
import { AUDIO_SOURCES, AUDIO_SOURCE_MAP, LICENSES, LICENSE_MAP, MOODS, MOOD_MAP } from '../lib/constants';
import { db, fileUploadError, isFileUploading, patchRow, retryFileUpload, useSyncStatus } from '../lib/db';
import { blobUrl, releaseBlobUrl, useAudio, useContents } from '../lib/hooks';
import type { AudioSource, AudioTrack, License, Mood } from '../lib/types';
import { bytes, cn, isAudioFileUrl, isValidUrl, nowISO, uid } from '../lib/utils';

interface Draft {
  title: string;
  artist: string;
  source: AudioSource;
  url: string;
  file?: File;
  moods: Mood[];
  bpm: string;
  license: License;
  trending: boolean;
  favorite: boolean;
  notes: string;
}

const emptyDraft = (): Draft => ({ title: '', artist: '', source: 'instagram', url: '', moods: [], bpm: '', license: 'unknown', trending: false, favorite: false, notes: '' });

function TrackForm({ open, onOpenChange, track }: { open: boolean; onOpenChange: (o: boolean) => void; track: AudioTrack | null }) {
  const [d, setD] = useState<Draft>(emptyDraft);
  const [loadedFor, setLoadedFor] = useState<string | null | undefined>(undefined);
  const key = open ? track?.id ?? 'new' : undefined;
  if (key !== loadedFor) {
    setLoadedFor(key);
    if (open) {
      setD(
        track
          ? {
              title: track.title,
              artist: track.artist ?? '',
              source: track.source,
              url: track.url ?? '',
              moods: track.moods,
              bpm: track.bpm?.toString() ?? '',
              license: track.license,
              trending: track.trending,
              favorite: track.favorite,
              notes: track.notes ?? '',
            }
          : emptyDraft(),
      );
    }
  }

  const { getRootProps, getInputProps, isDragActive } = useDropzone({
    accept: { 'audio/*': [] },
    multiple: false,
    onDrop: (files) => {
      const f = files[0];
      if (!f) return;
      setD((x) => ({ ...x, file: f, title: x.title || f.name.replace(/\.[^.]+$/, ''), source: x.source === 'instagram' ? 'original' : x.source }));
    },
  });

  const save = async (e: FormEvent) => {
    e.preventDefault();
    if (!d.title.trim()) {
      toast.error('Give the track a name');
      return;
    }
    if (d.url && !isValidUrl(d.url)) {
      toast.error('That link does not look right');
      return;
    }
    const tooBig = d.file ? uploadProblem(d.file) : null;
    if (tooBig) {
      toast.error('That audio file is too big to upload', { description: tooBig });
      return;
    }
    const row: AudioTrack = {
      id: track?.id ?? uid(),
      title: d.title.trim(),
      artist: d.artist.trim() || undefined,
      source: d.source,
      url: d.url.trim() || undefined,
      fileBlob: d.file ?? track?.fileBlob,
      // A new file gets its URL once it has uploaded.
      fileUrl: d.file ? undefined : track?.fileUrl,
      fileName: d.file?.name ?? track?.fileName,
      moods: d.moods,
      bpm: d.bpm ? Number(d.bpm) : undefined,
      license: d.license,
      trending: d.trending,
      favorite: d.favorite,
      notes: d.notes.trim() || undefined,
      createdAt: track?.createdAt ?? nowISO(),
    };
    if (track && d.file) releaseBlobUrl(track.id);
    await db.audio.put(row);
    onOpenChange(false);
    toast.success(track ? 'Track updated 🎵' : 'Track added to your library 🎵');
  };

  return (
    <Modal
      open={open}
      onOpenChange={onOpenChange}
      size="lg"
      title={track ? 'Edit track' : 'Add a track'}
      description="Save the songs and sounds you want to use — with mood, BPM and licence so you never have to hunt again."
      footer={
        <>
          <Button variant="ghost" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button variant="primary" type="submit" form="track-form">
            Save track
          </Button>
        </>
      }
    >
      <form id="track-form" onSubmit={save} className="space-y-4">
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Track name">
            <Input value={d.title} onChange={(e) => setD({ ...d, title: e.target.value })} placeholder="Kesariya (instrumental)" autoFocus />
          </Field>
          <Field label="Artist / creator">
            <Input value={d.artist} onChange={(e) => setD({ ...d, artist: e.target.value })} placeholder="Optional" />
          </Field>
          <Field label="Source">
            <Select value={d.source} onChange={(e) => setD({ ...d, source: e.target.value as AudioSource })}>
              {AUDIO_SOURCES.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.label}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Licence">
            <Select value={d.license} onChange={(e) => setD({ ...d, license: e.target.value as License })}>
              {LICENSES.map((l) => (
                <option key={l.id} value={l.id}>
                  {l.label}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Link (optional)" className="sm:col-span-2">
            <Input value={d.url} onChange={(e) => setD({ ...d, url: e.target.value })} placeholder="Instagram audio page, YouTube, Epidemic, Spotify…" />
          </Field>
        </div>
        <div
          {...getRootProps()}
          className={cn(
            'cursor-pointer rounded-2xl border-2 border-dashed p-4 text-center transition',
            isDragActive ? 'border-brand bg-brand/10' : 'border-stone-300/80 hover:border-brand/60 dark:border-white/15',
          )}
        >
          <input {...getInputProps()} />
          <FileAudio className="mx-auto h-6 w-6 text-brand" />
          <p className="mt-1 text-sm font-semibold">
            {d.file ? `${d.file.name} · ${bytes(d.file.size)}` : track?.fileName ? `Current file: ${track.fileName} — drop to replace` : 'Drop an audio file (mp3, wav, m4a) to preview it with a waveform'}
          </p>
        </div>
        <Field label="Mood" as="div">
          <div className="flex flex-wrap gap-1.5">
            {MOODS.map((m) => {
              const on = d.moods.includes(m.id);
              return (
                <Chip key={m.id} active={on} onClick={() => setD({ ...d, moods: on ? d.moods.filter((x) => x !== m.id) : [...d.moods, m.id] })}>
                  {m.emoji} {m.label}
                </Chip>
              );
            })}
          </div>
        </Field>
        <div className="grid gap-4 sm:grid-cols-3">
          <Field label="BPM">
            <Input type="number" min={0} value={d.bpm} onChange={(e) => setD({ ...d, bpm: e.target.value })} placeholder="96" />
          </Field>
          <div className="flex items-center justify-between rounded-2xl bg-stone-900/[0.03] px-4 py-3 dark:bg-white/[0.04]">
            <span className="text-sm font-semibold">🔥 Trending</span>
            <Switch checked={d.trending} onChange={(v) => setD({ ...d, trending: v })} label="Trending" />
          </div>
          <div className="flex items-center justify-between rounded-2xl bg-stone-900/[0.03] px-4 py-3 dark:bg-white/[0.04]">
            <span className="text-sm font-semibold">❤️ Favourite</span>
            <Switch checked={d.favorite} onChange={(v) => setD({ ...d, favorite: v })} label="Favourite" />
          </div>
        </div>
        <Field label="Notes">
          <Textarea value={d.notes} onChange={(e) => setD({ ...d, notes: e.target.value })} placeholder="Best section 0:12–0:27 · works for transitions · credit the artist" className="min-h-[70px]" />
        </Field>
      </form>
    </Modal>
  );
}

function TrackRow({ track, usedIn, expanded, onToggle, onEdit }: { track: AudioTrack; usedIn: number; expanded: boolean; onToggle: () => void; onEdit: () => void }) {
  const uploading = isFileUploading('audio', track.id);
  const uploadFailed = !!fileUploadError('audio', track.id);
  const fileUrl = (track.fileBlob && blobUrl(track.id, track.fileBlob)) || track.fileUrl;
  const playable = fileUrl ?? (track.url && isAudioFileUrl(track.url) ? track.url : undefined);
  return (
    <motion.div layout initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, scale: 0.97 }} className="overflow-hidden rounded-3xl bg-white/70 ring-1 ring-stone-200/70 dark:bg-white/[0.04] dark:ring-white/[0.08]">
      <div className="flex items-center gap-3 p-3 sm:gap-4 sm:p-4">
        <button
          type="button"
          onClick={playable ? onToggle : () => track.url && window.open(track.url, '_blank', 'noopener')}
          aria-label={playable ? 'Preview track' : 'Open link'}
          className={cn(
            'relative grid h-12 w-12 shrink-0 place-items-center overflow-hidden rounded-2xl text-white shadow-soft transition hover:scale-105',
            playable ? 'bg-brand-gradient' : 'bg-gradient-to-br from-stone-400 to-stone-600 dark:from-stone-600 dark:to-stone-800',
          )}
        >
          {playable ? (
            <span className="flex h-5 items-end gap-[3px]">
              {[0, 1, 2, 3].map((i) => (
                <motion.span
                  key={i}
                  className="w-[3px] rounded-full bg-white"
                  animate={expanded ? { height: ['30%', '100%', '45%', '80%', '30%'] } : { height: ['40%', '70%', '55%', '85%'][i] }}
                  transition={expanded ? { duration: 1, repeat: Infinity, delay: i * 0.15 } : { duration: 0.3 }}
                />
              ))}
            </span>
          ) : (
            <ExternalLink className="h-5 w-5" />
          )}
        </button>
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-1.5">
            <p className="truncate font-semibold">{track.title}</p>
            {track.trending && <Flame className="h-4 w-4 shrink-0 fill-orange-400 text-orange-500" aria-label="Trending" />}
            {uploading && (
              <span className="inline-flex items-center gap-1 rounded-full bg-sky-500/15 px-2 py-0.5 text-[10px] font-semibold text-sky-700 dark:text-sky-300">
                <Loader2 className="h-3 w-3 animate-spin" />
                Uploading…
              </span>
            )}
            {uploadFailed && (
              <span className="inline-flex items-center gap-1 rounded-full bg-rose-500/15 px-2 py-0.5 text-[10px] font-semibold text-rose-700 dark:text-rose-300">
                <AlertTriangle className="h-3 w-3" />
                Upload failed
              </span>
            )}
          </div>
          <p className="muted truncate text-xs">
            {track.artist ? `${track.artist} · ` : ''}
            {AUDIO_SOURCE_MAP[track.source].label}
            {track.bpm ? ` · ${track.bpm} BPM` : ''}
            {usedIn ? ` · used in ${usedIn} video${usedIn > 1 ? 's' : ''}` : ''}
          </p>
          <div className="mt-1.5 flex flex-wrap gap-1 md:hidden">
            {track.moods.slice(0, 3).map((m) => (
              <span key={m} className="text-xs" title={MOOD_MAP[m].label}>
                {MOOD_MAP[m].emoji}
              </span>
            ))}
          </div>
        </div>
        <div className="hidden flex-wrap justify-end gap-1 md:flex md:max-w-[260px]">
          {track.moods.map((m) => (
            <Badge key={m} className="bg-stone-900/[0.04] text-stone-600 ring-stone-900/10 dark:bg-white/5 dark:text-stone-300 dark:ring-white/10">
              {MOOD_MAP[m].emoji} {MOOD_MAP[m].label}
            </Badge>
          ))}
        </div>
        <Badge className={cn('hidden sm:inline-flex', LICENSE_MAP[track.license].chip)}>{LICENSE_MAP[track.license].label}</Badge>
        <button
          type="button"
          aria-label={track.favorite ? 'Remove from favourites' : 'Add to favourites'}
          aria-pressed={track.favorite}
          onClick={() => void patchRow(db.audio, track.id, { favorite: !track.favorite })}
          className="rounded-full p-2 transition hover:bg-rose-500/10"
        >
          <motion.span animate={track.favorite ? { scale: [1, 1.35, 1] } : { scale: 1 }} transition={{ duration: 0.3 }} className="block">
            <Heart className={cn('h-4 w-4', track.favorite ? 'fill-rose-500 text-rose-500' : 'text-stone-400')} />
          </motion.span>
        </button>
        <Menu
          trigger={
            <button type="button" aria-label="Track actions" className="rounded-full p-2 text-stone-400 transition hover:bg-stone-900/5 hover:text-stone-700 dark:hover:bg-white/10">
              <MoreHorizontal className="h-4 w-4" />
            </button>
          }
        >
          <MenuItem icon={<Pencil />} onSelect={onEdit}>
            Edit
          </MenuItem>
          <MenuItem
            icon={<FileAudio />}
            onSelect={() => {
              if (!retryFileUpload('audio', track.id)) {
                toast.error('This file is no longer available to retry', { description: 'Pick the file again and save once more.' });
              }
            }}
          >
            Retry upload
          </MenuItem>
          <MenuItem icon={<Flame />} onSelect={() => void patchRow(db.audio, track.id, { trending: !track.trending })}>
            {track.trending ? 'Unmark trending' : 'Mark trending'}
          </MenuItem>
          {track.url && (
            <MenuItem icon={<ExternalLink />} onSelect={() => window.open(track.url, '_blank', 'noopener')}>
              Open link
            </MenuItem>
          )}
          <MenuSeparator />
          <MenuItem
            icon={<Trash2 />}
            danger
            onSelect={() => {
              releaseBlobUrl(track.id);
              void deleteWithUndo(db.audio, track, `“${track.title}”`);
            }}
          >
            Delete
          </MenuItem>
        </Menu>
        {playable && (
          <button type="button" onClick={onToggle} aria-label="Toggle player" className="hidden rounded-full p-2 text-stone-400 sm:block">
            <ChevronDown className={cn('h-4 w-4 transition-transform', expanded && 'rotate-180')} />
          </button>
        )}
      </div>
      <AnimatePresence initial={false}>
        {expanded && playable && (
          <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} exit={{ height: 0, opacity: 0 }} className="overflow-hidden">
            <div className="hairline border-t px-4 py-4">
              <Waveform url={playable} autoPlay />
              {track.notes && <p className="muted mt-3 text-xs">📝 {track.notes}</p>}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </motion.div>
  );
}

export default function AudioLibrary() {
  const tracks = useAudio();
  const contents = useContents();
  useSyncStatus((s) => s.pendingUploads); // re-render when upload jobs start / finish, even if rows don't change
  const [query, setQuery] = useState('');
  const [mood, setMood] = useState<Mood | 'all'>('all');
  const [source, setSource] = useState<AudioSource | 'all'>('all');
  const [favOnly, setFavOnly] = useState(false);
  const [trendOnly, setTrendOnly] = useState(false);
  const [expanded, setExpanded] = useState<string | null>(null);
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<AudioTrack | null>(null);

  const usage = useMemo(() => {
    const m = new Map<string, number>();
    for (const c of contents) for (const id of c.audioIds) m.set(id, (m.get(id) ?? 0) + 1);
    return m;
  }, [contents]);

  const filtered = tracks.filter((t) => {
    const q = query.trim().toLowerCase();
    return (
      (!q || t.title.toLowerCase().includes(q) || (t.artist ?? '').toLowerCase().includes(q) || (t.notes ?? '').toLowerCase().includes(q)) &&
      (mood === 'all' || t.moods.includes(mood)) &&
      (source === 'all' || t.source === source) &&
      (!favOnly || t.favorite) &&
      (!trendOnly || t.trending)
    );
  });
  const uploadingCount = tracks.filter((t) => isFileUploading('audio', t.id)).length;
  const failedCount = tracks.filter((t) => !!fileUploadError('audio', t.id)).length;

  const openNew = () => {
    setEditing(null);
    setFormOpen(true);
  };

  return (
    <div>
      <PageHeader
        title="Audio library"
        emoji="🎧"
        subtitle={`${tracks.length} tracks · ${tracks.filter((t) => t.trending).length} trending · ${tracks.filter((t) => t.license === 'unknown').length} need a licence check${
          uploadingCount ? ` · ${uploadingCount} uploading…` : failedCount ? ` · ${failedCount} upload failed` : ''
        }`}
        actions={
          <Button variant="primary" icon={<Plus className="h-4 w-4" />} onClick={openNew}>
            Add track
          </Button>
        }
      />

      <Card className="mb-5 p-4">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-stone-400" />
            <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search songs, artists, notes…" className="input-base py-2 pl-9" />
          </div>
          <Select value={source} onChange={(e) => setSource(e.target.value as AudioSource | 'all')} wrapperClassName="lg:w-56" className="py-2">
            <option value="all">All sources</option>
            {AUDIO_SOURCES.map((s) => (
              <option key={s.id} value={s.id}>
                {s.label}
              </option>
            ))}
          </Select>
          <div className="flex gap-1.5">
            <Chip active={favOnly} onClick={() => setFavOnly((v) => !v)}>
              ❤️ Favourites
            </Chip>
            <Chip active={trendOnly} onClick={() => setTrendOnly((v) => !v)}>
              🔥 Trending
            </Chip>
          </div>
        </div>
        <div className="scrollbar-none mt-3 flex gap-1.5 overflow-x-auto">
          <Chip active={mood === 'all'} onClick={() => setMood('all')}>
            All moods
          </Chip>
          {MOODS.map((m) => (
            <Chip key={m.id} active={mood === m.id} onClick={() => setMood(m.id)}>
              {m.emoji} {m.label}
            </Chip>
          ))}
        </div>
      </Card>

      {tracks.length === 0 ? (
        <EmptyState
          emoji="🎵"
          title="Your audio shelf is empty"
          description="Save trending reel audio, licensed tracks and your own voiceovers — tagged by mood and BPM."
          action={
            <Button variant="primary" icon={<Plus className="h-4 w-4" />} onClick={openNew}>
              Add your first track
            </Button>
          }
        />
      ) : filtered.length === 0 ? (
        <EmptyState emoji="🔍" title="No tracks match" description="Try clearing a filter." />
      ) : (
        <div className="space-y-3">
          <AnimatePresence initial={false}>
            {filtered.map((t) => (
              <TrackRow
                key={t.id}
                track={t}
                usedIn={usage.get(t.id) ?? 0}
                expanded={expanded === t.id}
                onToggle={() => setExpanded((e) => (e === t.id ? null : t.id))}
                onEdit={() => {
                  setEditing(t);
                  setFormOpen(true);
                }}
              />
            ))}
          </AnimatePresence>
        </div>
      )}
      <TrackForm open={formOpen} onOpenChange={setFormOpen} track={editing} />
    </div>
  );
}

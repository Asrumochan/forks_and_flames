import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { useDropzone } from 'react-dropzone';
import Lightbox, { type Slide } from 'yet-another-react-lightbox';
import Video from 'yet-another-react-lightbox/plugins/video';
import Zoom from 'yet-another-react-lightbox/plugins/zoom';
import 'yet-another-react-lightbox/styles.css';
import ReactPlayer from 'react-player';
import { Download, ExternalLink, HardDrive, Heart, Link2, MoreHorizontal, Search, ShieldCheck, Trash2, UploadCloud } from 'lucide-react';
import { toast } from 'sonner';
import { linkKind } from '../components/content/tabs/AssetsTab';
import MediaThumb, { mediaSrc } from '../components/media/MediaThumb';
import { EmptyState, PageHeader, ProgressBar, Segmented } from '../components/ui/motion';
import { Menu, MenuItem, MenuLabel, MenuSeparator, Modal } from '../components/ui/overlays';
import { Button, Card, Chip, Field, Input, Select } from '../components/ui/primitives';
import { deleteWithUndo, logActivity } from '../lib/actions';
import { db, patchRow } from '../lib/db';
import { releaseBlobUrl, useContents, useMedia } from '../lib/hooks';
import type { MediaAsset } from '../lib/types';
import { bytes, cn, downloadBlob, hostname, isValidUrl, nowISO, uid, youtubeId } from '../lib/utils';

type KindFilter = 'all' | 'image' | 'video' | 'link';

export default function MediaVault() {
  const media = useMedia();
  const contents = useContents();
  const [kind, setKind] = useState<KindFilter>('all');
  const [contentFilter, setContentFilter] = useState('');
  const [favOnly, setFavOnly] = useState(false);
  const [query, setQuery] = useState('');
  const [lightboxIndex, setLightboxIndex] = useState(-1);
  const [player, setPlayer] = useState<MediaAsset | null>(null);
  const [linkOpen, setLinkOpen] = useState(false);
  const [linkUrl, setLinkUrl] = useState('');
  const [linkName, setLinkName] = useState('');
  const [linkContent, setLinkContent] = useState('');
  const [storage, setStorage] = useState<{ usage: number; quota: number } | null>(null);
  const [persisted, setPersisted] = useState<boolean | null>(null);

  useEffect(() => {
    void navigator.storage?.estimate?.().then((e) => setStorage({ usage: e.usage ?? 0, quota: e.quota ?? 0 }));
    void navigator.storage?.persisted?.().then(setPersisted);
  }, [media.length]);

  const filtered = useMemo(
    () =>
      media.filter(
        (m) =>
          (kind === 'all' || m.kind === kind) &&
          (!contentFilter || m.contentId === contentFilter) &&
          (!favOnly || m.favorite) &&
          (!query.trim() || m.name.toLowerCase().includes(query.toLowerCase()) || m.tags.some((t) => t.includes(query.toLowerCase()))),
      ),
    [media, kind, contentFilter, favOnly, query],
  );

  // Uploaded files + direct image links open in the lightbox
  const viewable = filtered.filter((m) => m.source === 'upload' || (m.kind === 'image' && m.url));
  const slides: Slide[] = viewable.map((m) => {
    const src = mediaSrc(m) ?? '';
    return m.kind === 'video' ? { type: 'video' as const, sources: [{ src, type: m.mime || 'video/mp4' }] } : { src, alt: m.name };
  });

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
        contentId: contentFilter || undefined,
        tags: [],
        favorite: false,
        createdAt: nowISO(),
      });
    }
    if (files.length) {
      toast.success(`${files.length} file${files.length > 1 ? 's' : ''} saved to your vault 📸`);
      await logActivity('📸', `Uploaded ${files.length} file${files.length > 1 ? 's' : ''} to the media vault`, 'media');
    }
  };
  const { getRootProps, getInputProps, isDragActive, open: browse } = useDropzone({ onDrop, accept: { 'image/*': [], 'video/*': [] }, noClick: true, noKeyboard: true });

  const addLink = async (e: FormEvent) => {
    e.preventDefault();
    const url = linkUrl.trim();
    if (!isValidUrl(url)) {
      toast.error('Please paste a full link starting with https://');
      return;
    }
    await db.media.add({ id: uid(), name: linkName.trim() || hostname(url), kind: linkKind(url), source: 'link', url, contentId: linkContent || undefined, tags: [], favorite: false, createdAt: nowISO() });
    setLinkOpen(false);
    setLinkUrl('');
    setLinkName('');
    toast.success('Link saved 🔗');
  };

  const openAsset = (m: MediaAsset) => {
    const idx = viewable.findIndex((v) => v.id === m.id);
    if (idx >= 0) return setLightboxIndex(idx);
    if (m.url && (ReactPlayer.canPlay(m.url) || youtubeId(m.url))) return setPlayer(m);
    if (m.url) window.open(m.url, '_blank', 'noopener');
  };

  const download = (m: MediaAsset) => {
    if (m.blob) downloadBlob(m.blob, m.name);
    else if (m.url) window.open(m.url, '_blank', 'noopener');
  };

  const totalUploaded = media.reduce((s, m) => s + (m.size ?? 0), 0);

  return (
    <div {...getRootProps()} className="relative outline-none">
      <input {...getInputProps()} />
      <PageHeader
        title="Media vault"
        emoji="📸"
        subtitle={`${media.length} assets · ${bytes(totalUploaded)} of uploads stored privately in this browser`}
        actions={
          <>
            <Button icon={<Link2 className="h-4 w-4" />} onClick={() => setLinkOpen(true)}>
              Add link
            </Button>
            <Button variant="primary" icon={<UploadCloud className="h-4 w-4" />} onClick={browse}>
              Upload
            </Button>
          </>
        }
      />

      <div className="mb-5 grid gap-4 lg:grid-cols-[1fr_320px]">
        <button
          type="button"
          onClick={browse}
          className="group relative overflow-hidden rounded-[1.75rem] bg-gradient-to-r from-brand via-brand-2 to-brand bg-[length:200%_100%] p-[2px] animate-gradient-x"
        >
          <div className="flex h-full flex-col items-center justify-center gap-2 rounded-[1.65rem] bg-cream-50/95 px-6 py-8 text-center transition group-hover:bg-cream-50/85 dark:bg-espresso-900/95 dark:group-hover:bg-espresso-900/80">
            <motion.div animate={{ y: [0, -6, 0] }} transition={{ duration: 2.4, repeat: Infinity }}>
              <UploadCloud className="h-9 w-9 text-brand" />
            </motion.div>
            <p className="font-display text-xl font-semibold">Drop photos & videos anywhere on this page</p>
            <p className="muted text-sm">Thumbnails, B-roll, plating shots, location scouting — JPG, PNG, WEBP, MP4, MOV</p>
          </div>
        </button>
        <Card className="flex flex-col justify-center gap-3 p-5">
          <div className="flex items-center gap-2 text-sm font-bold">
            <HardDrive className="h-4 w-4 text-brand" /> Browser storage
          </div>
          {storage && storage.quota > 0 ? (
            <>
              <ProgressBar value={(storage.usage / storage.quota) * 100} label="Storage used" />
              <p className="muted text-xs">
                {bytes(storage.usage)} used of ~{bytes(storage.quota)} available
              </p>
            </>
          ) : (
            <p className="muted text-xs">Storage estimate unavailable in this browser.</p>
          )}
          {persisted === false && (
            <Button
              size="sm"
              variant="soft"
              icon={<ShieldCheck className="h-3.5 w-3.5" />}
              onClick={async () => {
                const ok = await navigator.storage?.persist?.();
                setPersisted(!!ok);
                toast[ok ? 'success' : 'message'](ok ? 'Files will not be auto-cleared by the browser 🛡️' : 'The browser declined — export a backup from Settings regularly.');
              }}
            >
              Protect my files from auto-cleanup
            </Button>
          )}
          {persisted && (
            <p className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-700 dark:text-emerald-400">
              <ShieldCheck className="h-3.5 w-3.5" /> Persistent storage on
            </p>
          )}
        </Card>
      </div>

      <div className="mb-5 flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <Segmented<KindFilter>
          layoutId="media-kind"
          value={kind}
          onChange={setKind}
          options={[
            { value: 'all', label: `All · ${media.length}` },
            { value: 'image', label: '🖼️ Images' },
            { value: 'video', label: '🎞️ Videos' },
            { value: 'link', label: '🔗 Links' },
          ]}
        />
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
          <Select value={contentFilter} onChange={(e) => setContentFilter(e.target.value)} wrapperClassName="sm:w-64" className="py-2">
            <option value="">All content</option>
            {contents.map((c) => (
              <option key={c.id} value={c.id}>
                {c.emoji} {c.title}
              </option>
            ))}
          </Select>
          <Chip active={favOnly} onClick={() => setFavOnly((v) => !v)}>
            ❤️ Favourites
          </Chip>
          <div className="relative sm:w-48">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-stone-400" />
            <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search" className="input-base py-2 pl-9" />
          </div>
        </div>
      </div>

      {filtered.length === 0 ? (
        <EmptyState emoji="🖼️" title={media.length ? 'Nothing matches these filters' : 'Your vault is empty'} description="Drop files anywhere on this page or save links to reels, Drive folders and inspiration." />
      ) : (
        <motion.div layout className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4 2xl:grid-cols-5">
          <AnimatePresence initial={false}>
            {filtered.map((m, i) => {
              const linked = m.contentId ? contents.find((c) => c.id === m.contentId) : undefined;
              return (
                <motion.div
                  key={m.id}
                  layout
                  initial={{ opacity: 0, scale: 0.9 }}
                  animate={{ opacity: 1, scale: 1, transition: { delay: Math.min(i * 0.03, 0.3) } }}
                  exit={{ opacity: 0, scale: 0.85 }}
                  className="group relative aspect-square overflow-hidden rounded-3xl bg-stone-200/50 shadow-soft ring-1 ring-stone-200/60 dark:bg-white/5 dark:ring-white/10"
                >
                  <button type="button" onClick={() => openAsset(m)} className="absolute inset-0" aria-label={`Open ${m.name}`}>
                    <MediaThumb asset={m} className="transition-transform duration-700 group-hover:scale-110" />
                  </button>
                  <div className="pointer-events-none absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/75 via-black/30 to-transparent p-3 pt-10 text-white opacity-0 transition-opacity duration-300 group-hover:opacity-100">
                    <p className="truncate text-sm font-semibold">{m.name}</p>
                    <p className="truncate text-[11px] text-white/80">
                      {linked ? `${linked.emoji} ${linked.title}` : m.source === 'link' && m.url ? hostname(m.url) : bytes(m.size)}
                    </p>
                  </div>
                  <div className="absolute right-2 top-2 flex gap-1 opacity-0 transition-opacity group-hover:opacity-100 focus-within:opacity-100">
                    <button
                      type="button"
                      aria-label="Favourite"
                      onClick={() => void patchRow(db.media, m.id, { favorite: !m.favorite })}
                      className="grid h-8 w-8 place-items-center rounded-full bg-black/45 text-white backdrop-blur transition hover:bg-black/65"
                    >
                      <Heart className={cn('h-4 w-4', m.favorite && 'fill-rose-500 text-rose-500')} />
                    </button>
                    <Menu
                      trigger={
                        <button type="button" aria-label="Asset actions" className="grid h-8 w-8 place-items-center rounded-full bg-black/45 text-white backdrop-blur transition hover:bg-black/65">
                          <MoreHorizontal className="h-4 w-4" />
                        </button>
                      }
                    >
                      <MenuItem icon={<Download />} onSelect={() => download(m)}>
                        {m.blob ? 'Download' : 'Open link'}
                      </MenuItem>
                      {m.url && (
                        <MenuItem icon={<ExternalLink />} onSelect={() => window.open(m.url, '_blank', 'noopener')}>
                          Open in new tab
                        </MenuItem>
                      )}
                      <MenuSeparator />
                      <MenuLabel>Attach to content</MenuLabel>
                      <div className="scrollbar-thin max-h-48 overflow-y-auto">
                        <MenuItem onSelect={() => void patchRow(db.media, m.id, { contentId: undefined })}>— None —</MenuItem>
                        {contents.map((c) => (
                          <MenuItem key={c.id} icon={<span>{c.emoji}</span>} onSelect={() => void patchRow(db.media, m.id, { contentId: c.id })}>
                            <span className="max-w-[200px] truncate">{c.title}</span>
                          </MenuItem>
                        ))}
                      </div>
                      <MenuSeparator />
                      <MenuItem
                        icon={<Trash2 />}
                        danger
                        onSelect={() => {
                          releaseBlobUrl(m.id);
                          void deleteWithUndo(db.media, m, `“${m.name}”`);
                        }}
                      >
                        Delete
                      </MenuItem>
                    </Menu>
                  </div>
                  {m.favorite && <Heart className="absolute left-3 top-3 h-4 w-4 fill-rose-500 text-rose-500 drop-shadow group-hover:opacity-0" />}
                </motion.div>
              );
            })}
          </AnimatePresence>
        </motion.div>
      )}

      <AnimatePresence>
        {isDragActive && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="pointer-events-none fixed inset-0 z-[90] grid place-items-center bg-brand/20 backdrop-blur-sm"
          >
            <motion.div initial={{ scale: 0.9 }} animate={{ scale: 1 }} className="glass-strong rounded-[2rem] px-10 py-8 text-center">
              <UploadCloud className="mx-auto h-12 w-12 animate-bounce text-brand" />
              <p className="mt-3 font-display text-2xl font-semibold">Drop to add to your vault</p>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      <Lightbox open={lightboxIndex >= 0} index={lightboxIndex} close={() => setLightboxIndex(-1)} slides={slides} plugins={[Video, Zoom]} />

      <Modal open={!!player} onOpenChange={(o) => !o && setPlayer(null)} title={player?.name ?? 'Video'} size="lg">
        {player?.url && (
          <div className="aspect-video overflow-hidden rounded-2xl bg-black">
            <ReactPlayer url={player.url} controls playing width="100%" height="100%" />
          </div>
        )}
      </Modal>

      <Modal
        open={linkOpen}
        onOpenChange={setLinkOpen}
        title="Save a link"
        description="YouTube, Instagram reels, Google Drive folders, Pinterest boards — anything."
        footer={
          <>
            <Button variant="ghost" onClick={() => setLinkOpen(false)}>
              Cancel
            </Button>
            <Button variant="primary" type="submit" form="link-form">
              Save link
            </Button>
          </>
        }
      >
        <form id="link-form" onSubmit={addLink} className="space-y-4">
          <Field label="URL">
            <Input value={linkUrl} onChange={(e) => setLinkUrl(e.target.value)} placeholder="https://youtu.be/…" autoFocus />
          </Field>
          <Field label="Name (optional)">
            <Input value={linkName} onChange={(e) => setLinkName(e.target.value)} placeholder="Plating inspiration" />
          </Field>
          <Field label="Attach to content (optional)">
            <Select value={linkContent} onChange={(e) => setLinkContent(e.target.value)}>
              <option value="">— None —</option>
              {contents.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.emoji} {c.title}
                </option>
              ))}
            </Select>
          </Field>
        </form>
      </Modal>
    </div>
  );
}

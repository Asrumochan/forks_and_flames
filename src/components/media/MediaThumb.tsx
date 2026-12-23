import { Film, Link2, Play } from 'lucide-react';
import { blobUrl } from '../../lib/hooks';
import type { MediaAsset } from '../../lib/types';
import { cn, hostname, isImageUrl, youtubeId } from '../../lib/utils';

/** Where to show a media asset from: the picked file while it uploads, then its Cloudinary URL (or the link). */
export function mediaSrc(asset: MediaAsset): string | undefined {
  return (asset.source === 'upload' && blobUrl(asset.id, asset.blob)) || asset.url;
}

/** A small, compressed version of a Cloudinary photo for thumbnails; other URLs are returned unchanged. */
function thumbnail(url: string): string {
  return url.includes('res.cloudinary.com/') && url.includes('/image/upload/')
    ? url.replace('/image/upload/', '/image/upload/c_fill,w_480,h_480,q_auto,f_auto/')
    : url;
}

/** Visual preview for any media asset: image, video (first frame) or link card. */
export default function MediaThumb({ asset, className }: { asset: MediaAsset; className?: string }) {
  const src = mediaSrc(asset);
  const yt = asset.source === 'link' ? youtubeId(asset.url) : null;

  if (asset.kind === 'image' && src) {
    return <img src={thumbnail(src)} alt={asset.name} loading="lazy" className={cn('h-full w-full object-cover', className)} />;
  }

  if (asset.kind === 'video' && src && !yt) {
    return (
      <div className={cn('relative h-full w-full bg-stone-900', className)}>
        <video src={`${src}#t=0.1`} preload="metadata" muted playsInline className="h-full w-full object-cover" />
        <span className="absolute inset-0 grid place-items-center">
          <span className="grid h-10 w-10 place-items-center rounded-full bg-black/45 text-white backdrop-blur">
            <Play className="h-4 w-4 fill-white" />
          </span>
        </span>
      </div>
    );
  }

  if (yt) {
    return (
      <div className={cn('relative h-full w-full bg-stone-900', className)}>
        <img src={`https://img.youtube.com/vi/${yt}/hqdefault.jpg`} alt={asset.name} loading="lazy" className="h-full w-full object-cover" />
        <span className="absolute inset-0 grid place-items-center">
          <span className="grid h-10 w-10 place-items-center rounded-full bg-red-600/90 text-white shadow-lg">
            <Play className="h-4 w-4 fill-white" />
          </span>
        </span>
      </div>
    );
  }

  if (asset.source === 'link' && asset.url && isImageUrl(asset.url)) {
    return <img src={asset.url} alt={asset.name} loading="lazy" className={cn('h-full w-full object-cover', className)} />;
  }

  return (
    <div
      className={cn(
        'flex h-full w-full flex-col items-center justify-center gap-2 bg-gradient-to-br from-brand/15 to-brand-2/15 p-3 text-center',
        className,
      )}
    >
      {asset.kind === 'video' ? <Film className="h-7 w-7 text-brand" /> : <Link2 className="h-7 w-7 text-brand" />}
      <span className="line-clamp-1 text-xs font-semibold text-stone-600 dark:text-stone-300">{asset.url ? hostname(asset.url) : asset.name}</span>
    </div>
  );
}

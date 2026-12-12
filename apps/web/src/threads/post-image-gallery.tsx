import type { CSSProperties } from 'react';
import { m } from '../paraglide/messages.js';
import type { DocumentImagePresentation } from './document-media';
import { NativeDocumentImage } from './document-media-image';

export type PostPhoto = Readonly<{ image: DocumentImagePresentation; alt: string }>;
export type GalleryProps = { images: readonly PostPhoto[]; href: string; locale: string };

export function PostImageGallery({ images, href, locale }: GalleryProps) {
  const first = images[0];
  if (!first) return null;
  const single = images.length === 1;
  const tiles = images.slice(0, 4);
  return (
    <div
      data-slot="post-image-gallery"
      role="group"
      aria-label={m.feed_photo_gallery({}, { locale: locale as never })}
      className={
        single
          ? 'relative isolate z-20 w-full min-w-0'
          : 'relative isolate z-20 grid aspect-[16/9] w-full min-w-0 grid-cols-2 grid-rows-2 gap-0.5 overflow-hidden rounded-2xl'
      }
      style={
        single
          ? ({
              '--feed-image-ratio': Math.min(2, Math.max(0.75, first.image.width / first.image.height)),
            } as CSSProperties)
          : undefined
      }
    >
      {tiles.map((photo, index) => (
        <div
          key={photo.image.id}
          className={
            tiles.length === 2 || (tiles.length === 3 && index === 0)
              ? 'relative row-span-2 min-h-0 min-w-0'
              : 'relative min-h-0 min-w-0'
          }
        >
          <NativeDocumentImage {...photo} locale={locale} feedHref={href} tile={!single} inspectable={false} />
          {index === 3 && images.length > 4 ? (
            <span className="pointer-events-none absolute inset-0 z-30 grid place-items-center bg-black/45 text-xl font-semibold text-white">
              +{new Intl.NumberFormat(locale).format(images.length - 4)}
            </span>
          ) : null}
        </div>
      ))}
    </div>
  );
}

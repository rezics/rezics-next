import { MediaButton } from '@rezics/ui/media-viewer';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { useId, useLayoutEffect, useRef, useState, type KeyboardEvent } from 'react';
import { m } from '../paraglide/messages.js';
import type { DocumentImagePresentation } from './document-media';
import { NativeDocumentImage } from './document-media-image';
import { PostImageViewerProvider } from './post-image-viewer-provider';

export type PostPhoto = Readonly<{ image: DocumentImagePresentation; alt: string }>;
export type GalleryProps = { images: readonly PostPhoto[]; locale: string };

export function PostImageGallery({ images, locale }: GalleryProps) {
  if (!images.length) return null;
  // The owning post keys the visit by reader and revision. Retire a changed disclosure within that visit too.
  const selection = images.map(({ image }) => image.id + image.digest).join();
  return <PostPhotos key={selection} images={images} locale={locale} />;
}

const edge = 1;
const initial = { index: 0, previous: false, next: false };

function tileIndex(row: Element, target: EventTarget) {
  return Array.from(row.children).findIndex((tile) => tile.contains(target as Node));
}

function focusTile(tile: Element) {
  const target = tile.querySelector<HTMLElement>('button:not(:disabled):not([hidden])') ?? tile.querySelector('figure');
  target?.focus({ preventScroll: true });
}

function PostPhotos({ images, locale }: GalleryProps) {
  const id = useId();
  const track = useRef<HTMLDivElement>(null);
  const [position, setPosition] = useState(initial);
  const single = images.length === 1;
  const overflow = position.previous || position.next;
  const options = { locale: locale as never };
  const ratios = images.map(({ image }) => image.width / image.height);
  // Leave a glimpse of the next image. A panorama can letterbox without reducing every portrait to a sliver.
  const widest = Math.max(...ratios);
  const height =
    images.length === 2 && widest <= 1
      ? `min(calc((100cqi - 0.375rem) / ${ratios[0]! + ratios[1]!}),68cqi,19.375rem,52svh)`
      : `min(${Math.min(68, 84 / Math.min(3, widest))}cqi,19.375rem,52svh)`;

  useLayoutEffect(() => {
    const row = track.current;
    if (!row || single) return;
    const measure = () => {
      const left = Math.abs(row.scrollLeft);
      const previous = left > edge;
      const next = row.scrollWidth - row.clientWidth - left > edge;
      const focused = row.ownerDocument.activeElement;
      const bounds = row.getBoundingClientRect();
      const center = (bounds.left + bounds.right) / 2;
      let index = previous && !next ? images.length - 1 : 0;
      let nearest = Infinity;
      for (let i = 0; i < row.children.length; i++) {
        const tile = row.children[i]!;
        const box = tile.getBoundingClientRect();
        if (tile.contains(focused) && box.left >= bounds.left - edge && box.right <= bounds.right + edge) {
          index = i;
          break;
        }
        const distance = Math.abs((box.left + box.right) / 2 - center);
        if (previous && next && distance < nearest) {
          index = i;
          nearest = distance;
        }
      }
      // A swipe after keyboard use should leave Enter on the visible image.
      if (
        focused?.matches('button[aria-haspopup="dialog"]') &&
        row.contains(focused) &&
        !row.children[index]!.contains(focused)
      )
        focusTile(row.children[index]!);
      setPosition((old) =>
        old.index === index && old.previous === previous && old.next === next ? old : { index, previous, next },
      );
    };
    measure();
    const observer = typeof ResizeObserver === 'function' ? new ResizeObserver(measure) : undefined;
    observer?.observe(row);
    row.addEventListener('scroll', measure, { passive: true });
    return () => {
      observer?.disconnect();
      row.removeEventListener('scroll', measure);
    };
  }, [images.length, single]);

  function select(index: number, focus = true) {
    const row = track.current;
    const tile = row?.children[index];
    if (!row || !tile) return;
    const bounds = row.getBoundingClientRect();
    const box = tile.getBoundingClientRect();
    const left = (box.left + box.right - bounds.left - bounds.right) / 2;
    if (row.scrollWidth > row.clientWidth + edge) row.scrollBy({ left, behavior: 'instant' });
    setPosition((old) => ({ ...old, index }));
    if (focus) focusTile(tile);
  }

  function navigate(event: KeyboardEvent<HTMLDivElement>) {
    if (single || event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
    const step = getComputedStyle(event.currentTarget).direction === 'rtl' ? -1 : 1;
    const index = track.current ? tileIndex(track.current, event.target) : -1;
    const current = index < 0 ? position.index : index;
    const adjacent = { ArrowLeft: current - step, ArrowRight: current + step, Home: 0, End: images.length - 1 };
    if (!Object.hasOwn(adjacent, event.key)) return;
    event.preventDefault();
    select(adjacent[event.key as keyof typeof adjacent]);
  }

  return (
    <PostImageViewerProvider
      locale={locale}
      onPreviewReturn={(trigger) => {
        const row = track.current;
        if (row && !single) select(tileIndex(row, trigger), false);
      }}
    >
      <div
        data-slot="post-image-gallery"
        role="group"
        aria-label={m.feed_photo_gallery({}, options)}
        className="relative isolate z-20 @container w-full min-w-0"
        onKeyDown={navigate}
      >
        <div
          id={id}
          ref={track}
          className={
            single
              ? 'w-full max-h-[min(68svh,32rem)]'
              : 'isolate flex snap-x snap-mandatory gap-1.5 overflow-x-auto overflow-y-hidden overscroll-x-contain rounded-xl [scrollbar-width:none]'
          }
          style={single ? { aspectRatio: ratios[0] } : { height }}
        >
          {images.map((photo, index) => (
            <div
              key={photo.image.id}
              className={single ? 'size-full' : 'h-full max-w-[84cqi] min-w-11 flex-none snap-center'}
              style={single ? undefined : { aspectRatio: ratios[index] }}
            >
              <NativeDocumentImage
                {...photo}
                locale={locale}
                tile={{ index, count: images.length, tabIndex: !overflow || position.index === index ? 0 : -1 }}
              />
            </div>
          ))}
        </div>
        {overflow && (
          <span
            aria-hidden
            className="pointer-events-none absolute end-2 bottom-2 z-10 rounded-full bg-black/60 px-2 py-0.5 text-xs text-white tabular-nums"
            dir="ltr"
          >
            {position.index + 1} / {images.length}
          </span>
        )}
        {([-1, 1] as const).map((step) => {
          const previous = step === -1;
          if (!(previous ? position.previous : position.next)) return null;
          const Icon = previous ? ChevronLeft : ChevronRight;
          return (
            <MediaButton
              key={step}
              aria-controls={id}
              aria-label={previous ? m.subject_gallery_previous({}, options) : m.subject_gallery_next({}, options)}
              className={`absolute top-1/2 size-8 -translate-y-1/2 rounded-full bg-background text-foreground opacity-100 shadow-md ring-1 ring-border pointer-coarse:size-11 [&>svg]:size-4 ${previous ? 'start-2' : 'end-2'}`}
              onClick={() => select(position.index + step)}
            >
              <Icon aria-hidden className="rtl:rotate-180" />
            </MediaButton>
          );
        })}
      </div>
    </PostImageViewerProvider>
  );
}

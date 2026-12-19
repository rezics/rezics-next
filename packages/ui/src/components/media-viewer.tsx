'use client';

import { ChevronLeft, ChevronRight, X } from 'lucide-react';
import { useLayoutEffect, useMemo, useRef, type ReactNode, type RefObject, type SyntheticEvent } from 'react';
import Lightbox, { type Slide, type SlideImage, type SlideVideo, type ZoomRef } from 'yet-another-react-lightbox';
import Inline from 'yet-another-react-lightbox/plugins/inline';
import Video from 'yet-another-react-lightbox/plugins/video';
import Zoom from 'yet-another-react-lightbox/plugins/zoom';
import 'yet-another-react-lightbox/styles.css';
import { Button } from '../shadcn/button';
import { DialogClose, DialogContent, DialogTitle } from '../shadcn/dialog';

declare module 'yet-another-react-lightbox' {
  interface SlideTypes {
    content: { type: 'content'; index: number };
  }
}

type MediaLabels = { label: string; previous: string; next: string };
export type MediaPosition = { index: number; count: number; onSelect: (index: number) => void };
export type MediaZoom = ZoomRef;

const maxZoomPixelRatio = 3;
export function actualPixelZoom(zoom: MediaZoom) {
  return Math.max(1, zoom.maxZoom / maxZoomPixelRatio);
}

// An admitted slide may portal its inspector outside the inline carousel.
function isolatePortal(event: SyntheticEvent<HTMLElement>) {
  if ('key' in event && event.key === 'Escape') return;
  if (!event.currentTarget.contains(event.target as Node)) event.stopPropagation();
}

const contentPlugins = [Inline];
const imagePlugins = [Inline, Zoom];
const videoPlugins = [Inline, Video];
const hideButton = () => null;

/** The host resolves only the current item. Offscreen slides carry no URL, credit or provider frame. */
export function MediaStage({
  index,
  count,
  onSelect,
  labels,
  children,
  media,
  zoom,
  onError,
}: MediaPosition & {
  labels: MediaLabels;
  children?: ReactNode;
  media?: SlideImage | SlideVideo;
  zoom?: { ref: RefObject<ZoomRef | null>; in: string; out: string; onChange: (value: number) => void };
  onError?: () => void;
}) {
  const slides = useMemo(
    () =>
      Array.from({ length: count }, (_, position): Slide =>
        position === index && media ? media : { type: 'content', index: position },
      ),
    [count, index, media],
  );

  return (
    <div
      data-slot="media-stage"
      className="size-full min-h-0 min-w-0 overflow-hidden rounded-lg"
      onErrorCapture={(event) => {
        const target = event.target as HTMLElement;
        if (target.tagName === 'IMG' && media && media.type !== 'video' && target.getAttribute('src') === media.src)
          onError?.();
      }}
    >
      <Lightbox
        plugins={media?.type === 'video' ? videoPlugins : media ? imagePlugins : contentPlugins}
        index={index}
        slides={slides}
        carousel={{
          preload: 0,
          finite: count < 2,
          padding: 0,
          spacing: 0,
          imageProps: {
            tabIndex: 0,
            className: 'focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring',
          },
        }}
        animation={{ swipe: 220, navigation: 0 }}
        labels={{
          Previous: labels.previous,
          Next: labels.next,
          'Photo gallery': labels.label,
          Lightbox: labels.label,
          Carousel: labels.label,
          Slide: labels.label,
          '{index} of {total}': '{index} / {total}',
          ...(zoom && { 'Zoom in': zoom.in, 'Zoom out': zoom.out }),
        }}
        styles={{ container: { backgroundColor: media ? '#0b0b0c' : 'transparent' } }}
        controller={{
          closeOnEscape: false,
          disableSwipeNavigation: count < 2,
          ...(media?.type === 'image' ? { touchAction: 'none' } : {}),
        }}
        zoom={{ scrollToZoom: true, maxZoomPixelRatio, ...(zoom ? { ref: zoom.ref } : {}) }}
        render={{
          buttonPrev: hideButton,
          buttonNext: hideButton,
          slide: ({ slide }) =>
            slide.type === 'content' && slide.index === index ? (
              <div
                className="size-full min-h-0 min-w-0"
                onPointerDown={isolatePortal}
                onKeyDown={isolatePortal}
                onWheel={isolatePortal}
              >
                {children}
              </div>
            ) : undefined,
        }}
        on={{
          view: ({ index: next }) => {
            if (next !== index && next < count) onSelect(next);
          },
          zoom: ({ zoom: value }) => zoom?.onChange(value),
        }}
      />
    </div>
  );
}

/** Keep navigation available even while the next slide awaits admission or a retry. */
export function MediaViewerDialog({
  labels,
  title,
  lang,
  index,
  count,
  onSelect,
  returnFocus,
  children,
}: MediaPosition & {
  labels: MediaLabels & { close: string };
  title: string;
  lang?: string | undefined;
  returnFocus: () => HTMLElement | false;
  children: ReactNode;
}) {
  const popup = useRef<HTMLDivElement>(null);
  const previous = useRef(index);
  useLayoutEffect(() => {
    // When a swipe retires a focused image the next arrow key still belongs to this dialog.
    const current = popup.current;
    if (previous.current !== index && current && current.ownerDocument.activeElement === current.ownerDocument.body) {
      current.focus({ preventScroll: true });
    }
    previous.current = index;
  }, [index]);
  const move = (offset: number) => onSelect((index + count + offset) % count);
  return (
    <DialogContent
      ref={popup}
      showCloseButton={false}
      finalFocus={returnFocus}
      className="h-dvh w-screen max-w-none motion-reduce:animate-none motion-reduce:transition-none grid-rows-[auto_minmax(0,1fr)] gap-2 overflow-hidden rounded-none bg-background px-3 pt-[max(0.5rem,env(safe-area-inset-top))] pb-[max(0.75rem,env(safe-area-inset-bottom))] text-foreground sm:max-w-none sm:px-5"
      onKeyDown={(event) => {
        if (
          count < 2 ||
          event.defaultPrevented ||
          event.altKey ||
          event.ctrlKey ||
          event.metaKey ||
          (event.target as HTMLElement).closest('[data-slot="media-stage"]')
        )
          return;
        const rtl = getComputedStyle(event.currentTarget).direction === 'rtl';
        if (event.key === 'Home') onSelect(0);
        else if (event.key === 'End') onSelect(count - 1);
        else if (event.key === 'ArrowLeft' || event.key === 'ArrowRight')
          move((event.key === 'ArrowRight') !== rtl ? 1 : -1);
        else return;
        event.preventDefault();
      }}
    >
      <div className="flex min-w-0 items-center gap-1">
        <DialogTitle
          lang={lang}
          title={title}
          className="min-w-0 flex-1 truncate text-sm font-medium"
          aria-live="polite"
        >
          {title}
        </DialogTitle>
        {count > 1 && (
          <>
            <Button type="button" variant="ghost" size="icon" aria-label={labels.previous} onClick={() => move(-1)}>
              <ChevronLeft aria-hidden className="rtl:rotate-180" />
            </Button>
            <span className="text-xs tabular-nums" dir="ltr">
              {index + 1} / {count}
            </span>
            <Button type="button" variant="ghost" size="icon" aria-label={labels.next} onClick={() => move(1)}>
              <ChevronRight aria-hidden className="rtl:rotate-180" />
            </Button>
          </>
        )}
        <DialogClose render={<Button type="button" variant="ghost" size="icon" aria-label={labels.close} />}>
          <X aria-hidden />
        </DialogClose>
      </div>
      {children}
    </DialogContent>
  );
}

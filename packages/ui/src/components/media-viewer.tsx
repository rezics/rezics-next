'use client';

import { ChevronLeft, ChevronRight, Maximize, Minimize, X } from 'lucide-react';
import {
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ComponentProps,
  type ReactNode,
  type RefObject,
  type SyntheticEvent,
} from 'react';
import Lightbox, { type Slide, type SlideImage, type SlideVideo, type ZoomRef } from 'yet-another-react-lightbox';
import Inline from 'yet-another-react-lightbox/plugins/inline';
import Video from 'yet-another-react-lightbox/plugins/video';
import Zoom from 'yet-another-react-lightbox/plugins/zoom';
import 'yet-another-react-lightbox/styles.css';
import { cn } from '../utils';
import { DialogClose, DialogContent, DialogTitle } from '../shadcn/dialog';

declare module 'yet-another-react-lightbox' {
  interface SlideTypes {
    content: { type: 'content'; index: number };
  }
}

type MediaLabels = { label: string; previous: string; next: string };
export type MediaPosition = { index: number; count: number; onSelect: (index: number) => void; finite?: boolean };
export type MediaZoom = ZoomRef;

/** A transparent hit target that stays legible over both light and dark artwork. */
export function MediaButton({ className, title, ...props }: ComponentProps<'button'>) {
  return (
    <button
      type="button"
      title={title ?? props['aria-label']}
      className={cn(
        'inline-flex size-11 shrink-0 cursor-pointer items-center justify-center border-0 bg-transparent p-0 leading-none text-current opacity-80 transition-opacity hover:opacity-100 focus-visible:opacity-100 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-current disabled:cursor-default disabled:opacity-35 aria-disabled:opacity-35 [&>svg]:size-6',
        className,
      )}
      {...props}
    />
  );
}

type FullscreenLabels = { fullscreen: string; exitFullscreen: string };

function FullscreenButton({ target, labels }: { target: RefObject<HTMLDivElement | null>; labels: FullscreenLabels }) {
  const [state, setState] = useState<'enter' | 'exit' | null>(null);
  useEffect(() => {
    const node = target.current;
    if (!node) return;
    const doc = node.ownerDocument;
    if (!doc.fullscreenEnabled || !node.requestFullscreen) return;
    const update = () => setState(doc.fullscreenElement === node ? 'exit' : 'enter');
    update();
    doc.addEventListener('fullscreenchange', update);
    return () => doc.removeEventListener('fullscreenchange', update);
  }, [target]);
  if (!state) return null;
  return (
    <MediaButton
      aria-label={state === 'exit' ? labels.exitFullscreen : labels.fullscreen}
      onClick={async () => {
        const node = target.current;
        if (!node) return;
        try {
          if (node.ownerDocument.fullscreenElement === node) await node.ownerDocument.exitFullscreen();
          else await node.requestFullscreen();
        } catch {
          // An embedding document can decline fullscreen. The viewport viewer remains usable.
          setState(null);
        }
      }}
    >
      {state === 'exit' ? <Minimize aria-hidden /> : <Maximize aria-hidden />}
    </MediaButton>
  );
}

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
  finite = false,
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
  zoom?: {
    ref: RefObject<ZoomRef | null>;
    in: string;
    out: string;
    tools?: ReactNode;
    onChange: (value: number) => void;
  };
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
      className="size-full min-h-0 min-w-0 overflow-hidden"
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
          finite: finite || count < 2,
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
        toolbar={{ buttons: zoom ? [zoom.tools, 'zoom'] : [] }}
        styles={{
          container: { backgroundColor: media ? '#000' : 'transparent' },
          toolbar: { insetInlineEnd: '5.75rem', padding: '0.375rem 0', alignItems: 'center' },
        }}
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
  finite = false,
  labels,
  title,
  lang,
  index,
  count,
  onSelect,
  returnFocus,
  children,
  video = false,
  showTitle = true,
  showFullscreen = true,
}: MediaPosition & {
  labels: MediaLabels & FullscreenLabels & { close: string };
  video?: boolean;
  showTitle?: boolean;
  showFullscreen?: boolean;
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
  const atEdge = (offset: number) => finite && (index + offset < 0 || index + offset >= count);
  const move = (offset: number) => {
    if (!atEdge(offset)) onSelect((index + count + offset) % count);
  };
  return (
    <DialogContent
      ref={popup}
      showCloseButton={false}
      finalFocus={returnFocus}
      className="dark h-dvh max-h-none w-screen max-w-none grid-rows-[minmax(0,1fr)] gap-0 overflow-hidden rounded-none bg-black p-0 text-white ring-0 motion-reduce:animate-none motion-reduce:transition-none sm:max-w-none [&:fullscreen]:inset-0 [&:fullscreen]:translate-none"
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
      <div className="relative min-h-0 min-w-0 overflow-hidden [margin-block:env(safe-area-inset-top)_env(safe-area-inset-bottom)] [margin-inline:env(safe-area-inset-left)_env(safe-area-inset-right)]">
        <div className="pointer-events-none absolute inset-x-0 top-0 z-10 flex h-14 items-center gap-3 pe-1 ps-2 min-[22rem]:ps-4 text-white drop-shadow-[0_1px_3px_rgba(0,0,0,0.9)]">
          {count > 1 && (
            <span className={cn('shrink-0 text-xs tabular-nums', video && 'max-sm:ms-20')} dir="ltr">
              {index + 1} / {count}
            </span>
          )}
          <DialogTitle
            lang={lang}
            title={title}
            className={cn(
              'min-w-0 truncate text-sm font-medium sm:text-base',
              !video && 'max-sm:sr-only sm:me-44',
              !showTitle && 'sr-only',
            )}
            aria-live="polite"
          >
            {title}
          </DialogTitle>
          <div className="pointer-events-auto ms-auto flex shrink-0">
            {showFullscreen && <FullscreenButton target={popup} labels={labels} />}
            <DialogClose render={<MediaButton aria-label={labels.close} />}>
              <X aria-hidden />
            </DialogClose>
          </div>
        </div>
        {count > 1 &&
          ([-1, 1] as const).map((delta) => {
            const Icon = delta === -1 ? ChevronLeft : ChevronRight;
            return (
              <MediaButton
                key={delta}
                aria-disabled={atEdge(delta) || undefined}
                aria-label={delta === -1 ? labels.previous : labels.next}
                className={cn(
                  'absolute top-1/2 z-10 -translate-y-1/2 text-white aria-disabled:cursor-default drop-shadow-[0_1px_3px_rgba(0,0,0,0.9)] sm:size-16 [&>svg]:size-8',
                  delta === -1 ? 'start-0' : 'end-0',
                  video && 'max-sm:top-1.5 max-sm:translate-y-0',
                  video && delta === 1 && 'max-sm:start-11 max-sm:end-auto',
                )}
                onClick={() => move(delta)}
              >
                <Icon aria-hidden className="rtl:rotate-180" />
              </MediaButton>
            );
          })}
        <div
          className={cn(
            'grid size-full min-h-0 min-w-0 grid-rows-[minmax(0,1fr)]',
            video && 'mt-14 h-[calc(100%-3.5rem)] grid-rows-[minmax(18rem,1fr)] overflow-auto sm:px-16',
          )}
        >
          {children}
        </div>
      </div>
    </DialogContent>
  );
}

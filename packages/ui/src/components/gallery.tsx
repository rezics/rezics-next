'use client';

import { ChevronLeft, ChevronRight } from 'lucide-react';
import { useId, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { cn } from '../utils';
import { ChoiceField } from '../patterns/choice-field';
import { Dialog } from '../shadcn/dialog';
import { MediaButton, MediaStage, MediaViewerDialog, type MediaPosition } from './media-viewer';
import { GalleryArrow, GalleryFilmstrip } from './gallery-filmstrip';
import { YouTubePlayer } from './gallery-video-player';

/** An admitted image can use the gallery's DialogTrigger and portal its own inspection UI here. */
export type GalleryInspection = MediaPosition & { panel: HTMLDivElement | null };

export type GalleryExpansion = { onExpand: () => void; expanded: boolean };

export type GalleryOptions = {
  /** An independently catalogued work can be opened even when no image or playback is available. */
  renderWork?: (
    entry: Extract<GalleryEntry, { kind: 'work' }>,
    stage: boolean,
    expansion?: GalleryExpansion,
  ) => ReactNode;
  /** Render only admitted thumbnails. A numbered tile remains if its image is unavailable. */
  renderThumbnail?: (entry: Extract<GalleryEntry, { kind: 'image' }>) => ReactNode;
  renderWorkThumbnail?: (entry: Extract<GalleryEntry, { kind: 'work' }>) => ReactNode;
  captionAction?: ReactNode;
  entryAction?: ReactNode;
  selection?: { id: string | undefined; onChange: (id: string) => void };
  /** Let the host place its admitted image in the shared media dialog. */
  closeInspector?: string;
};
export { YouTubePlayer };
export { galleryVideoAddresses } from './gallery-video';

type MediaEntry = {
  id: string;
  title: string;
  lang?: string;
};

export type GalleryEntry =
  | (MediaEntry & { kind: 'image'; purpose?: 'screenshot' })
  | (MediaEntry & { kind: 'work'; medium: 'video' | 'artwork'; repeated?: boolean });

export type GalleryMessages = {
  label: string;
  choose: string;
  previous: string;
  next: string;
  empty: string;
  fullscreen: string;
  exitFullscreen: string;
};

/** Keep one React tree, media element and track selection when expanding the current work.
 * A state-preserving move also keeps a consenting provider iframe connected in supporting browsers. */
function WorkStage({ children, panel }: { children: ReactNode; panel: HTMLElement | null }) {
  const inline = useRef<HTMLDivElement>(null);
  const [host, setHost] = useState<HTMLDivElement>();
  useLayoutEffect(() => {
    const node = inline.current!.ownerDocument.createElement('div');
    node.className = 'min-w-0';
    setHost(node);
    return () => node.remove();
  }, []);
  useLayoutEffect(() => {
    const parent = panel ?? inline.current;
    if (!host || !parent || host.parentNode === parent) return;
    if (parent.moveBefore && host.isConnected && parent.isConnected) parent.moveBefore(host, null);
    else parent.append(host);
  }, [host, panel]);
  return (
    <div ref={inline} className="min-w-0">
      {host ? createPortal(children, host) : children}
    </div>
  );
}

export function Gallery({
  entries,
  messages,
  renderImage,
  navigation = 'select',
  ...options
}: GalleryOptions & {
  entries: readonly GalleryEntry[];
  messages: GalleryMessages;
  navigation?: 'select' | 'numbered' | 'carousel' | 'filmstrip' | 'browse';
  /** Mount only the selected image, through the caller's admitted media reader. */
  renderImage: (entry: Extract<GalleryEntry, { kind: 'image' }>, inspection?: GalleryInspection) => ReactNode;
}) {
  const [local, setLocal] = useState<string>();
  const selected = options.selection ? options.selection.id : local;
  const setSelected = options.selection?.onChange ?? setLocal;
  const [expanded, setExpanded] = useState(false);
  const [panel, setPanel] = useState<HTMLDivElement | null>(null);
  const opener = useRef<HTMLElement | null>(null);
  const control = useRef<HTMLElement | null>(null);
  const activeRef = (node: HTMLElement | null) => {
    control.current = node;
  };
  const selectId = useId();
  const headingId = useId();
  const index = Math.max(
    0,
    entries.findIndex((entry) => entry.id === selected),
  );
  const entry = entries[index];

  if (!entry) return <p className="text-sm text-muted-foreground">{messages.empty}</p>;
  const open = expanded && !!options.closeInspector;
  const numbered = navigation === 'numbered';
  const staged = navigation === 'filmstrip' || navigation === 'carousel';
  const count = entries.length;
  const onSelect = (next: number) => {
    const item = entries[next];
    if (item) setSelected(item.id);
  };
  const position = { count, index, onSelect };
  const labels = { ...messages, label: entry.title };
  const inspection = options.closeInspector ? { ...position, panel: open ? panel : null } : undefined;
  const video = entry.kind === 'work' && entry.medium === 'video';
  const expansion: GalleryExpansion | undefined =
    video && options.closeInspector
      ? {
          expanded: open,
          onExpand: () => {
            if (!open) opener.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
            setExpanded(!open);
          },
        }
      : undefined;
  const work = entry.kind === 'work' && options.renderWork?.(entry, staged || open, expansion);
  const media = (
    <div
      key={entry.id}
      className={cn(staged && !work && 'size-full', navigation === 'carousel' && 'mx-auto max-w-[1400px] p-4')}
    >
      {entry.kind === 'image' ? (
        renderImage(entry, inspection)
      ) : (
        <WorkStage panel={open ? panel : null}>{work}</WorkStage>
      )}
    </div>
  );
  const browse = navigation === 'browse';
  const rail = !numbered && count > 1 && !entries.some((item) => item.kind === 'work' && item.medium === 'video');
  const strip = count > 1 && (
    <GalleryFilmstrip
      entries={entries}
      messages={messages}
      index={index}
      onSelect={onSelect}
      activeRef={activeRef}
      renderThumbnail={options.renderThumbnail}
      renderWorkThumbnail={options.renderWorkThumbnail}
    />
  );
  const heading = (
    <div className="flex min-w-0 items-center gap-3 text-sm">
      <h2
        lang={entry.lang}
        aria-live="polite"
        className={video ? 'sr-only' : 'min-w-0 flex-1 truncate text-muted-foreground'}
        title={entry.title}
      >
        {entry.title}
      </h2>
      {options.captionAction}
    </div>
  );
  const stage = staged && (
    <section data-slot="gallery" aria-label={messages.label} className="min-w-0">
      {work && !video && navigation === 'filmstrip' && heading}
      <div
        data-slot="gallery-stage"
        className={cn(
          'relative w-full min-w-0 rounded-xl',
          !work && 'aspect-video',
          !video && (navigation === 'filmstrip' ? 'bg-muted' : 'max-h-[500px]'),
        )}
      >
        {work ? (
          media
        ) : (
          <MediaStage {...position} labels={labels}>
            {media}
          </MediaStage>
        )}
      </div>
      {navigation === 'filmstrip' ? (
        <>
          {strip}
          {(!work || video) && heading}
        </>
      ) : (
        <div className="flex min-h-14 items-center justify-center gap-2">
          <h2 lang={entry.lang} aria-live="polite" className="sr-only">
            {entry.title}
          </h2>
          {count > 1 && (
            <>
              <GalleryArrow previous messages={messages} onClick={() => onSelect((index + count - 1) % count)} />
              <div
                role="group"
                aria-label={messages.choose}
                data-slot="gallery-selector"
                className="flex flex-wrap items-center justify-center"
              >
                {entries.map((item) => (
                  <button
                    type="button"
                    ref={item === entry ? activeRef : null}
                    key={item.id}
                    lang={item.lang}
                    aria-label={item.title}
                    aria-pressed={item.id === entry.id}
                    className="ui-touch-target grid h-11 w-6 cursor-pointer place-content-center rounded-sm focus-visible:outline-2 focus-visible:outline-ring"
                    onClick={() => setSelected(item.id)}
                  >
                    <span
                      aria-hidden="true"
                      className={cn(
                        'size-2.5 rounded-full',
                        item.id === entry.id ? 'bg-primary' : 'bg-muted-foreground/40',
                      )}
                    />
                  </button>
                ))}
              </div>
              <GalleryArrow messages={messages} onClick={() => onSelect((index + 1) % count)} />
            </>
          )}
        </div>
      )}
    </section>
  );

  const controls =
    !staged && entries.length > 1 ? (
      <div
        className={cn(
          'flex min-w-0 flex-wrap items-end gap-2',
          numbered && 'justify-between',
          rail && 'md:col-start-2 md:row-start-1 md:content-start',
        )}
      >
        {numbered ? (
          <div role="group" aria-label={messages.choose} className="flex min-w-0 flex-wrap gap-1">
            {entries.map((item, number) => (
              <MediaButton
                ref={item === entry ? activeRef : null}
                key={item.id}
                type="button"
                className="tabular-nums aria-pressed:font-bold aria-pressed:underline aria-pressed:underline-offset-4"
                aria-label={item.title}
                aria-pressed={item.id === entry.id}
                lang={item.lang}
                onClick={() => setSelected(item.id)}
              >
                {number + 1}
              </MediaButton>
            ))}
          </div>
        ) : (
          <div className="min-w-0 grow basis-40 space-y-1">
            <label htmlFor={selectId} className="flex flex-wrap justify-between gap-1 text-sm font-medium">
              {messages.choose}
              {browse && (
                <span aria-hidden dir="ltr" className="text-muted-foreground tabular-nums">
                  {index + 1} / {count}
                </span>
              )}
            </label>
            <ChoiceField
              ref={browse ? undefined : activeRef}
              id={selectId}
              value={entry.id}
              items={entries.map((item) => ({ value: item.id, label: item.title, lang: item.lang }))}
              onValueChange={setSelected}
            />
          </div>
        )}
        {!browse && (
          <div className="flex gap-1">
            <MediaButton
              type="button"
              aria-label={messages.previous}
              aria-disabled={index === 0}
              onClick={() => index > 0 && onSelect(index - 1)}
            >
              <ChevronLeft aria-hidden="true" className="rtl:rotate-180" />
            </MediaButton>
            <MediaButton
              type="button"
              aria-label={messages.next}
              aria-disabled={index === entries.length - 1}
              onClick={() => index < entries.length - 1 && onSelect(index + 1)}
            >
              <ChevronRight aria-hidden="true" className="rtl:rotate-180" />
            </MediaButton>
          </div>
        )}
      </div>
    ) : null;

  return (
    <Dialog
      open={open}
      onOpenChange={(next, details) => {
        if (next) opener.current = details.trigger instanceof HTMLElement ? details.trigger : null;
        setExpanded(next);
      }}
    >
      {staged ? (
        stage
      ) : (
        <section
          aria-label={messages.label}
          data-slot="gallery"
          className={cn(
            'grid min-w-0 gap-4',
            numbered && 'mx-auto max-w-3xl',
            rail && 'md:grid-cols-[minmax(0,1fr)_minmax(12rem,16rem)]',
            rail && options.entryAction && 'md:grid-rows-[auto_1fr]',
          )}
        >
          {!numbered && !browse && controls}
          <div
            aria-labelledby={headingId}
            role="group"
            className={cn(
              'min-w-0 space-y-2',
              rail && 'md:col-start-1 md:row-start-1',
              rail && options.entryAction && 'md:row-end-3',
            )}
          >
            <h2
              id={headingId}
              lang={entry.lang}
              aria-live="polite"
              className={video || (browse && count > 1) ? 'sr-only' : 'font-medium [overflow-wrap:anywhere]'}
            >
              {entry.title}
            </h2>
            {media}
            {browse && strip}
          </div>
          {(numbered || browse) && controls}
          {options.entryAction}
        </section>
      )}
      {open && options.closeInspector && (
        <MediaViewerDialog
          {...position}
          title={entry.title}
          video={!!work}
          showFullscreen={!video}
          lang={entry.lang}
          labels={{ ...messages, close: options.closeInspector }}
          returnFocus={() => (opener.current?.isConnected ? opener.current : (control.current ?? false))}
        >
          <div
            ref={setPanel}
            data-slot={work ? 'media-stage' : undefined}
            className={cn(
              'min-h-0 min-w-0 overflow-auto',
              work ? 'mx-auto w-full max-w-[100rem]' : 'grid grid-rows-[minmax(0,1fr)]',
            )}
          />
        </MediaViewerDialog>
      )}
    </Dialog>
  );
}

'use client';

import { ChevronLeft, ChevronRight, Maximize } from 'lucide-react';
import { useId, useMemo, useRef, useState, type ReactNode } from 'react';
import { cn } from '../utils';
import { NativeSelect, NativeSelectOption } from '../shadcn/native-select';
import { Dialog, DialogTrigger } from '../shadcn/dialog';
import { MediaButton, MediaStage, MediaViewerDialog, type MediaPosition } from './media-viewer';
import { GalleryArrow, GalleryFilmstrip } from './gallery-filmstrip';
import { GalleryVideoPlayer, type GalleryVideoMessages } from './gallery-video-player';
import { galleryVideoKey, type GalleryVideoSource } from './gallery-video';

/** An admitted image can use the gallery's DialogTrigger and portal its own inspection UI here. */
export type GalleryInspection = MediaPosition & { panel: HTMLDivElement | null };

export type GalleryOptions = {
  /** An independently catalogued work can be opened even when no image or playback is available. */
  renderWork?: (entry: Extract<GalleryEntry, { kind: 'work' }>, stage: boolean, cue: { seconds: number }) => ReactNode;
  /** Render only admitted thumbnails. A numbered tile remains if its image is unavailable. */
  renderThumbnail?: (entry: Extract<GalleryEntry, { kind: 'image' }>) => ReactNode;
  captionAction?: ReactNode;
  entryAction?: ReactNode;
  selection?: { id: string | undefined; onChange: (id: string) => void };
  /** Let the host place its admitted image in the shared media dialog. */
  closeInspector?: string;
  expandVideo?: string;
};
export { GalleryVideoPlayer };
export { galleryVideoAddresses, galleryVideoKey, parseGalleryVideo } from './gallery-video';

type MediaEntry = {
  id: string;
  title: string;
  lang?: string;
};

export type GalleryEntry =
  | (MediaEntry & { kind: 'image'; purpose?: 'screenshot' })
  | (MediaEntry & { kind: 'work'; medium: 'video' | 'artwork' })
  | (MediaEntry & { kind: 'video'; purpose?: 'trailer'; source: GalleryVideoSource; credit?: string });

export type GalleryMessages = GalleryVideoMessages & {
  label: string;
  choose: string;
  previous: string;
  next: string;
  empty: string;
  fullscreen: string;
  exitFullscreen: string;
};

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
  // Share a playback cue only while the same trailer moves between the page and the dialog.
  const cue = useMemo(() => ({ seconds: 0 }), [entry?.id]);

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
  // Keep the admitted image reader alive while its inspection surface moves into the dialog.
  // A selected trailer has exactly one mounted player.
  const video =
    entry.kind === 'work' ? (
      options.renderWork?.(entry, staged || open, cue)
    ) : entry.kind === 'video' ? (
      <GalleryVideoPlayer
        key={galleryVideoKey(entry.source)}
        stage={staged || open}
        cue={cue}
        source={entry.source}
        title={entry.title}
        messages={messages}
        credit={entry.credit}
      />
    ) : null;
  const media = (
    <div
      key={entry.id}
      className={cn(staged && 'size-full', navigation === 'carousel' && 'mx-auto max-w-[1400px] p-4')}
    >
      {entry.kind === 'image' ? renderImage(entry, inspection) : open ? null : video}
    </div>
  );
  const expandVideo =
    ((entry.kind === 'video' && entry.source.provider === 'youtube') ||
      (entry.kind === 'work' && entry.medium === 'video')) &&
    options.closeInspector &&
    options.expandVideo ? (
      <DialogTrigger aria-label={options.expandVideo} render={<MediaButton type="button" className="shrink-0" />}>
        <Maximize aria-hidden />
      </DialogTrigger>
    ) : null;
  const browse = navigation === 'browse';
  const strip = count > 1 && (
    <GalleryFilmstrip
      entries={entries}
      messages={messages}
      index={index}
      onSelect={onSelect}
      activeRef={activeRef}
      renderThumbnail={options.renderThumbnail}
    />
  );
  const stage = staged && (
    <section data-slot="gallery" aria-label={messages.label} className="min-w-0">
      <div
        data-slot="gallery-stage"
        className={cn(
          'relative aspect-video w-full min-w-0 rounded-xl',
          navigation === 'filmstrip' ? 'bg-muted' : 'max-h-[500px]',
          video && (navigation === 'filmstrip' ? 'min-h-72' : 'min-h-80'),
        )}
      >
        <MediaStage {...position} labels={labels}>
          {media}
        </MediaStage>
      </div>
      {navigation === 'filmstrip' ? (
        <>
          {strip}
          <div className="flex min-w-0 items-center gap-3 pt-1 text-sm">
            <h2
              lang={entry.lang}
              aria-live="polite"
              className="min-w-0 flex-1 truncate text-muted-foreground"
              title={entry.title}
            >
              {entry.title}
            </h2>
            {expandVideo}
            {options.captionAction}
          </div>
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
          {expandVideo}
        </div>
      )}
    </section>
  );

  const controls =
    !staged && entries.length > 1 ? (
      <div
        className={cn(
          'flex min-w-0 flex-wrap items-end gap-2',
          numbered ? 'justify-between' : 'md:col-start-2 md:row-start-1 md:content-start',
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
            <NativeSelect
              ref={browse ? undefined : activeRef}
              id={selectId}
              className="w-full"
              value={entry.id}
              onChange={(event) => setSelected(event.currentTarget.value)}
            >
              {entries.map((item) => (
                <NativeSelectOption key={item.id} value={item.id} lang={item.lang}>
                  {item.title}
                </NativeSelectOption>
              ))}
            </NativeSelect>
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
            numbered ? 'mx-auto max-w-3xl' : 'md:grid-cols-[minmax(0,1fr)_minmax(12rem,16rem)]',
            options.entryAction && 'md:grid-rows-[auto_1fr]',
          )}
        >
          {!numbered && !browse && controls}
          <div
            aria-labelledby={headingId}
            role="group"
            className={cn(
              'min-w-0 space-y-2',
              !numbered && 'md:col-start-1 md:row-start-1',
              options.entryAction && 'md:row-end-3',
            )}
          >
            <h2
              id={headingId}
              lang={entry.lang}
              aria-live="polite"
              className={browse && count > 1 ? 'sr-only' : 'font-medium [overflow-wrap:anywhere]'}
            >
              {entry.title}
            </h2>
            {media}
            {expandVideo}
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
          video={!!video}
          lang={entry.lang}
          labels={{ ...messages, close: options.closeInspector }}
          returnFocus={() => (opener.current?.isConnected ? opener.current : (control.current ?? false))}
        >
          {video ? (
            <MediaStage {...position} labels={labels}>
              <div className="mx-auto grid size-full max-w-[100rem] grid-rows-[minmax(0,1fr)] place-items-center">
                <div className="aspect-video max-h-full min-h-[288px] w-full min-w-0 overflow-auto bg-black text-white">
                  {video}
                </div>
              </div>
            </MediaStage>
          ) : (
            <div ref={setPanel} className="grid min-h-0 min-w-0 grid-rows-[minmax(0,1fr)] overflow-auto" />
          )}
        </MediaViewerDialog>
      )}
    </Dialog>
  );
}

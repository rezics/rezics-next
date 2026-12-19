'use client';

import { ChevronLeft, ChevronRight, Play } from 'lucide-react';
import { useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import { Button } from '../shadcn/button';
import { Dialog, DialogClose, DialogContent, DialogTitle } from '../shadcn/dialog';
import { ScrollArea, ScrollBar } from '../shadcn/scroll-area';
import { cn } from '../utils';
import type { GalleryEntry, GalleryMessages } from './gallery';

/** An admitted image can use the gallery's DialogTrigger and portal its own inspection UI here. */
export type GalleryInspection = { panel: HTMLDivElement | null };

export type GalleryFilmstripOptions = {
  /** Render only admitted thumbnails. A numbered tile remains if its image is unavailable. */
  renderThumbnail?: (entry: Extract<GalleryEntry, { kind: 'image' }>) => ReactNode;
  captionAction?: ReactNode;
  /** Opt in to the persistent image dialog for renderers that supply their own inspection controls. */
  closeInspector?: string;
};

function Arrow({
  previous,
  messages,
  onClick,
}: {
  previous?: boolean;
  messages: GalleryMessages;
  onClick: () => void;
}) {
  const Icon = previous ? ChevronLeft : ChevronRight;
  return (
    <Button
      type="button"
      size="icon-sm"
      variant="ghost"
      className="ui-touch-target"
      aria-label={previous ? messages.previous : messages.next}
      onClick={onClick}
    >
      <Icon aria-hidden="true" className="rtl:rotate-180" />
    </Button>
  );
}

export function GalleryFilmstrip({
  entries,
  index,
  messages,
  select,
  renderMedia,
  options,
}: {
  entries: readonly GalleryEntry[];
  index: number;
  messages: GalleryMessages;
  select: (id: string) => void;
  renderMedia: (inspection?: GalleryInspection) => ReactNode;
  options: GalleryFilmstripOptions;
}) {
  const entry = entries[index]!;
  const track = useRef<HTMLDivElement>(null);
  const opener = useRef<HTMLElement | null>(null);
  const [expanded, setExpanded] = useState(false);
  const [panel, setPanel] = useState<HTMLDivElement | null>(null);
  const images = entries.filter((item) => item.kind === 'image');
  const inspect = entry.kind === 'image' && images.length > 1 && !!options.closeInspector;
  const open = inspect && expanded;
  const choices = open ? images : entries;
  const active = open ? images.indexOf(entry) : index;
  const thumbnail = (item: GalleryEntry) =>
    track.current?.children[entries.indexOf(item)] as HTMLButtonElement | undefined;

  function choose(item: GalleryEntry, focus = false) {
    select(item.id);
    const button = thumbnail(item);
    if (focus) button?.focus({ preventScroll: true });
    if (!button || !track.current) return;
    const rail = track.current.parentElement;
    if (!rail) return;
    const viewport = rail.getBoundingClientRect();
    const tile = button.getBoundingClientRect();
    rail.scrollLeft += Math.min(0, tile.left - viewport.left) + Math.max(0, tile.right - viewport.right);
  }

  function move(offset: number) {
    choose(choices[(active + offset + choices.length) % choices.length]!);
  }

  function navigate(event: KeyboardEvent<HTMLElement>) {
    if (
      choices.length < 2 ||
      event.defaultPrevented ||
      event.altKey ||
      event.ctrlKey ||
      event.metaKey ||
      (!event.currentTarget.contains(event.target as Node) && !panel?.contains(event.target as Node))
    )
      return;
    const rtl = getComputedStyle(event.currentTarget).direction === 'rtl';
    let next: number;
    if (event.key === 'Home') next = 0;
    else if (event.key === 'End') next = choices.length - 1;
    else if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
      const offset = (event.key === 'ArrowRight') !== rtl ? 1 : -1;
      next = (active + offset + choices.length) % choices.length;
    } else return;
    event.preventDefault();
    // The stage is replaced on selection. Keep keyboard focus on a surviving control.
    if (open && panel?.contains(event.target as Node)) {
      panel.closest<HTMLElement>('[role="dialog"]')?.focus({ preventScroll: true });
    }
    choose(choices[next]!, !open);
  }

  const stage = (
    <div
      key={entry.id}
      data-slot="gallery-stage"
      className={cn('min-w-0', entry.kind === 'image' && 'aspect-video rounded-xl bg-muted')}
    >
      {renderMedia(inspect ? { panel: open ? panel : null } : undefined)}
    </div>
  );
  return (
    <section data-slot="gallery" aria-label={messages.label} className="min-w-0" onKeyDown={navigate}>
      {inspect ? (
        <Dialog
          open={open}
          onOpenChange={(next, details) => {
            if (next) opener.current = details.trigger instanceof HTMLElement ? details.trigger : null;
            setExpanded(next);
          }}
        >
          {stage}
          {open && (
            <DialogContent
              showCloseButton={false}
              onKeyDown={navigate}
              finalFocus={() => (opener.current?.isConnected ? opener.current : (thumbnail(entry) ?? false))}
              className="h-[calc(100dvh-1rem-env(safe-area-inset-top)-env(safe-area-inset-bottom))] w-[calc(100dvw-1rem-env(safe-area-inset-left)-env(safe-area-inset-right))] max-w-none grid-rows-[auto_minmax(0,1fr)] gap-2 overflow-hidden rounded-xl p-3 sm:max-w-none sm:p-5"
            >
              <div className="flex min-w-0 items-center gap-2">
                <DialogTitle className="min-w-0 flex-1 truncate" lang={entry.lang} aria-live="polite">
                  {entry.title}
                </DialogTitle>
                <Arrow previous messages={messages} onClick={() => move(-1)} />
                <Arrow messages={messages} onClick={() => move(1)} />
                <DialogClose
                  render={
                    <Button
                      type="button"
                      variant="outline"
                      size="icon-sm"
                      className="ui-touch-target"
                      aria-label={options.closeInspector}
                    />
                  }
                >
                  <span aria-hidden="true">×</span>
                </DialogClose>
              </div>
              <div ref={setPanel} className="grid min-h-0 min-w-0 grid-rows-[minmax(0,1fr)] overflow-auto" />
            </DialogContent>
          )}
        </Dialog>
      ) : (
        stage
      )}
      {entries.length > 1 && (
        <div className="mt-2.5 flex min-w-0 items-center gap-2">
          <Arrow previous messages={messages} onClick={() => move(-1)} />
          <ScrollArea className="min-w-0 flex-1 [&_[data-slot=scroll-area-viewport]]:overscroll-x-contain">
            <div
              data-slot="gallery-filmstrip"
              ref={track}
              role="group"
              aria-label={messages.choose}
              className="flex gap-2 pb-4"
            >
              {entries.map((item, number) => (
                <Button
                  key={item.id}
                  type="button"
                  variant="ghost"
                  aria-pressed={item === entry}
                  aria-label={item.title}
                  lang={item.lang}
                  title={item.title}
                  tabIndex={item === entry ? 0 : -1}
                  onClick={() => choose(item)}
                  className="group/thumbnail relative aspect-video h-auto w-[max(5rem,15%)] overflow-hidden rounded-md border-0 bg-muted p-0 aria-pressed:outline-2 aria-pressed:outline-solid aria-pressed:-outline-offset-2 aria-pressed:outline-primary focus-visible:ring-inset sm:w-[max(6rem,15%)] [&_img]:size-full [&_img]:object-cover"
                >
                  {item.kind === 'video' ? (
                    <span className="grid size-full place-items-center bg-foreground text-background">
                      <Play aria-hidden="true" className="size-5 fill-current" />
                    </span>
                  ) : (
                    <>
                      {options.renderThumbnail?.(item)}
                      <span aria-hidden="true" className="absolute text-xs group-has-[img]/thumbnail:hidden">
                        {number + 1}
                      </span>
                    </>
                  )}
                </Button>
              ))}
            </div>
            <ScrollBar
              orientation="horizontal"
              className="h-2.5 flex-col rounded-full bg-muted [&_[data-slot=scroll-area-thumb]]:bg-muted-foreground"
            />
          </ScrollArea>
          <Arrow messages={messages} onClick={() => move(1)} />
        </div>
      )}
      <div className="flex min-w-0 items-center justify-between gap-3 pt-1 text-sm">
        <h2 lang={entry.lang} aria-live="polite" className="min-w-0 truncate text-muted-foreground" title={entry.title}>
          {entry.title}
        </h2>
        {options.captionAction}
      </div>
    </section>
  );
}

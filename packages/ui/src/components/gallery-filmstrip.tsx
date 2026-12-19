'use client';

import { ChevronLeft, ChevronRight, Play } from 'lucide-react';
import { useLayoutEffect, useRef, type KeyboardEvent, type ReactNode, type Ref } from 'react';
import { Button } from '../shadcn/button';
import { ScrollArea, ScrollBar } from '../shadcn/scroll-area';
import type { GalleryEntry, GalleryMessages } from './gallery';

export function GalleryArrow({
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
  onSelect,
  activeRef,
  renderThumbnail,
}: {
  entries: readonly GalleryEntry[];
  index: number;
  messages: GalleryMessages;
  onSelect: (index: number) => void;
  activeRef: Ref<HTMLButtonElement>;
  renderThumbnail: ((entry: Extract<GalleryEntry, { kind: 'image' }>) => ReactNode) | undefined;
}) {
  const entry = entries[index]!;
  const track = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const button = track.current?.children[index];
    const rail = track.current?.parentElement;
    if (!button || !rail) return;
    const viewport = rail.getBoundingClientRect();
    const tile = button.getBoundingClientRect();
    rail.scrollLeft += Math.min(0, tile.left - viewport.left) + Math.max(0, tile.right - viewport.right);
  }, [index]);

  function navigate(event: KeyboardEvent<HTMLElement>) {
    if (entries.length < 2 || event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey) return;
    const rtl = getComputedStyle(event.currentTarget).direction === 'rtl';
    let next: number;
    if (event.key === 'Home') next = 0;
    else if (event.key === 'End') next = entries.length - 1;
    else if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
      const offset = (event.key === 'ArrowRight') !== rtl ? 1 : -1;
      next = (index + offset + entries.length) % entries.length;
    } else return;
    event.preventDefault();
    onSelect(next);
    (track.current?.children[next] as HTMLButtonElement | undefined)?.focus({ preventScroll: true });
  }

  return (
    <div className="mt-2.5 flex min-w-0 items-center gap-2">
      <GalleryArrow
        previous
        messages={messages}
        onClick={() => onSelect((index + entries.length - 1) % entries.length)}
      />
      <ScrollArea className="min-w-0 flex-1 [&_[data-slot=scroll-area-viewport]]:overscroll-x-contain">
        <div
          data-slot="gallery-filmstrip"
          ref={track}
          onKeyDown={navigate}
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
              onClick={() => onSelect(number)}
              ref={item === entry ? activeRef : null}
              className="group/thumbnail relative aspect-video h-auto w-[clamp(5.5rem,17vw,9rem)] shrink-0 overflow-hidden rounded-md border-0 bg-muted p-0 aria-pressed:outline-2 aria-pressed:outline-solid aria-pressed:-outline-offset-2 aria-pressed:outline-primary focus-visible:ring-inset [&_img]:size-full [&_img]:object-cover"
            >
              {item.kind === 'video' ? (
                <span className="grid size-full place-items-center bg-foreground text-background">
                  <Play aria-hidden="true" className="size-5 fill-current" />
                </span>
              ) : (
                <>
                  {renderThumbnail?.(item)}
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
      <GalleryArrow messages={messages} onClick={() => onSelect((index + 1) % entries.length)} />
    </div>
  );
}

'use client';

import { ChevronLeft, ChevronRight } from 'lucide-react';
import { useId, useRef, useState, type ReactNode } from 'react';
import { cn } from '../utils';
import { Button } from '../shadcn/button';
import { NativeSelect, NativeSelectOption } from '../shadcn/native-select';
import { GalleryFilmstrip, type GalleryFilmstripOptions, type GalleryInspection } from './gallery-filmstrip';
import { GalleryVideoPlayer, type GalleryVideoMessages } from './gallery-video-player';
import { galleryVideoKey, type GalleryVideoSource } from './gallery-video';

export type { GalleryInspection } from './gallery-filmstrip';
export { galleryVideoAddresses, galleryVideoKey, parseGalleryVideo } from './gallery-video';

type MediaEntry = {
  id: string;
  title: string;
  lang?: string;
};

export type GalleryEntry =
  | (MediaEntry & { kind: 'image'; purpose?: 'screenshot' })
  | (MediaEntry & { kind: 'video'; purpose?: 'trailer'; source: GalleryVideoSource; credit?: string });

export type GalleryMessages = GalleryVideoMessages & {
  label: string;
  choose: string;
  previous: string;
  next: string;
  empty: string;
};

export function Gallery({
  entries,
  messages,
  renderImage,
  navigation = 'select',
  ...filmstrip
}: GalleryFilmstripOptions & {
  entries: readonly GalleryEntry[];
  messages: GalleryMessages;
  navigation?: 'select' | 'numbered' | 'carousel' | 'filmstrip';
  /** Mount only the selected image, through the caller's admitted media reader. */
  renderImage: (entry: Extract<GalleryEntry, { kind: 'image' }>, inspection?: GalleryInspection) => ReactNode;
}) {
  const [selected, setSelected] = useState<string>();
  const touchStart = useRef<{ x: number; y: number } | null>(null);
  const selectId = useId();
  const headingId = useId();
  const index = Math.max(
    0,
    entries.findIndex((entry) => entry.id === selected),
  );
  const entry = entries[index];

  if (!entry) return <p className="text-sm text-muted-foreground">{messages.empty}</p>;
  const renderMedia = (inspection?: GalleryInspection) =>
    entry.kind === 'image' ? (
      renderImage(entry, inspection)
    ) : (
      <GalleryVideoPlayer
        key={galleryVideoKey(entry.source)}
        source={entry.source}
        title={entry.title}
        messages={messages}
        credit={entry.credit}
      />
    );
  if (navigation === 'filmstrip') {
    return (
      <GalleryFilmstrip
        entries={entries}
        index={index}
        messages={messages}
        select={setSelected}
        renderMedia={renderMedia}
        options={filmstrip}
      />
    );
  }
  const media = renderMedia();
  const numbered = navigation === 'numbered';
  if (navigation === 'carousel') {
    const selectOffset = (offset: number) =>
      setSelected(entries[(index + offset + entries.length) % entries.length]?.id);
    return (
      <section data-slot="gallery" aria-label={messages.label} className="min-w-0">
        <div
          data-slot="gallery-stage"
          role="group"
          aria-labelledby={headingId}
          className="relative aspect-video max-h-[500px] w-full touch-pan-y"
          onTouchStart={(event) => {
            if (event.touches.length !== 1) {
              touchStart.current = null;
              return;
            }
            const touch = event.touches[0]!;
            touchStart.current = { x: touch.clientX, y: touch.clientY };
          }}
          onTouchEnd={(event) => {
            const start = touchStart.current;
            touchStart.current = null;
            const touch = event.changedTouches[0];
            if (entries.length < 2 || !start || !touch) return;
            const x = touch.clientX - start.x;
            const y = touch.clientY - start.y;
            if (Math.abs(x) < 44 || Math.abs(x) <= Math.abs(y)) return;
            const rtl = getComputedStyle(event.currentTarget).direction === 'rtl';
            selectOffset(x < 0 !== rtl ? 1 : -1);
          }}
          onTouchCancel={() => {
            touchStart.current = null;
          }}
          onKeyDown={(event) => {
            if (entries.length < 2 || !event.currentTarget.contains(event.target as Node)) return;
            const rtl = getComputedStyle(event.currentTarget).direction === 'rtl';
            if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
            event.preventDefault();
            selectOffset((event.key === 'ArrowRight') !== rtl ? 1 : -1);
          }}
        >
          <h2 id={headingId} lang={entry.lang} aria-live="polite" className="sr-only">
            {entry.title}
          </h2>
          <div key={entry.id} className="absolute inset-0 mx-auto max-w-[1400px] p-4">
            {media}
          </div>
          {entries.length > 1 && (
            <>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                aria-label={messages.previous}
                className="absolute start-0 top-1/2 h-[78px] w-[62px] -translate-y-1/2"
                onClick={() => selectOffset(-1)}
              >
                <ChevronLeft aria-hidden="true" className="rtl:rotate-180" />
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                aria-label={messages.next}
                className="absolute end-0 top-1/2 h-[78px] w-[62px] -translate-y-1/2"
                onClick={() => selectOffset(1)}
              >
                <ChevronRight aria-hidden="true" className="rtl:rotate-180" />
              </Button>
            </>
          )}
        </div>
        {entries.length > 1 && (
          <div
            role="group"
            aria-label={messages.choose}
            data-slot="gallery-selector"
            className="flex min-h-14 flex-wrap items-center justify-center"
          >
            {entries.map((item) => (
              <button
                type="button"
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
        )}
      </section>
    );
  }

  const controls =
    entries.length > 1 ? (
      <div
        className={cn(
          'flex min-w-0 flex-wrap items-end gap-2',
          numbered ? 'justify-between' : 'md:col-start-2 md:row-start-1 md:content-start',
        )}
      >
        {numbered ? (
          <div role="group" aria-label={messages.choose} className="flex min-w-0 flex-wrap gap-1">
            {entries.map((item, number) => (
              <Button
                key={item.id}
                type="button"
                variant={item.id === entry.id ? 'default' : 'outline'}
                size="icon"
                className="size-11 tabular-nums"
                aria-label={item.title}
                aria-pressed={item.id === entry.id}
                lang={item.lang}
                onClick={() => setSelected(item.id)}
              >
                {number + 1}
              </Button>
            ))}
          </div>
        ) : (
          <div className="min-w-0 grow basis-40 space-y-1">
            <label htmlFor={selectId} className="block text-sm font-medium">
              {messages.choose}
            </label>
            <NativeSelect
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
        <div className="flex gap-1">
          <Button
            type="button"
            variant="outline"
            size="icon"
            className="size-11"
            aria-label={messages.previous}
            aria-disabled={index === 0}
            onClick={() => index > 0 && setSelected(entries[index - 1]?.id)}
          >
            <ChevronLeft aria-hidden="true" className="rtl:rotate-180" />
          </Button>
          <Button
            type="button"
            variant="outline"
            size="icon"
            className="size-11"
            aria-label={messages.next}
            aria-disabled={index === entries.length - 1}
            onClick={() => index < entries.length - 1 && setSelected(entries[index + 1]?.id)}
          >
            <ChevronRight aria-hidden="true" className="rtl:rotate-180" />
          </Button>
        </div>
      </div>
    ) : null;

  return (
    <section
      aria-label={messages.label}
      data-slot="gallery"
      className={cn(
        'grid min-w-0 gap-4',
        numbered ? 'mx-auto max-w-3xl' : 'md:grid-cols-[minmax(0,1fr)_minmax(12rem,16rem)]',
      )}
    >
      {!numbered && controls}
      <div
        aria-labelledby={headingId}
        role="group"
        className={cn('min-w-0 space-y-2', !numbered && 'md:col-start-1 md:row-start-1')}
      >
        <h2 id={headingId} lang={entry.lang} aria-live="polite" className="font-medium [overflow-wrap:anywhere]">
          {entry.title}
        </h2>
        <div key={entry.id}>{media}</div>
      </div>
      {numbered && controls}
    </section>
  );
}

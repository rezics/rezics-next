'use client';

import { ChevronLeft, ChevronRight } from 'lucide-react';
import { useId, useState, type ReactNode } from 'react';
import { cn } from '../utils';
import { Button } from '../shadcn/button';
import { NativeSelect, NativeSelectOption } from '../shadcn/native-select';
import { GalleryVideoPlayer, type GalleryVideoMessages } from './gallery-video-player';
import { galleryVideoKey, type GalleryVideoSource } from './gallery-video';

export { galleryVideoKey, parseGalleryVideo } from './gallery-video';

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
}: {
  entries: readonly GalleryEntry[];
  messages: GalleryMessages;
  navigation?: 'select' | 'numbered';
  /** Mount only the selected image, through the caller's admitted media reader. */
  renderImage: (entry: Extract<GalleryEntry, { kind: 'image' }>) => ReactNode;
}) {
  const [selected, setSelected] = useState<string>();
  const selectId = useId();
  const headingId = useId();
  const index = Math.max(
    0,
    entries.findIndex((entry) => entry.id === selected),
  );
  const entry = entries[index];

  if (!entry) return <p className="text-sm text-muted-foreground">{messages.empty}</p>;
  const numbered = navigation === 'numbered';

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
        <div key={entry.id}>
          {entry.kind === 'image' ? (
            renderImage(entry)
          ) : (
            <GalleryVideoPlayer
              key={galleryVideoKey(entry.source)}
              source={entry.source}
              title={entry.title}
              messages={messages}
              credit={entry.credit}
            />
          )}
        </div>
      </div>
      {numbered && controls}
    </section>
  );
}

'use client';

import { ChevronLeft, ChevronRight } from 'lucide-react';
import { useId, useState, type ReactNode } from 'react';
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
}: {
  entries: readonly GalleryEntry[];
  messages: GalleryMessages;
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

  return (
    <section
      aria-label={messages.label}
      data-slot="gallery"
      className="grid min-w-0 gap-4 md:grid-cols-[minmax(0,1fr)_minmax(12rem,16rem)]"
    >
      {entries.length > 1 ? (
        <div className="flex min-w-0 flex-wrap items-end gap-2 md:col-start-2 md:row-start-1 md:content-start">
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
      ) : null}
      <div aria-labelledby={headingId} role="group" className="min-w-0 space-y-2 md:col-start-1 md:row-start-1">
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
    </section>
  );
}

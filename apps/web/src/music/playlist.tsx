import { Popover, PopoverContent, PopoverTrigger } from '@rezics/ui/shadcn/popover';
import { ListMusic } from 'lucide-react';
import { MediaSequence } from '../media/sequence';
import { m } from '../paraglide/messages.js';

type Track = { title: string; occurrence?: string };

/** Local readings have statement IDs. A fixed dock queue identifies repeats by position. */
export function PlaylistPicker({
  items,
  current,
  select,
  locale,
  dock,
}: {
  items: readonly Track[];
  current: number;
  select: (index: number) => void;
  locale: string;
  dock?: boolean;
}) {
  if (items.length < 2) return null;
  const label = m.music_playback_playlist({}, { locale: locale as never });
  return (
    <Popover>
      <PopoverTrigger
        className="ui-touch-target inline-flex min-h-9 min-w-9 cursor-pointer items-center justify-center gap-1.5 rounded-full text-sm font-medium hover:bg-muted"
        aria-label={label}
      >
        <ListMusic aria-hidden className="size-4" />
        {!dock && label}
      </PopoverTrigger>
      <PopoverContent
        align={dock ? 'end' : 'start'}
        side={dock ? 'top' : 'bottom'}
        className="max-h-[min(var(--available-height),60dvh,30rem)] w-[min(23rem,92vw)] p-0"
        aria-label={label}
      >
        <MediaSequence
          slot="playback-queue"
          label={label}
          locale={locale}
          items={items}
          strategy={(entry, position) => ({
            key: entry.occurrence ?? position,
            current: position === current ? true : undefined,
            title: entry.title,
            marker: position + 1,
            action: { select: () => select(position) },
          })}
        />
      </PopoverContent>
    </Popover>
  );
}

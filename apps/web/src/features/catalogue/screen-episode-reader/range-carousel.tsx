import { useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { Button } from '@rezics/ui/shadcn/button';
import {
  Carousel,
  CarouselContent,
  CarouselItem,
  CarouselNext,
  CarouselPrevious,
  useCarousel,
  type CarouselApi,
} from '@rezics/ui/shadcn/carousel';
import { m } from '../../../paraglide/messages.js';
import { episodeRangeSize } from './ranges';
import type { ScreenEpisodeEntry } from './read';

function RangeArrow({ earlier, edge, label }: { earlier?: boolean; edge: ReactNode; label: string }) {
  const { canScrollNext, canScrollPrev } = useCarousel();
  if (!(earlier ? canScrollPrev : canScrollNext) && edge) return edge;
  // Both controls reserve the same width throughout a swipe.
  if (!canScrollPrev && !canScrollNext) return null;
  const Control = earlier ? CarouselPrevious : CarouselNext;
  return (
    <Control
      variant="ghost"
      className="ui-touch-target static m-0 size-9 shrink-0 translate-y-0 disabled:opacity-25"
      aria-label={label}
    />
  );
}

export function EpisodeRangeCarousel({
  label,
  locale,
  entries,
  first,
  select,
  previous,
  next,
}: {
  label: string;
  locale: string;
  entries: ScreenEpisodeEntry[];
  first: number;
  select: (first: number) => void;
  previous: ReactNode;
  next: ReactNode;
}) {
  const [api, setApi] = useState<CarouselApi>();
  const o = { locale: locale as never };
  const active = first / episodeRangeSize;
  const startIndex = useRef(active);
  const ranges = entries.filter((_, index) => index % episodeRangeSize === 0);
  useLayoutEffect(() => {
    if (!api) return;
    const reveal = () => api.scrollTo(Math.min(active, api.scrollSnapList().length - 1), true);
    reveal();
    api.on('resize', reveal);
    return () => {
      api.off('resize', reveal);
    };
  }, [api, active]);
  return (
    <Carousel
      role="navigation"
      aria-label={label}
      data-slot="episode-ranges"
      className="flex w-fit max-w-full min-w-0 items-center gap-1 [&>[data-slot=carousel-content]]:min-w-0"
      opts={{ align: 'start', startIndex: startIndex.current, skipSnaps: true }}
      setApi={setApi}
    >
      <RangeArrow earlier edge={previous} label={m.library_workspace_previous({}, o)} />
      <CarouselContent className="ml-0 gap-2 py-1 touch-pan-y">
        {ranges.map((entry, index) => {
          const offset = index * episodeRangeSize;
          const end = entries[Math.min(offset + episodeRangeSize, entries.length) - 1]!.position;
          return (
            <CarouselItem className="basis-auto pl-0" key={entry.membershipId}>
              <Button
                type="button"
                variant="ghost"
                aria-pressed={offset === first}
                className="ui-control min-w-16 bg-muted/50 px-4 tabular-nums aria-pressed:bg-foreground/12 focus-visible:-outline-offset-2"
                onClick={() => select(offset)}
                onKeyDown={(event) => {
                  const keys: Record<string, number> = {
                    ArrowLeft: index - 1,
                    ArrowRight: index + 1,
                    Home: 0,
                    End: ranges.length - 1,
                  };
                  const target = keys[event.key];
                  if (target === undefined || !ranges[target]) return;
                  event.preventDefault();
                  select(target * episodeRangeSize);
                  api?.slideNodes()[target]?.querySelector('button')?.focus({ preventScroll: true });
                }}
              >
                <bdi>{entry.position === end ? end : `${entry.position}–${end}`}</bdi>
              </Button>
            </CarouselItem>
          );
        })}
      </CarouselContent>
      <RangeArrow edge={next} label={m.library_workspace_next({}, o)} />
    </Carousel>
  );
}

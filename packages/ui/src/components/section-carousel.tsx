import { useEffect, useEffectEvent, useId, useRef, useState, type ReactNode } from 'react';
import { Button, buttonVariants } from '../shadcn/button.tsx';
import {
  Carousel,
  CarouselContent,
  CarouselItem,
  CarouselNext,
  CarouselPrevious,
  type CarouselApi,
} from '../shadcn/carousel.tsx';
import { cn } from '../utils.ts';
import { ContentSection, ContentSectionHeader, ContentSectionTitleLink } from './content-section.tsx';

const itemLimit = 50;
const carouselOptions = { align: 'start', watchSlides: false } as const;

export type SectionCarouselPage<T> = { items: readonly T[]; nextCursor: string | null };

export type SectionCarouselProps<T> = {
  title: string;
  titleLang?: string | undefined;
  href: string;
  initialPage: SectionCarouselPage<T>;
  loadPage: (cursor: string, options: { signal: AbortSignal; limit: number }) => Promise<SectionCarouselPage<T>>;
  getItemKey: (item: T) => string;
  renderItem: (item: T) => ReactNode;
  itemClassName?: string | undefined;
  labels: { previous: string; next: string; viewAll: string; retry: string; loadMore: string };
};

type SectionState<T> = SectionCarouselPage<T> & { status: 'ready' | 'loading' | 'error' | 'paused' };

function appendItems<T>(items: readonly T[], batch: readonly T[], keyOf: (item: T) => string): T[] {
  const result = [...items];
  const keys = new Set(result.map(keyOf));
  for (const item of batch) {
    if (result.length === itemLimit) break;
    const key = keyOf(item);
    if (keys.has(key)) continue;
    keys.add(key);
    result.push(item);
  }
  return result;
}

/** A paged collection of cards. Key the section by its collection identity when replacing its initial page. */
export function SectionCarousel<T>({
  title,
  titleLang,
  href,
  initialPage,
  getItemKey,
  loadPage,
  renderItem,
  itemClassName = 'basis-1/2 sm:basis-1/3 lg:basis-1/5',
  labels,
}: SectionCarouselProps<T>) {
  const headingId = useId();
  const [api, setApi] = useState<CarouselApi>();
  const [page, setPage] = useState<SectionState<T>>(() => {
    const items = appendItems([], initialPage.items, getItemKey);
    return { items, nextCursor: items.length === itemLimit ? null : initialPage.nextCursor, status: 'ready' };
  });
  const requested = useRef(new Set<string>());
  const active = useRef<AbortController | null>(null);
  const finished = page.nextCursor === null;
  const slideCount = page.items.length + Number(finished);

  useEffect(
    () => () => {
      active.current?.abort();
      active.current = null;
    },
    [],
  );

  async function requestNext(manual = false) {
    const cursor = page.nextCursor;
    if (cursor === null || active.current || (!manual && (page.status !== 'ready' || requested.current.has(cursor))))
      return;

    const request = new AbortController();
    active.current = request;
    try {
      await Promise.resolve();
      if (request.signal.aborted) return;
      requested.current.add(cursor);
      setPage({ ...page, status: 'loading' });
      const batch = await loadPage(cursor, { signal: request.signal, limit: itemLimit - page.items.length });
      if (request.signal.aborted) return;
      const items = appendItems(page.items, batch.items, getItemKey);
      const next = batch.nextCursor;
      const nextCursor = items.length === itemLimit || (next !== null && requested.current.has(next)) ? null : next;
      setPage({
        items,
        nextCursor,
        // A duplicate-only page cannot move the visible end. Let the reader advance explicitly.
        status: nextCursor !== null && items.length === page.items.length ? 'paused' : 'ready',
      });
    } catch {
      if (!request.signal.aborted) setPage({ ...page, status: 'error' });
    } finally {
      if (active.current === request) active.current = null;
    }
  }

  const onEnd = useEffectEvent(() => void requestNext());
  useEffect(() => {
    if (!api) return;
    const checkEnd = () => {
      if (!api.canScrollNext()) onEnd();
    };
    api.on('select', checkEnd).on('reInit', checkEnd);
    api.reInit();
    return () => {
      api.off('select', checkEnd).off('reInit', checkEnd);
    };
  }, [api, slideCount]);

  return (
    <ContentSection aria-labelledby={headingId}>
      <ContentSectionHeader>
        <ContentSectionTitleLink href={href} id={headingId} lang={titleLang}>
          {title}
        </ContentSectionTitleLink>
      </ContentSectionHeader>
      <Carousel
        opts={carouselOptions}
        setApi={setApi}
        role="group"
        aria-labelledby={headingId}
        aria-busy={page.status === 'loading' || undefined}
      >
        <CarouselContent>
          {page.items.map((item) => (
            <CarouselItem key={`item:${getItemKey(item)}`} className={itemClassName}>
              {renderItem(item)}
            </CarouselItem>
          ))}
          {finished && (
            <CarouselItem key="view-all" className={itemClassName}>
              <a
                href={href}
                aria-label={labels.viewAll}
                className={cn(buttonVariants({ variant: 'outline' }), 'min-h-11 h-full w-full text-2xl whitespace-normal wrap-anywhere')}
              >
                <span aria-hidden="true">…</span>
              </a>
            </CarouselItem>
          )}
        </CarouselContent>
        <div className="mt-2 flex flex-wrap items-center justify-end gap-2">
          {(page.status === 'error' || page.status === 'paused') && (
            <Button type="button" variant="outline" size="sm" className="ui-control-sm" onClick={() => void requestNext(true)}>
              {page.status === 'error' ? labels.retry : labels.loadMore}
            </Button>
          )}
          <CarouselPrevious className="ui-touch-target static m-0" aria-label={labels.previous} />
          <CarouselNext className="ui-touch-target static m-0" aria-label={labels.next} />
        </div>
      </Carousel>
    </ContentSection>
  );
}

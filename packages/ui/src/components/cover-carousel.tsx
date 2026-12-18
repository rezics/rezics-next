import { useEffect, useId, useState, type ReactNode } from 'react';
import { cn } from '../utils.ts';
import { ContentSection } from './content-section.tsx';
import { Button } from '../shadcn/button.tsx';
import {
  Carousel,
  CarouselContent,
  CarouselItem,
  CarouselNext,
  CarouselPrevious,
  type CarouselApi,
} from '../shadcn/carousel.tsx';

const options = {
  align: 'start',
  slidesToScroll: 'auto',
  // A retained tab has no layout box while hidden. Reinitializing at zero width loses the selected snap.
  watchResize: (api: NonNullable<CarouselApi>) => api.rootNode().offsetWidth > 0,
} as const;

/** A finite shelf of portrait CoverCards. The track sizes the covers and centers navigation on the artwork. */
export function CoverCarousel<T>({
  id,
  title,
  titleLang,
  headingClassName,
  items,
  getItemKey,
  renderItem,
  labels,
  footer,
  ...props
}: {
  id: string;
  'data-slot'?: string;
  title: string;
  titleLang?: string;
  headingClassName?: string;
  items: readonly T[];
  getItemKey: (item: T) => string;
  renderItem: (item: T, visible: boolean) => ReactNode;
  labels: { previous: string; next: string; page: (page: number, total: number) => string };
  footer?: ReactNode;
}) {
  const headingId = useId();
  const [api, setApi] = useState<CarouselApi>();
  const [position, setPosition] = useState({ current: 0, pages: 0, visible: [] as number[] });
  useEffect(() => {
    if (!api) return;
    const update = () =>
      setPosition({
        current: api.selectedScrollSnap(),
        pages: api.scrollSnapList().length,
        visible: api.slidesInView(),
      });
    update();
    api.on('select', update).on('slidesInView', update).on('reInit', update);
    return () => {
      api.off('select', update).off('slidesInView', update).off('reInit', update);
    };
  }, [api]);

  const multiple = position.pages > 1;
  return (
    <ContentSection id={id} aria-labelledby={headingId} {...props}>
      <header className="flex min-w-0 flex-wrap items-center justify-between gap-x-3">
        <h2 id={headingId} lang={titleLang} className={headingClassName ?? 'text-xl font-semibold'}>
          {title}
        </h2>
        {multiple && (
          <div className="hidden flex-wrap items-center justify-end sm:flex">
            {Array.from({ length: position.pages }, (_, index) => (
              <Button
                key={index}
                className="ui-touch-target"
                type="button"
                variant="ghost"
                size="icon-xs"
                aria-label={labels.page(index + 1, position.pages)}
                aria-current={index === position.current ? 'true' : undefined}
                onClick={() => api?.scrollTo(index)}
              >
                <span
                  className={
                    index === position.current
                      ? 'h-1 w-3 rounded-full bg-foreground'
                      : 'h-1 w-3 rounded-full bg-muted-foreground/50'
                  }
                />
              </Button>
            ))}
          </div>
        )}
      </header>
      <Carousel
        opts={options}
        setApi={setApi}
        role="group"
        aria-labelledby={headingId}
        className={cn(
          '@container [--cover-gap:0.75rem] lg:[--cover-gap:clamp(1rem,calc(14cqw_-_5rem),3.5rem)]',
          'max-[360px]:[--cover-gap:calc((100cqw_-_15rem)_/_2)]',
          '[--cover-limit:7.25rem] lg:[--cover-limit:13.5rem]',
          '[--cover-width:clamp(5rem,calc((100cqw_-_3_*_var(--cover-gap))_/_4),var(--cover-limit))]',
          '[&_[data-slot=cover-card-text]]:px-0 [&_[data-content-item-slot=title]>a]:text-start',
          'lg:[&_[data-content-item-slot=title]>a]:text-base lg:[&_[data-content-item-slot=title]>a>span]:min-h-0',
        )}
      >
        <CarouselContent className="ml-0 gap-(--cover-gap)">
          {items.map((item, index) => (
            <CarouselItem key={getItemKey(item)} className="basis-(--cover-width) pl-0">
              {renderItem(item, api ? position.visible.includes(index) : index < 4)}
            </CarouselItem>
          ))}
        </CarouselContent>
        {multiple && position.current > 0 && (
          <CarouselPrevious
            className="ui-touch-target -left-2 top-[calc(var(--cover-width)*0.7)] bottom-auto z-20 m-0 size-10 -translate-y-1/2 bg-background shadow-md sm:-left-3"
            aria-label={labels.previous}
          />
        )}
        {multiple && position.current + 1 < position.pages && (
          <CarouselNext
            className="ui-touch-target -right-2 top-[calc(var(--cover-width)*0.7)] bottom-auto z-20 m-0 size-10 -translate-y-1/2 bg-background shadow-md sm:-right-3"
            aria-label={labels.next}
          />
        )}
      </Carousel>
      {footer}
    </ContentSection>
  );
}

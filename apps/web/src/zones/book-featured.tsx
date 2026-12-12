import {
  Carousel,
  CarouselContent,
  CarouselItem,
  CarouselNext,
  CarouselPrevious,
  useCarousel,
} from '@rezics/ui/shadcn/carousel';
import { useLayoutEffect, useState, type ReactElement } from 'react';
import { SectionHeading } from '../library/section-heading';
import { m } from '../paraglide/messages.js';
import type { Locale } from '../paraglide/runtime.js';

type Features = { label: string; locale: Locale; cards: ReactElement[] };
const arrow = 'static inset-auto m-0 size-11';

function Slides({ cards, label, locale }: Features) {
  const { api } = useCarousel();
  const [active, setActive] = useState(0);
  useLayoutEffect(() => {
    if (!api) return;
    // A Work or Collection return can focus its link before the carousel hydrates.
    const root = api.rootNode();
    const focused = api.slideNodes().findIndex((slide) => slide.contains(root.ownerDocument.activeElement));
    root.scrollLeft = 0;
    if (focused >= 0) api.scrollTo(focused, true);
    const select = () => setActive(api.selectedScrollSnap());
    select();
    api.on('select', select);
    api.on('reInit', select);
    return () => {
      api.off('select', select);
      api.off('reInit', select);
    };
  }, [api]);
  const position = (index: number) =>
    m.bd_feature_position({ position: String(index + 1), total: String(cards.length) }, { locale });
  return (
    <>
      <div className="flex min-h-11 flex-wrap items-center justify-between gap-2">
        <SectionHeading>{label}</SectionHeading>
        {api && (
          <div className="flex flex-wrap items-center gap-2">
            <CarouselPrevious type="button" className={arrow} aria-label={m.bd_feature_previous({}, { locale })} />
            <span role="status" aria-atomic="true" className="text-sm text-muted-foreground tabular-nums">
              {position(active)}
            </span>
            <CarouselNext type="button" className={arrow} aria-label={m.bd_feature_next({}, { locale })} />
          </div>
        )}
      </div>
      <div className={api ? undefined : '[&_[data-slot=carousel-content]]:overflow-x-auto'}>
        <CarouselContent>
          {cards.map((card, index) => (
            <CarouselItem
              key={card.key}
              aria-label={position(index)}
              aria-roledescription={undefined}
              onKeyDown={(event) => {
                // The shared carousel handles arrow keys during capture. Keep Enter on the visible Work.
                if (!api || (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight')) return;
                const selected = api.selectedScrollSnap();
                if (selected !== index) {
                  api
                    .slideNodes()
                    [selected]?.querySelector<HTMLAnchorElement>('a[href]')
                    ?.focus({ preventScroll: true });
                }
              }}
              onFocusCapture={() => {
                if (!api) return;
                api.rootNode().scrollLeft = 0;
                api.scrollTo(index, true);
              }}
            >
              {card}
            </CarouselItem>
          ))}
        </CarouselContent>
      </div>
    </>
  );
}

/** Only current, admitted editorial rows participate in slide positions and keyboard navigation. */
export function BookFeatured({ id, ...features }: Features & { id: string }) {
  const section = {
    'data-book-section': id,
    'data-book-editorial': 'featured',
    'aria-label': features.label,
    tabIndex: -1,
    className: 'min-w-0 scroll-mt-24 space-y-4',
  };
  if (features.cards.length === 1) {
    return (
      <section {...section}>
        <SectionHeading>{features.label}</SectionHeading>
        {features.cards}
      </section>
    );
  }
  return (
    <Carousel
      {...section}
      key={features.cards.map((card) => card.key).join(',')}
      aria-roledescription={undefined}
      opts={{ align: 'start', watchFocus: false, breakpoints: { '(prefers-reduced-motion: reduce)': { duration: 0 } } }}
    >
      <Slides {...features} />
    </Carousel>
  );
}

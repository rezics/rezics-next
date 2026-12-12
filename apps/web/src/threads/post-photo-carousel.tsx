import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import {
  Carousel,
  CarouselContent,
  CarouselItem,
  CarouselNext,
  CarouselPrevious,
  type CarouselApi,
} from '@rezics/ui/shadcn/carousel';
import { m } from '../paraglide/messages.js';
import { NativeDocumentImage } from './document-media-image';
import type { GalleryProps } from './post-image-gallery';

export function PhotoCarousel({ images, href, locale }: GalleryProps) {
  const [api, setApi] = useState<CarouselApi>();
  const [current, setCurrent] = useState(0);
  const previous = useRef<HTMLButtonElement>(null);
  const next = useRef<HTMLButtonElement>(null);
  const retiringFocus = useRef<Element | null>(null);
  const options = { locale: locale as never };
  useEffect(() => {
    if (!api) return;
    const update = () => {
      const selected = api.selectedScrollSnap();
      const active = document.activeElement;
      // Capture focus before the old slide becomes inert or an end control disappears.
      if (
        active &&
        ((active === previous.current && !api.canScrollPrev()) ||
          (active === next.current && !api.canScrollNext()) ||
          api.slideNodes().some((slide, index) => index !== selected && slide.contains(active)))
      ) {
        retiringFocus.current = active;
      }
      setCurrent(selected);
    };
    update();
    api.on('select', update).on('reInit', update);
    return () => {
      api.off('select', update).off('reInit', update);
    };
  }, [api]);
  useLayoutEffect(() => {
    const retiring = retiringFocus.current;
    retiringFocus.current = null;
    if (!retiring || !api) return;
    const active = document.activeElement;
    if (active !== retiring && active !== document.body) return;
    const slide = api.slideNodes()[current];
    // An unavailable photo still has a focusable figure. Never substitute its credit link.
    const figure = slide?.querySelector('figure');
    const target = figure?.querySelector<HTMLElement>(':scope[data-state="ready"] > a, button:enabled') ?? figure;
    target?.focus({ preventScroll: true });
  }, [api, current]);
  const control =
    'z-30 size-11 border-0 bg-black/65 text-white shadow-none hover:bg-black/85 hover:text-white disabled:invisible';
  return (
    <Carousel
      opts={{ duration: 18, breakpoints: { '(prefers-reduced-motion: reduce)': { duration: 0 } } }}
      setApi={setApi}
      aria-label={m.feed_photo_gallery({}, options)}
      className="w-full min-w-0"
    >
      <CarouselContent className="ml-0">
        {images.map(({ image, alt }, index) => (
          <CarouselItem key={image.id} className="pl-0" inert={index !== current} aria-hidden={index !== current}>
            <NativeDocumentImage image={image} alt={alt} locale={locale} feedHref={href} inspectable={false} />
          </CarouselItem>
        ))}
      </CarouselContent>
      <div className="pointer-events-none absolute inset-x-0 top-0 z-30 aspect-[var(--feed-image-ratio)] max-h-[min(68svh,32rem)]">
        <CarouselPrevious
          ref={previous}
          aria-label={m.feed_photo_previous({}, options)}
          className={`pointer-events-auto left-2 sm:left-3 ${control}`}
        />
        <CarouselNext
          ref={next}
          aria-label={m.feed_photo_next({}, options)}
          className={`pointer-events-auto right-2 sm:right-3 ${control}`}
        />
        <output
          aria-live="polite"
          aria-atomic="true"
          className="absolute end-2.5 top-2.5 rounded-full bg-black/65 px-2.5 py-1 text-xs leading-none font-semibold text-white tabular-nums"
        >
          {current + 1} / {images.length}
        </output>
      </div>
    </Carousel>
  );
}

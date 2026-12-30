import {
  Carousel,
  CarouselContent,
  CarouselItem,
  CarouselNext,
  CarouselPrevious,
  type CarouselApi,
} from '@rezics/ui/shadcn/carousel';
import { useLayoutEffect, useRef, useState, type MouseEventHandler, type ReactNode } from 'react';
import { m } from '../paraglide/messages.js';
import css from './sequence.module.css';

export type SequenceItem = {
  key: string | number;
  title: ReactNode;
  marker?: ReactNode;
  thumbnail?: ReactNode;
  current?: 'page' | 'time' | true | undefined;
  action: { href: string; onClick: MouseEventHandler<HTMLAnchorElement> } | { select: () => void };
};

type Props<T> = {
  items: readonly T[];
  strategy: (item: T, index: number) => SequenceItem;
  label: string;
  locale: string;
  strip?: boolean;
  visible?: boolean;
  overlay?: boolean;
  slot?: string;
};

function Entry({ item }: { item: SequenceItem }) {
  const { action, title, marker, thumbnail, current } = item;
  const text = (
    <>
      {marker && <span className={css.marker}>{marker}</span>}
      {title && <bdi className={css.title}>{title}</bdi>}
    </>
  );
  return (
    <div className={css.entry} data-current={current}>
      {thumbnail && <div className={css.thumbnail}>{thumbnail}</div>}
      {'href' in action ? (
        <a {...action} className={css.action} aria-current={current}>
          {text}
        </a>
      ) : (
        <button type="button" onClick={action.select} className={css.action} aria-current={current}>
          {text}
        </button>
      )}
    </div>
  );
}

/** Consumers supply identity, selection and activation. The same entries can be browsed in either direction. */
export function MediaSequence<T>({ items, strategy, strip, overlay, slot, label, locale, visible = true }: Props<T>) {
  const entries = items.map(strategy);
  const active = entries.findIndex((entry) => entry.current);
  const startIndex = useRef(Math.max(0, active));
  const [api, setApi] = useState<CarouselApi>();
  const list = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    if (!visible || active < 0) return;
    if (strip) {
      if (!api || api.rootNode().matches(':focus-within, :hover')) return;
      if (!api.slidesInView().includes(active)) api.scrollTo(active, true);
      return;
    }
    const container = list.current;
    const item = container?.children[active];
    if (!container || !(item instanceof HTMLElement) || container.matches(':focus-within, :hover')) return;
    const top = item.offsetTop;
    if (top < container.scrollTop || top + item.clientHeight > container.scrollTop + container.clientHeight)
      container.scrollTop = top - (container.clientHeight - item.clientHeight) / 2;
  }, [active, api, strip, visible]);
  if (!strip)
    return (
      <div
        ref={list}
        className={css.list}
        data-slot={slot}
        data-overlay={overlay || undefined}
        role="list"
        aria-label={label}
      >
        {entries.map((item) => (
          <div role="listitem" key={item.key}>
            <Entry item={item} />
          </div>
        ))}
      </div>
    );
  const o = { locale: locale as never };
  const arrow = 'ui-touch-target z-10 m-0 size-10 -translate-y-1/2 bg-background shadow-md disabled:hidden';
  return (
    <Carousel
      className={css.strip}
      data-slot={slot}
      aria-label={label}
      setApi={setApi}
      opts={{ align: 'center', startIndex: startIndex.current, dragFree: true, containScroll: 'keepSnaps' }}
    >
      <CarouselContent className="ml-0 gap-3 py-1">
        {entries.map((item) => (
          <CarouselItem key={item.key} className="basis-(--item-width) pl-0">
            <Entry item={item} />
          </CarouselItem>
        ))}
      </CarouselContent>
      <CarouselPrevious
        className={arrow + ' -left-1 top-(--arrow-top) bottom-auto'}
        aria-label={m.library_workspace_previous({}, o)}
      />
      <CarouselNext
        className={arrow + ' -right-1 top-(--arrow-top) bottom-auto'}
        aria-label={m.library_workspace_next({}, o)}
      />
    </Carousel>
  );
}

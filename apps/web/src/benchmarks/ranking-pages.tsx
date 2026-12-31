import { cohortKey } from '@rezics/document/benchmark-tasks';
import { useLayoutEffect, useRef } from 'react';
import { m } from '../paraglide/messages.js';
import { CataloguePageNavigation } from '../search/catalogue-page-navigation';

const size = 12;
export const pageBand = 'bg-background py-1 border-b';
export const pageBody =
  'grid min-w-0 scroll-mt-[calc(var(--shell-header-height,4rem)+0.5rem)] [&_:is(a,button)]:scroll-mt-40';

// Positions change with a new sort, a weight adjustment or a fresh read. Follow the condition.
export function useRankingPages<T extends Parameters<typeof cohortKey>[0]>(
  items: T[],
  anchor: string | undefined,
  locate: (key: string | undefined) => void,
  label: string,
) {
  const count = Math.ceil(items.length / size);
  const index = anchor ? items.findIndex((item) => cohortKey(item) === anchor) : 0;
  const current = Math.floor(Math.max(0, index) / size);
  const offset = current * size;
  const start = useRef<HTMLDivElement>(null);
  const picker = useRef<HTMLDivElement>(null);
  const turning = useRef(false);
  function turn(page: number) {
    if (page === current + 1) return;
    turning.current = true;
    locate(cohortKey(items[(page - 1) * size]!));
  }
  useLayoutEffect(() => {
    if (!turning.current) return;
    turning.current = false;
    picker.current?.querySelector<HTMLElement>('[aria-current="page"]')?.focus({ preventScroll: true });
    start.current?.scrollIntoView({ block: 'start' });
  }, [current]);
  const pageName = (page: number) => m.library_window_number({ page });
  const controls = (navigation: string) =>
    count > 1 && (
      <CataloguePageNavigation
        page={current + 1}
        pages={count}
        onPageChange={turn}
        labels={{ navigation, previous: m.geography_previous(), next: m.geography_next(), page: pageName }}
      />
    );
  return {
    start,
    offset,
    visible: items.slice(offset, offset + size),
    status: count > 1 && (
      <div ref={picker} className="flex min-w-0 flex-wrap items-center gap-x-3 text-sm tabular-nums">
        <span>
          #{offset + 1}–{Math.min(offset + size, items.length)} / {items.length}
        </span>
        <div className="min-w-0">{controls(label)}</div>
      </div>
    ),
    controls: controls([label, m.rwshelfspot_page_links()].join(' · ')),
  };
}

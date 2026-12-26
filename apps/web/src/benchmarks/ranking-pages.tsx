import { cohortKey } from '@rezics/document/benchmark-tasks';
import { NativeSelect, NativeSelectOption } from '@rezics/ui/shadcn/native-select';
import { useLayoutEffect, useRef } from 'react';
import { m } from '../paraglide/messages.js';
import { CataloguePageNavigation } from '../search/catalogue-page-navigation';

const size = 12;
export const pageBand = 'sticky top-[var(--shell-header-height,4rem)] z-10 bg-background py-1 border-b';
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
  const picker = useRef<HTMLSelectElement>(null);
  const turning = useRef(false);
  function turn(page: number) {
    if (page === current + 1) return;
    turning.current = true;
    locate(cohortKey(items[(page - 1) * size]!));
  }
  useLayoutEffect(() => {
    if (!turning.current) return;
    turning.current = false;
    picker.current?.focus({ preventScroll: true });
    start.current?.scrollIntoView({ block: 'start' });
  }, [current]);
  const pageName = (page: number) => m.library_window_number({ page });
  return {
    start,
    offset,
    visible: items.slice(offset, offset + size),
    status: count > 1 && (
      <NativeSelect
        ref={picker}
        className="tabular-nums max-w-full"
        aria-label={label + ' · ' + m.catalogue_page_jump()}
        value={current + 1}
        onChange={(event) => turn(Number(event.currentTarget.value))}
      >
        {Array.from({ length: count }, (_, i) => (
          <NativeSelectOption key={i} value={i + 1}>
            {pageName(i + 1)} · #{i * size + 1}
            {items.length > i * size + 1 && '–' + Math.min((i + 1) * size, items.length)} / {items.length}
          </NativeSelectOption>
        ))}
      </NativeSelect>
    ),
    controls: count > 1 && (
      <CataloguePageNavigation
        page={current + 1}
        pages={count}
        onPageChange={turn}
        labels={{ navigation: label, previous: m.geography_previous(), next: m.geography_next(), page: pageName }}
      />
    ),
  };
}

import { Button } from '@rezics/ui/shadcn/button';
import { useLayoutEffect, useRef, type ReactNode } from 'react';
import { m } from '../paraglide/messages.js';
import { help, row } from './shared';

const size = 12;
export const rankingPage = (index: number) => Math.max(0, Math.floor(index / size));

// Only an explicit page turn moves focus. Filters, fresh reads and weight edits can also reorder the list.
export function useRankingPages<T>(items: T[], page: number, setPage: (page: number) => void) {
  const count = Math.ceil(items.length / size);
  const current = Math.min(page, Math.max(0, count - 1));
  const offset = current * size;
  const start = useRef<HTMLDivElement>(null);
  const turning = useRef(false);
  function turn(next: number) {
    turning.current = true;
    setPage(next);
  }
  useLayoutEffect(() => {
    if (!turning.current) return;
    turning.current = false;
    start.current?.focus({ preventScroll: true });
    start.current?.scrollIntoView({ block: 'start' });
  }, [page]);
  return {
    offset,
    visible: items.slice(offset, offset + size),
    status: (context?: ReactNode) =>
      count > 1 && (
        <div ref={start} tabIndex={-1} className="grid min-w-0 scroll-mt-24 gap-2">
          <p className={help}>
            {m.subject_connections_page_status({ page: current + 1 })} / {count}
          </p>
          {context}
        </div>
      ),
    controls: count > 1 && (
      <div className={row}>
        {current > 0 && (
          <Button variant="outline" onClick={() => turn(current - 1)}>
            {m.geography_previous()}
          </Button>
        )}
        {current + 1 < count && (
          <Button variant="outline" onClick={() => turn(current + 1)}>
            {m.geography_next()}
          </Button>
        )}
      </div>
    ),
  };
}

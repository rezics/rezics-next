import { useRef, useState, type MouseEvent } from 'react';
import { Button } from '@rezics/ui/shadcn/button';
import { m } from '../paraglide/messages.js';
import { CataloguePageNavigation } from '../search/catalogue-page-navigation';
import { useRecordVisit } from './record-visit';

// The route remounts for each reader, locale and filter. Only the server supplies the next cursor.
export function useRecordPages(clearReceipt: () => void) {
  const { pages, setPages, positions, address, readWindow, initialOffset, remember, returnTo } = useRecordVisit();
  const [offset, setOffset] = useState(initialOffset);
  const [missing, setMissing] = useState(false);
  const navigating = useRef(false);
  const cursor = pages[offset - 1];
  async function readPage<T extends { next?: string | null | undefined }>(
    signal: AbortSignal,
    read: (cursor: string | undefined) => Promise<T>,
    empty: (page: T) => boolean,
  ): Promise<T> {
    const prior = Array.from({ length: offset }, (_, index) => address(index, pages[index - 1]));
    return readWindow(signal, { offset, cursor, prior }, read, empty, (page) => page.next);
  }
  function choose(position: number, next?: string) {
    if (position === offset || position < 0 || (position > pages.length && !next)) return;
    clearReceipt();
    setMissing(false);
    returnTo.current = null;
    navigating.current = true;
    if (next) {
      if (next !== pages[position - 1]) positions.current.delete(position);
      const visited = pages.slice();
      visited[position - 1] = next;
      setPages(visited);
    }
    setOffset(position);
  }
  function visit(event: MouseEvent<HTMLAnchorElement>, id: string, index: number) {
    remember(event, { id, index }, offset);
  }
  function restore(region: HTMLElement | null) {
    if (!region) return;
    const row = returnTo.current;
    if (!row && !navigating.current) return;
    navigating.current = false;
    returnTo.current = null;
    const target = row
      ? Array.from(region.querySelectorAll<HTMLElement>('[data-record-key]'))
          .find((item) => item.dataset.recordKey === row.id)
          ?.querySelector<HTMLElement>('[data-saved-source]')
      : region;
    if (!target) setMissing(true);
    if (document.activeElement !== document.body && document.activeElement?.id !== 'main-content') return;
    if (row && target) {
      target.focus({ preventScroll: true });
      target.scrollIntoView({ block: 'center' });
      return;
    }
    (region.querySelector<HTMLElement>('nav [aria-current="page"]') ?? region).focus({ preventScroll: true });
    (region.closest('[data-record-view]') ?? region).scrollIntoView({ block: 'start' });
  }
  function discardLaterPages(through = offset) {
    for (const index of positions.current.keys()) if (index > through) positions.current.delete(index);
    setPages((previous) => previous.slice(0, through));
  }
  function restart(retry: () => void) {
    positions.current.clear();
    if (offset) choose(0);
    else retry();
  }
  return {
    offset,
    pages,
    discardLaterPages,
    cursor,
    readPage,
    restart,
    addressed: !!address(offset, cursor),
    choose,
    visit,
    restore,
    missing,
  };
}

export function RecordNavigation({
  position,
  order,
  next,
  disabled,
  retry,
}: {
  position: ReturnType<typeof useRecordPages>;
  order?: string;
  next?: string | null | undefined;
  disabled: boolean;
  retry?: (() => void) | undefined;
}) {
  const { offset, pages, choose, missing } = position;
  const page = offset + 1;
  // A fresh continuation can have a different token for the same page. Keep the other visits until
  // the reader discards them, and expose only the one extra page actually offered by this read.
  const count = next === null ? page : Math.max(pages.length + 1, next ? page + 1 : page);
  const pageable = offset > 0 || !!next || count > 1;
  if (!order && !pageable && !retry) return null;
  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-x-3">
        {order && <span className="text-sm text-muted-foreground">{order}</span>}
        {pageable && (
          <CataloguePageNavigation
            className={order ? 'me-0 w-auto py-0' : ''}
            page={page}
            pages={count}
            labels={{
              navigation: order ? m.library_shelf_address_cursor() : m.rwshelfspot_page_links(),
              previous: m.favorites_previous(),
              next: m.favorites_next(),
              page: (page) => m.library_window_number({ page }),
            }}
            disabled={disabled}
            onPageChange={(target) => choose(target - 1, target === page + 1 ? (next ?? undefined) : undefined)}
          />
        )}
      </div>
      {order && missing && !retry && <p role="status">{m.library_records_missing()}</p>}
      {retry && (
        <div role="alert" className="flex flex-wrap items-center gap-3">
          {m.library_window_expired({ page })}
          <Button type="button" variant="outline" disabled={disabled} onClick={retry}>
            {m.library_window_retry()}
          </Button>
          {position.addressed && (
            <Button type="button" variant="outline" disabled={disabled} onClick={() => position.restart(retry)}>
              {m.library_entries_first_page()}
            </Button>
          )}
        </div>
      )}
    </>
  );
}

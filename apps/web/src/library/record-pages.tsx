import { useRef, useState, type MouseEvent } from 'react';
import { ChevronLeftIcon, ChevronRightIcon } from 'lucide-react';
import { Button } from '@rezics/ui/shadcn/button';
import { Pagination, PaginationContent, PaginationItem } from '@rezics/ui/shadcn/pagination';
import { m } from '../paraglide/messages.js';
import { PageChoice } from './shelf-pagination';
import { useRecordVisit } from './record-visit';

// The route remounts for each reader, locale and filter. Only the server supplies the next cursor.
export function useRecordPages(clearReceipt: () => void) {
  const { pages, setPages, initialOffset, remember, returnTo } = useRecordVisit();
  const [offset, setOffset] = useState(initialOffset);
  const [missing, setMissing] = useState(false);
  const navigating = useRef(false);
  function choose(position: number, next?: string) {
    if (position === offset || position < 0 || (position > pages.length && !next)) return;
    clearReceipt();
    setMissing(false);
    returnTo.current = null;
    navigating.current = true;
    if (next) {
      const visited = pages.slice();
      visited[position - 1] = next;
      setPages(visited);
    }
    setOffset(position);
  }
  function visit(event: MouseEvent<HTMLAnchorElement>, id: string, index: number, destination = false) {
    remember(event, { id, destination, index }, offset);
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
          ?.querySelector<HTMLElement>(row.destination ? '[data-saved-destination]' : '[data-saved-source]')
      : region;
    if (!target) setMissing(true);
    if (document.activeElement !== document.body && document.activeElement?.id !== 'main-content') return;
    if (row && target) {
      target.focus({ preventScroll: true });
      target.scrollIntoView({ block: 'center' });
      return;
    }
    (region.querySelector('select') ?? region).focus({ preventScroll: true });
    (region.closest('[data-record-view]') ?? region).scrollIntoView({ block: 'start' });
  }
  function discardLaterPages() {
    setPages((previous) => previous.slice(0, offset));
  }
  return { offset, pages, discardLaterPages, cursor: pages[offset - 1], choose, visit, restore, missing };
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
  const count = next === null ? page : pages.length + 1;
  const pageable = offset > 0 || !!next || count > 1;
  if (!order && !pageable) return null;
  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-x-3">
        {order && <span className="text-sm text-muted-foreground">{order}</span>}
        {pageable && (
          <Pagination
            className="me-0 w-auto"
            aria-label={order ? m.library_shelf_address_cursor() : m.rwshelfspot_page_links()}
          >
            <PaginationContent>
              <PaginationItem>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  className="ui-touch-target"
                  aria-label={m.favorites_previous()}
                  disabled={disabled || !offset}
                  onClick={() => choose(offset - 1)}
                >
                  <ChevronLeftIcon aria-hidden />
                </Button>
              </PaginationItem>
              {count > 1 ? (
                <PageChoice
                  current={page}
                  pages={Array.from({ length: count }, (_, i) => i + 1)}
                  label={(page) => m.library_window_number({ page })}
                  disabled={disabled}
                  choose={(page) => choose(page - 1)}
                />
              ) : (
                <PaginationItem aria-current="page" className="px-2 text-sm font-medium">
                  {m.library_window_number({ page })}
                </PaginationItem>
              )}
              <PaginationItem>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  className="ui-touch-target"
                  aria-label={m.favorites_next()}
                  disabled={disabled || !next}
                  onClick={() => next && choose(offset + 1, next)}
                >
                  <ChevronRightIcon aria-hidden />
                </Button>
              </PaginationItem>
            </PaginationContent>
          </Pagination>
        )}
      </div>
      {order && missing && !retry && <p role="status">{m.library_records_missing()}</p>}
      {retry && (
        <div role="alert" className="flex flex-wrap items-center gap-3">
          {m.library_window_expired({ page })}
          <Button type="button" variant="outline" disabled={disabled} onClick={retry}>
            {m.library_window_retry()}
          </Button>
          {offset > 0 && (
            <Button type="button" variant="outline" disabled={disabled} onClick={() => choose(0)}>
              {m.library_entries_first_page()}
            </Button>
          )}
        </div>
      )}
    </>
  );
}

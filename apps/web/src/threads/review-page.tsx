import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { dismissMenuForNavigation } from '@rezics/ui/menu';
import { Button } from '@rezics/ui/shadcn/button';
import { m } from '../paraglide/messages.js';
import { readSparseWindows, resolvedCursorPages } from '../search/read-sparse-windows';
import { seenCursor } from '../search/visited-pages';
import { VisitedPageNavigation } from '../search/visited-page-navigation';
import { cursorPageNavigation, firstCursorPage, nextCursorPage, type CursorPage } from '../search/visited-pages';

type Cursor = string | null;
type Address = CursorPage[];
type Page<Row> = { rows: Row[]; next: Cursor; incomplete?: boolean };
type Read<Row> = (cursor: Cursor, signal: AbortSignal) => Promise<Page<Row>>;

const first = firstCursorPage();

/** A keyboard shortcut can move focus straight from the popup itself to header search. */
export function useReviewMenuHost() {
  const host = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const dialog = host.current?.closest<HTMLElement>('[role="dialog"]');
    if (!dialog) return;
    const leave = (event: FocusEvent) => {
      const next = event.relatedTarget;
      // A nested picker can own focus in a portal outside this DOM subtree.
      // Menu handles normal outside presses. Only intercept the search shortcut.
      if (next instanceof HTMLElement && next.closest('[data-header-search]') && !dialog.contains(next))
        dismissMenuForNavigation(host.current);
    };
    dialog.addEventListener('focusout', leave);
    return () => dialog.removeEventListener('focusout', leave);
  }, []);
  return host;
}

/** Retain a single admitted page while a replacement is pending or has failed. */
export function useReviewPage<Row>(enabled: boolean, read: Read<Row>) {
  const [request, setRequest] = useState<Address>(first);
  const [accepted, setAccepted] = useState<{ address: Address; page: Page<Row> }>();
  const [settled, setSettled] = useState<{ request: Address; failed?: Address; cycle?: boolean }>();
  const pending = enabled && settled?.request !== request;
  const failure = settled?.request === request ? settled.failed : undefined;

  useEffect(() => {
    if (!pending) return;
    const abort = new AbortController();
    let attempted = request;
    void readSparseWindows({
      cursor: request.at(-1)?.cursor ?? null,
      signal: abort.signal,
      prior: request.map((page) => page.cursor),
      read: (cursor, signal) => {
        attempted = resolvedCursorPages(request, cursor);
        return read(cursor, signal);
      },
      next: (page) => (page.rows.length || page.incomplete ? null : page.next),
    }).then(
      ({ value: page, history }) => {
        if (abort.signal.aborted) return;
        if (
          page.next !== null &&
          (!page.next || seenCursor(history, page.next) || !nextCursorPage(attempted, page.next))
        ) {
          if (page.next && page.rows.length) {
            setAccepted({ address: attempted, page });
            setSettled({ request, cycle: true });
          } else setSettled({ request, failed: attempted, cycle: true });
          return;
        }
        setAccepted({ address: attempted, page });
        setSettled({ request });
      },
      () => {
        if (!abort.signal.aborted) setSettled({ request, failed: attempted });
      },
    );
    return () => abort.abort();
  }, [pending, read, request]);

  const address = accepted?.address ?? first;
  const cycle = settled?.request === request && !!settled.cycle;
  const navigation = cursorPageNavigation(address, cycle ? null : accepted?.page.next, setRequest);
  return {
    page: accepted?.page,
    pending,
    failed: !!failure,
    cycle,
    navigation,
    first:
      navigation.trail.page !== 1 || failure?.at(-1)?.cursor || cycle ? () => setRequest(firstCursorPage()) : undefined,
    next: navigation.offered,
    retry: () => setRequest([...(failure ?? request)]),
  };
}

export function ReviewPageControls({
  label,
  pending,
  failed,
  cycle,
  navigation,
  first,
  next,
  retry,
}: Omit<ReturnType<typeof useReviewPage<unknown>>, 'page'> & { label: string }) {
  if (!first && !next && !failed && !pending) return null;
  const move = (action: (() => void) | undefined) => {
    if (!pending) action?.();
  };
  return (
    <div role="group" aria-label={label} aria-busy={pending} className="flex min-w-0 flex-wrap gap-2">
      {pending ? (
        <p role="status" className="text-sm text-muted-foreground">
          {m.candidate_loading()}
        </p>
      ) : null}
      {failed || cycle ? (
        <>
          <p role="alert" className="w-full text-sm">
            {cycle ? m.search_window_repeated() : m.subject_section_failed()}
          </p>
          {!cycle && (
            <Button
              className="ui-control-sm"
              variant="outline"
              size="sm"
              type="button"
              aria-disabled={pending}
              onClick={() => move(retry)}
            >
              {m.library_my_ratings_retry_page()}
            </Button>
          )}
        </>
      ) : null}
      {first && (cycle || (failed && navigation.trail.page === 1)) ? (
        <Button
          className="ui-control-sm"
          variant="outline"
          size="sm"
          type="button"
          aria-disabled={pending}
          onClick={() => move(first)}
        >
          {m.library_collections_first_page()}
        </Button>
      ) : null}
      {!cycle && <VisitedPageNavigation {...navigation} section={label} busy={pending} />}
    </div>
  );
}

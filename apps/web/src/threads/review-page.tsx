import { useEffect, useState } from 'react';
import { Button } from '@rezics/ui/shadcn/button';
import { m } from '../paraglide/messages.js';
import { firstCursorPage, nextCursorPage, type CursorPage } from '../search/visited-pages';

type Cursor = string | null;
type Address = readonly CursorPage[];
type Page<Row> = { rows: Row[]; next: Cursor; incomplete?: boolean };
type Read<Row> = (cursor: Cursor, signal: AbortSignal) => Promise<Page<Row>>;

const first = firstCursorPage();

/** Retain a single admitted page while a replacement is pending or has failed. */
export function useReviewPage<Row>(enabled: boolean, read: Read<Row>) {
  const [request, setRequest] = useState<Address>(first);
  const [accepted, setAccepted] = useState<{ address: Address; page: Page<Row> }>();
  const [settled, setSettled] = useState<Address>();
  const pending = enabled && settled !== request;
  const failed = settled === request && accepted?.address !== request;

  useEffect(() => {
    if (!pending) return;
    const abort = new AbortController();
    void read(request.at(-1)?.cursor ?? null, abort.signal).then(
      (page) => {
        if (abort.signal.aborted) return;
        if (page.next !== null && (!page.next || !nextCursorPage(request, page.next))) {
          setSettled(request);
          return;
        }
        setAccepted({ address: request, page });
        setSettled(request);
      },
      () => {
        if (!abort.signal.aborted) setSettled(request);
      },
    );
    return () => abort.abort();
  }, [pending, read, request]);

  const address = accepted?.address ?? first;
  const next = accepted?.page.next ?? null;
  const forward = next ? nextCursorPage(address, next) : undefined;
  return {
    page: accepted?.page,
    pending,
    failed,
    previous: address.length > 1 ? () => setRequest(address.slice(0, -1)) : undefined,
    previousIsFirst: address.length > 1 && !address.at(-2)?.cursor,
    // An expired continuation on the first Next still needs a route back to a fresh first page.
    first:
      address.at(-1)?.cursor || (failed && request.at(-1)?.cursor) ? () => setRequest(firstCursorPage()) : undefined,
    next: forward ? () => setRequest(forward) : undefined,
    retry: () => setRequest([...request]),
  };
}

export function ReviewPageControls({
  label,
  pending,
  failed,
  previous,
  previousIsFirst,
  first,
  next,
  retry,
}: Omit<ReturnType<typeof useReviewPage<unknown>>, 'page'> & { label: string }) {
  if (!previous && !first && !next && !failed && !pending) return null;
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
      {failed ? (
        <>
          <p role="alert" className="w-full text-sm">
            {m.subject_section_failed()}
          </p>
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
        </>
      ) : null}
      {first && !previousIsFirst ? (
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
      {previous ? (
        <Button
          className="ui-control-sm"
          variant="outline"
          size="sm"
          type="button"
          aria-disabled={pending}
          onClick={() => move(previous)}
        >
          {m.public_account_previous_page()}
        </Button>
      ) : null}
      {next ? (
        <Button
          className="ui-control-sm"
          variant="outline"
          size="sm"
          type="button"
          aria-disabled={pending}
          onClick={() => move(next)}
        >
          {m.threads_next_page()}
        </Button>
      ) : null}
    </div>
  );
}

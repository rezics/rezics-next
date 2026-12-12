import { useEffect, useState } from 'react';
import { Button } from '@rezics/ui/shadcn/button';
import { m } from '../paraglide/messages.js';

type Cursor = string | null;
type Address = { cursor: Cursor; predecessors: Cursor[] };
type Page<Row> = { rows: Row[]; next: Cursor };
type Read<Row> = (cursor: Cursor, signal: AbortSignal) => Promise<Page<Row>>;

const first: Address = { cursor: null, predecessors: [] };
const maxPredecessors = 8;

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
    void read(request.cursor, abort.signal).then(
      (page) => {
        if (abort.signal.aborted) return;
        if (page.next !== null && (page.next === request.cursor || request.predecessors.includes(page.next))) {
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
  const previous = address.predecessors.at(-1);
  return {
    page: accepted?.page,
    pending,
    failed,
    previous:
      previous === undefined
        ? undefined
        : () => setRequest({ cursor: previous, predecessors: address.predecessors.slice(0, -1) }),
    first: address.cursor === null ? undefined : () => setRequest({ ...first }),
    next:
      next === null
        ? undefined
        : () =>
            setRequest({
              cursor: next,
              predecessors: [...address.predecessors, address.cursor].slice(-maxPredecessors),
            }),
    retry: () => setRequest({ ...request }),
  };
}

export function ReviewPageControls({
  label,
  pending,
  failed,
  previous,
  first,
  next,
  retry,
}: Omit<ReturnType<typeof useReviewPage<unknown>>, 'page'> & { label: string }) {
  if (!previous && !first && !next && !failed && !pending) return null;
  const move = (action: (() => void) | undefined) => {
    if (!pending) action?.();
  };
  return (
    <div
      role="group"
      aria-label={label}
      aria-busy={pending}
      className="flex min-w-0 flex-wrap gap-2"
    >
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
          <Button className="ui-control-sm" variant="outline" size="sm" type="button" aria-disabled={pending} onClick={() => move(retry)}>
            {m.library_my_ratings_retry_page()}
          </Button>
        </>
      ) : null}
      {first ? (
        <Button className="ui-control-sm" variant="outline" size="sm" type="button" aria-disabled={pending} onClick={() => move(first)}>
          {m.library_collections_first_page()}
        </Button>
      ) : null}
      {previous ? (
        <Button className="ui-control-sm" variant="outline" size="sm" type="button" aria-disabled={pending} onClick={() => move(previous)}>
          {m.public_account_previous_page()}
        </Button>
      ) : null}
      {next ? (
        <Button className="ui-control-sm" variant="outline" size="sm" type="button" aria-disabled={pending} onClick={() => move(next)}>
          {m.threads_next_page()}
        </Button>
      ) : null}
    </div>
  );
}

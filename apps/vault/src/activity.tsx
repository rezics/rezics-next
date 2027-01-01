import { useVisibleRead } from '@rezics/ui/hooks/use-visible-read';
import { Button } from '@rezics/ui/shadcn/button';
import { useEffect, useState, type ReactNode } from 'react';
import { access, text } from './messages';
import { Failure, observeLifecycle } from './ui';

type Page<T> = {
  events: T[];
  cursor?: number;
  pending: boolean;
  end?: boolean;
  error?: string;
};

export function ActivityLog<T extends { seq: number }>({
  limit,
  load,
  children,
}: {
  limit: number;
  load(cursor?: number): Promise<{ events: T[]; next?: number }>;
  children(event: T): ReactNode;
}) {
  const [page, update] = useState<Page<T>>({ events: [], pending: true });
  const [paused, pause] = useState(() => document.documentElement.hasAttribute('data-vault-covered'));
  useEffect(() => {
    const controller = new AbortController();
    observeLifecycle(
      controller.signal,
      () => {
        pause(true);
        // An answer received after suspension cannot renew the current review.
        update((current) => (current.pending ? { ...current } : current));
      },
      () => pause(document.documentElement.hasAttribute('data-vault-covered')),
    );
    return () => controller.abort();
  }, []);
  useVisibleRead(page, page.pending && !paused ? 0 : null, () => {
    void load(page.cursor).then(
      ({ events, next }) => {
        const cursor = next ?? events.at(-1)?.seq;
        update((current) =>
          current === page
            ? {
                events: [...page.events, ...events],
                ...(cursor !== undefined && { cursor }),
                pending: false,
                end: events.length < limit || cursor === page.cursor,
              }
            : current,
        );
      },
      (error: unknown) =>
        update((current) =>
          current === page
            ? { ...page, pending: false, error: error instanceof Error ? error.message : text.failure }
            : current,
        ),
    );
  });
  return (
    <>
      <ol className="grid gap-3">{page.events.map(children)}</ol>
      {page.pending && <p role="status">{access.loading}</p>}
      <Failure message={page.error} />
      {page.end && !page.events.length && <p role="status">{access.empty}</p>}
      {page.end && !!page.events.length && <p role="status">{access.end}</p>}
      {!page.pending && !page.end && (
        <Button
          className="mt-2 justify-self-start"
          variant="outline"
          onClick={() =>
            update({ events: page.events, ...(page.cursor !== undefined && { cursor: page.cursor }), pending: true })
          }
        >
          {page.error ? text.retry : access.more}
        </Button>
      )}
    </>
  );
}

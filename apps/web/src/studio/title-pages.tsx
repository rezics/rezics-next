import { useEffect, useState } from 'react';
import { useLoadingFeedback } from '@rezics/ui/loading-feedback';
import { Button } from '@rezics/ui/shadcn/button';
import { m } from '../paraglide/messages.js';
import type { Locale } from '../paraglide/runtime.js';
import { VisitedPageNavigation } from '../search/visited-page-navigation';
import {
  advanceTrail,
  nextCursorPage,
  startTrail,
  type CursorPage,
  type PageMove,
  type PageTrail,
} from '../search/visited-pages';
import { authorCopy } from './narrata-author-copy';
import type { OutlinePosition } from './outline-chapters';

type Page<T> = { items: T[]; nextCursor: string | null; position?: OutlinePosition };
type Read<T> = (cursor: string | null, signal: AbortSignal, position?: OutlinePosition) => Promise<Page<T>>;
type Address = CursorPage & { position?: OutlinePosition };
type Visit<T> = {
  address: Address;
  items: T[];
  next: Address | null;
  trail: PageTrail;
  prior: Address[];
};
type Request<T> = { address: Address; move: PageMove; match?: (item: T) => boolean };

/** Each picker owns its cursor. Retain one page of titles and only the addresses needed to revisit it. */
export function useTitlePages<T>(read: Read<T>, enabled = true, observe?: (page: Page<T>) => void, revision?: string) {
  const [snapshot, bind] = useState(revision);
  const [visit, show] = useState<Visit<T>>();
  const [failed, fail] = useState<Request<T>>();
  const [request, start] = useState<Request<T> | null>({ address: {}, move: 'first' });
  if (snapshot !== revision) {
    // A confirmed append changes the revision while the choice dialog stays open.
    bind(revision);
    show(undefined);
    fail(undefined);
    start({ address: {}, move: 'first' });
  }
  const pending = enabled && !!request;
  useLoadingFeedback(pending && !!visit, 'activity');
  useEffect(() => {
    if (!enabled || !request) return;
    const controller = new AbortController();
    const { signal } = controller;
    async function readPages(step: Request<T>) {
      let previous = visit;
      try {
        // Only an explicit search can cross more than one native page.
        for (let i = 0; i < 25; i++) {
          const { address, move, match } = step;
          const page = await read(address.cursor ?? null, signal, address.position);
          const { items, position, nextCursor } = page;
          if (signal.aborted) return;
          const trail = previous
            ? advanceTrail(previous.trail, previous.address.cursor, address.cursor, move)
            : startTrail(address.cursor);
          const recent = previous ? [...previous.prior, previous.address] : [];
          const prior = trail.prior.map((cursor) => recent.find((item) => item.cursor === cursor)!);
          const offered = nextCursor && nextCursorPage([...prior, address], nextCursor)?.at(-1);
          if (nextCursor && !offered) throw new Error('Repeated title page');
          const next: Address | null = offered ? { ...offered, ...(position && { position }) } : null;
          observe?.(page);
          previous = { address, items, next, trail, prior };
          if (!next || !match || items.some(match)) break;
          step = { address: next, move: 'next', match };
        }
      } catch {
        if (!signal.aborted) fail(step);
      } finally {
        if (!signal.aborted) {
          show(previous);
          start(null);
        }
      }
    }
    void readPages(request);
    return () => controller.abort();
  }, [request, read, enabled, visit, observe]);

  return {
    items: visit?.items ?? [],
    pending,
    error: !!failed,
    more: !!visit?.next,
    cursor: visit?.address.cursor,
    trail: visit?.trail,
    next: visit?.next?.cursor,
    move(cursor: string | undefined, move: PageMove) {
      const address: Address | null | undefined =
        move === 'first' ? {} : move === 'next' ? visit?.next : visit?.prior.find((a) => a.cursor === cursor);
      if (address && address.cursor === cursor && !pending) {
        fail(undefined);
        start({ address, move });
      }
    },
    cancelSearch() {
      if (request?.match) start(null);
      if (failed?.match) fail(undefined);
    },
    load(match?: (item: T) => boolean) {
      if (pending) return;
      if (failed) start(failed);
      else if (visit?.next) start({ address: visit.next, move: 'next', ...(match && { match }) });
      fail(undefined);
    },
  };
}

export function PageActions<T>({
  locale,
  pages,
  more,
  match,
  error = authorCopy[locale].unavailable,
  focus,
}: {
  locale: Locale;
  pages: ReturnType<typeof useTitlePages<T>>;
  more: string;
  match?: (item: T) => boolean;
  error?: string;
  focus?: () => void;
}) {
  if (!pages.pending && !pages.error && !pages.cursor && !pages.more) return null;
  return (
    <div
      className="flex min-w-0 flex-wrap items-center gap-x-2"
      onMouseDown={focus ? (event) => event.preventDefault() : undefined}
    >
      {pages.pending ? <p role="status">{m.studio_draft_point_loading({}, { locale })}</p> : null}
      {pages.error ? <p role="alert">{error}</p> : null}
      <VisitedPageNavigation
        current={pages.cursor}
        trail={pages.trail}
        offered={match || pages.error ? null : pages.next}
        section={more}
        busy={pages.pending}
        locale={locale}
        onSelect={(target, movement) => {
          focus?.();
          pages.move(target, movement);
        }}
      />
      {pages.error || (match && pages.more) ? (
        <Button
          type="button"
          className="ui-control-sm h-auto min-w-0 px-0 whitespace-normal wrap-anywhere"
          variant="link"
          disabled={pages.pending}
          focusableWhenDisabled
          onClick={() => {
            focus?.();
            pages.load(match);
          }}
        >
          {pages.error ? m.own_drafts_retry({}, { locale }) : more}
        </Button>
      ) : null}
    </div>
  );
}

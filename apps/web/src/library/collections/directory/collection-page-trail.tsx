import { useRouter } from '@tanstack/react-router';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Pagination, PaginationContent, PaginationItem } from '@rezics/ui/shadcn/pagination';
import { ChevronLeftIcon, ChevronRightIcon } from 'lucide-react';
import { m } from '../../../paraglide/messages.js';

type Cursor = string | null;
type Trail = { scope: string; start: number | null; pages: Cursor[] };
// Separate the private directory from its destination. Retain addresses only in this tab.
const pending = new WeakMap<object, { scope: string; source: Cursor; target: Cursor }>();
const directory = new WeakMap<object, Trail>();
const collection = new WeakMap<object, Trail>();

function arrive(prior: Trail | undefined, scope: string, current: Cursor, next: Cursor) {
  const index = prior?.scope === scope ? prior.pages.indexOf(current) : -1;
  const known = prior && index >= 0;
  const pages = known ? prior.pages.slice() : [current];
  let start = known ? prior.start : current === null ? 1 : null;
  const after = known ? index + 1 : 1;
  // A changed continuation invalidates the old forward path, including a newly terminal page.
  if (pages[after] !== next) {
    pages.splice(after);
    if (next && !pages.includes(next)) pages.push(next);
  }
  if (pages.length > 10) {
    pages.shift();
    if (start !== null) start++;
  }
  return { scope, pages, start };
}

type Args = { scope: string; current: Cursor; next: Cursor; ready: boolean; mine?: boolean; reset?: boolean };
export function useCollectionPages({ scope, current, next, ready, mine, reset }: Args) {
  const router = useRouter();
  const store = mine ? directory : collection;
  const [hydrated, setHydrated] = useState(false);
  const trail = arrive(hydrated && ready && !reset ? store.get(router) : undefined, scope, current, next);
  useEffect(() => {
    if (!ready) return;
    store.set(router, arrive(reset ? undefined : store.get(router), scope, current, next));
    setHydrated(true);
  }, [ready, store, router, scope, current, next, reset]);
  const positionRef = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    if (!ready || !hydrated || mine) return;
    const intent = pending.get(router);
    // The router can mount the old page once while the destination is loading.
    if (!intent || (intent.scope === scope && intent.source === current && !reset)) return;
    pending.delete(router);
    const position = positionRef.current;
    if (!position || intent.scope !== scope || intent.target !== current) return;
    const doc = position.ownerDocument;
    if (doc.activeElement && doc.activeElement !== doc.body) return;
    position.focus({ preventScroll: true });
    position.scrollIntoView?.({ block: 'start' });
  }, [ready, hydrated, scope, current, mine, router, reset]);
  const index = trail.pages.indexOf(current);
  return {
    ...trail,
    mine,
    index,
    positionRef,
    move(target: Cursor) {
      pending.set(router, { scope, source: current, target });
    },
    previous: trail.pages[index - 1],
    next: trail.pages[index + 1],
  };
}

export function memberPageLabel(action: string) {
  return m.collection_member_pages() + ' · ' + action;
}

export type PageLink = (cursor: Cursor, label: string, content: ReactNode) => ReactNode;
export function CollectionPageTrail({ trail, link }: { trail: ReturnType<typeof useCollectionPages>; link: PageLink }) {
  const { pages, index, start, mine } = trail;
  const scoped = (label: string) => (mine ? label : memberPageLabel(label));
  const from = Math.max(0, Math.min(index - 1, pages.length - 3));
  const visible = pages.length <= 5 ? pages : pages.slice(from, from + 3);
  const offsetInTrail = pages.length <= 5 ? 0 : from;
  const end = offsetInTrail + visible.length;
  function number(position: number) {
    const n = start === null ? null : start + position;
    const difference = position - index;
    const relative = difference < 0 ? '−' + Math.abs(difference) : '+' + difference;
    const label = n === null ? m.subject_connections_current_page() : m.subject_connections_page_status({ page: n });
    return (
      <PaginationItem key={position === index ? 'current' : position}>
        {position === index ? (
          <span
            ref={trail.positionRef}
            tabIndex={-1}
            aria-current="page"
            className="scroll-mt-24 focus-visible:outline-2 focus-visible:outline-offset-2 inline-flex min-h-9 items-center rounded-full bg-primary px-3 text-sm font-medium text-primary-foreground"
          >
            {!mine && <span className="sr-only">{m.collection_member_pages()} · </span>}
            {label}
          </span>
        ) : (
          link(
            pages[position]!,
            scoped(n === null ? m.subject_connections_page_status({ page: relative }) : label),
            <>
              {position === 0 && index === 1 && <ChevronLeftIcon aria-hidden className="size-4 rtl:rotate-180" />}
              {n ?? relative}
              {position === pages.length - 1 && difference === 1 && (
                <ChevronRightIcon aria-hidden className="size-4 rtl:rotate-180" />
              )}
            </>,
          )
        )}
      </PaginationItem>
    );
  }
  const gap = (
    <PaginationItem aria-hidden="true" className="text-muted-foreground">
      …
    </PaginationItem>
  );
  return (
    <Pagination
      data-collection-pager
      aria-label={
        scoped(m.rwshelfspot_page_links()) +
        ' · ' +
        (start === null
          ? m.subject_connections_current_page()
          : m.subject_connections_page_status({ page: start + index }))
      }
      className={mine ? 'justify-start' : 'flex-wrap items-center justify-start gap-x-3 gap-y-1'}
    >
      {!mine && <span className="text-sm font-medium">{m.collection_member_pages()}</span>}
      <PaginationContent className="max-w-full flex-wrap gap-1">
        {start !== 1 || offsetInTrail > 0 ? (
          <PaginationItem>{link(null, scoped(m.subject_connections_page_status({ page: 1 })), 1)}</PaginationItem>
        ) : null}
        {start === null || start + offsetInTrail > 2 ? gap : null}
        {visible.map((_, offset) => number(offsetInTrail + offset))}
        {end < pages.length - 1 ? gap : null}
        {end < pages.length ? number(pages.length - 1) : null}
      </PaginationContent>
    </Pagination>
  );
}

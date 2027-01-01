import { useRouter } from '@tanstack/react-router';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { PageNavigation } from '@rezics/ui/page-navigation';
import { cn } from '@rezics/ui/utils';
import { RetainedPageNumbers } from '../../../search/visited-page-navigation';
import { ChevronLeftIcon, ChevronRightIcon, ChevronsLeftIcon } from 'lucide-react';
import { m } from '../../../paraglide/messages.js';

type Cursor = string | null;
type Trail = { scope: string; start: number | null; pages: Cursor[]; shown: Cursor[] };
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
  const shown = known ? prior.shown.filter((cursor) => pages.includes(cursor)) : [];
  if (!shown.includes(current)) shown.push(current);
  return { scope, pages, start, shown };
}

export function shownDirectoryPages(router: object, scope: string) {
  const trail = directory.get(router);
  return trail?.scope === scope ? trail.shown : [];
}

/** Keep the existing page number and only the last admitted address in this slot. */
export function skipDirectoryPage(router: object, scope: string, current: Cursor, next: string) {
  const trail = arrive(directory.get(router), scope, current, null);
  trail.pages[trail.pages.length - 1] = next;
  trail.shown = trail.shown.filter((cursor) => cursor !== current);
  directory.set(router, trail);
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
  const positionRef = useRef<HTMLElement>(null);
  useEffect(() => {
    if (!ready || !hydrated || mine) return;
    const intent = pending.get(router);
    // The router can mount the old page once while the destination is loading.
    if (!intent || (intent.scope === scope && intent.source === current && !reset)) return;
    pending.delete(router);
    const position = collectionPosition(positionRef.current);
    if (!position || intent.scope !== scope || intent.target !== current) return;
    const doc = position.ownerDocument;
    if (doc.activeElement && doc.activeElement !== doc.body) return;
    position.focus({ preventScroll: true });
    positionRef.current?.scrollIntoView?.({ block: 'start' });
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

export function collectionPosition(navigation: HTMLElement | null) {
  return navigation?.querySelector<HTMLElement>('[aria-current="page"]') ?? navigation;
}

export type PageLink = (cursor: Cursor, label: string, content: ReactNode, rel?: 'prev' | 'next') => ReactNode;
type PageActions = {
  trail: ReturnType<typeof useCollectionPages>;
  link: PageLink;
  jump: (cursor: Cursor, trigger: HTMLButtonElement) => void;
};

export function CollectionPageTrail({ trail, link, jump, footer }: PageActions & { footer?: boolean }) {
  const { pages, index, start, mine, previous, next } = trail;
  const scoped = (label: string) => (mine ? label : memberPageLabel(label));
  const name = (page: number) => m.subject_connections_page_status({ page });
  const first = mine ? m.library_collections_first_page() : m.library_dynamic_page_reader_first_page();
  const before = m.library_collections_previous();
  const after = m.library_next_page();

  const reset = () =>
    link(
      null,
      scoped(footer ? first : name(1) + ' · ' + first),
      start === null ? (
        first
      ) : (
        <>
          <ChevronsLeftIcon aria-hidden className="size-4 sm:hidden rtl:rotate-180" />
          <span className="max-sm:sr-only">{first}</span>
        </>
      ),
    );
  function destinations() {
    if (start === null)
      return (
        <>
          {reset()}
          {previous != null &&
            link(
              previous,
              scoped(footer ? before : m.subject_connections_page_status({ page: '−1' })),
              <ChevronLeftIcon aria-hidden className="size-4 rtl:rotate-180" />,
              'prev',
            )}
          {next &&
            link(
              next,
              scoped(footer ? after : m.subject_connections_page_status({ page: '+1' })),
              <ChevronRightIcon aria-hidden className="size-4 rtl:rotate-180" />,
              'next',
            )}
        </>
      );
    const from = start <= 2 ? 1 : start;
    const page = start + index;
    const address = (number: number) => (number === 1 && start !== 1 ? null : pages[number - start]!);
    return (
      <>
        {from > 1 && reset()}
        <RetainedPageNumbers
          page={page}
          from={from}
          to={start + pages.length - 1}
          position={scoped(name(page))}
          onJump={(number, trigger) => jump(address(number), trigger)}
        >
          {(number) => {
            const rel = number === page + 1 ? 'next' : number === page - 1 ? 'prev' : undefined;
            const hint =
              number === 1 && (!mine || !rel)
                ? first
                : rel === 'next'
                  ? after
                  : rel === 'prev'
                    ? before
                    : m.rwshelfspot_page_links();
            return link(address(number), scoped(footer ? hint + ' · ' + name(number) : name(number)), number, rel);
          }}
        </RetainedPageNumbers>
      </>
    );
  }
  if (footer) return destinations();
  return (
    <PageNavigation
      data-collection-pager
      ref={trail.positionRef}
      tabIndex={-1}
      aria-label={
        scoped(m.rwshelfspot_page_links()) +
        ' · ' +
        (start === null ? m.subject_connections_current_page() : name(start + index))
      }
      className="scroll-mt-[calc(var(--shell-header-height,4rem)+1rem)] gap-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
    >
      {!mine && (
        <span className={cn('me-2 text-sm font-medium', pages.length > 4 && 'hidden sm:inline')}>
          {m.collection_member_pages()}
        </span>
      )}
      {destinations()}
    </PageNavigation>
  );
}

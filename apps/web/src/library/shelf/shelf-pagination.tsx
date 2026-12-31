import { RetainedPageNumbers } from '../../search/visited-page-navigation';
import { numberedPageClass, PageLink, PageNavigation, PagePosition } from '@rezics/ui/page-navigation';
import { PaginationContent, PaginationItem } from '@rezics/ui/shadcn/pagination';
import type { MouseEvent } from 'react';
import { m } from '../../paraglide/messages.js';
import { CataloguePageNavigation } from '../../search/catalogue-page-navigation';
import type { EntriesWindowControls, ShelfPosition } from './entries-window-navigation';
import type { PersonalLibraryView } from './entries-read';
import { shelfHref, type ShelfPresentationIntent } from './shelf-params';

type Owner = Extract<PersonalLibraryView, { signedIn: true }>;
type Navigation = NonNullable<Owner['navigation']>;
const pageName = (page: number) => m.library_window_number({ page });

export function ShelfPagination({
  locale,
  first,
  controls,
  navigation,
  next,
  top = false,
}: {
  locale: string;
  first: ShelfPresentationIntent;
  controls: EntriesWindowControls | undefined;
  navigation: Navigation | undefined;
  next: string | null;
  top?: boolean;
}) {
  const current = controls?.number;
  const previous = controls?.previous;
  const start = controls?.first && !controls.visited?.includes(null);
  if (!navigation && !next && previous === undefined && !start) return null;
  const href = (position: ShelfPosition) =>
    controls
      ? controls.href(position)
      : shelfHref(locale, {
          ...first,
          ...(typeof position === 'number' ? { page: String(position) } : position ? { cursor: position } : {}),
        });
  const move = (position: ShelfPosition, kind: Parameters<EntriesWindowControls['move']>[0]) => {
    if (controls?.busy) return;
    if (!controls) {
      window.location.assign(href(position));
      return;
    }
    controls.move(kind, position === 1 ? null : position, true);
  };
  const click = (event: MouseEvent, position: ShelfPosition, kind: Parameters<EntriesWindowControls['move']>[0]) => {
    if (
      !controls ||
      event.defaultPrevented ||
      event.button ||
      event.metaKey ||
      event.ctrlKey ||
      event.shiftKey ||
      event.altKey
    )
      return;
    event.preventDefault();
    move(position, kind);
  };
  const labels = {
    navigation: top ? m.library_tracked_entries() : m.rwshelfspot_page_links(),
    previous: m.library_window_previous(),
    next: m.library_next_page(),
    page: pageName,
  };
  if (navigation && navigation.page > Math.max(1, navigation.through)) {
    const last = navigation.through;
    return (
      <div role="status" className="flex w-full flex-wrap items-center gap-2 text-sm">
        {m.library_window_expired({ page: navigation.page })}
        {last > 1 && (
          <a
            className="ui-control rounded-full bg-muted px-3 font-medium content-center"
            href={href(last)}
            onClick={(event) => click(event, last, 'page')}
          >
            {m.library_window_of({ page: last, pages: navigation.pages })}
          </a>
        )}
        <a
          className="ui-control px-3 underline underline-offset-4 content-center"
          href={href(null)}
          onClick={(event) => click(event, null, 'first')}
        >
          {m.library_entries_first_page()}
        </a>
      </div>
    );
  }
  if (navigation) {
    const atBoundary = navigation.page === navigation.through && navigation.through < navigation.pages;
    return (
      <CataloguePageNavigation
        page={navigation.page}
        pages={navigation.through}
        hrefForPage={href}
        labels={labels}
        className={top ? 'mx-0 w-auto py-0' : ''}
        disabled={!!controls?.busy}
        onPageChange={(page) => move(page, 'page')}
        continuation={
          atBoundary &&
          next && (
            <PageLink
              direction="next"
              href={href(next)}
              aria-label={labels.next}
              aria-disabled={controls?.busy || undefined}
              onClick={(event) => click(event, next, 'next')}
            >
              {labels.next}
            </PageLink>
          )
        }
      />
    );
  }
  if (current) {
    const visited = controls?.visited ?? (previous === undefined ? [] : [previous]);
    const earliest = current - visited.length;
    const from = earliest === 2 && start ? 1 : earliest;
    const destination = (page: number) => {
      if (page === current + 1) return { position: next, kind: 'next' as const };
      if (page === 1 && earliest > 1) return { position: null, kind: 'first' as const };
      return { position: visited[page - earliest]!, kind: 'previous' as const };
    };
    return (
      <PageNavigation
        data-shelf-pages={top ? 'top' : 'bottom'}
        className={top ? 'mx-0 w-auto gap-0 py-0' : 'gap-0'}
        aria-label={labels.navigation}
        aria-busy={controls?.busy || undefined}
      >
        {from > 1 && start && (
          <PageLink
            href={href(null)}
            aria-disabled={controls?.busy || undefined}
            onClick={(event) => click(event, null, 'first')}
          >
            {m.library_window_first()}
          </PageLink>
        )}
        <RetainedPageNumbers
          from={from}
          to={current + (next ? 1 : 0)}
          page={current}
          position={pageName(current)}
          locale={locale}
          busy={controls?.busy}
          onJump={(page) => {
            const { position, kind } = destination(page);
            move(position, kind);
          }}
        >
          {(page) => {
            const { position, kind } = destination(page);
            return (
              <PageLink
                className={numberedPageClass}
                href={href(position)}
                aria-label={pageName(page)}
                aria-disabled={controls?.busy || undefined}
                rel={page === current - 1 ? 'prev' : page === current + 1 ? 'next' : undefined}
                onClick={(event) => click(event, position, kind)}
              >
                {page}
              </PageLink>
            );
          }}
        </RetainedPageNumbers>
      </PageNavigation>
    );
  }
  const destination = (target: ShelfPosition, kind: Parameters<EntriesWindowControls['move']>[0], name: string) => (
    <PaginationItem>
      <PageLink
        href={href(target)}
        direction={kind === 'previous' || kind === 'next' ? kind : undefined}
        compact={top}
        aria-label={name}
        aria-disabled={controls?.busy || undefined}
        onClick={(event) => click(event, target, kind)}
      >
        {name}
      </PageLink>
    </PaginationItem>
  );
  return (
    <PageNavigation
      data-shelf-pages={top ? 'top' : 'bottom'}
      className={top ? 'mx-0 w-auto py-0' : ''}
      aria-label={labels.navigation}
      aria-busy={controls?.busy || undefined}
    >
      <PaginationContent className="flex-wrap justify-center">
        {start && previous !== null && destination(null, 'first', m.library_window_first())}
        {previous !== undefined && destination(previous, 'previous', labels.previous)}
        <PaginationItem>
          <PagePosition>{m.subject_connections_current_page()}</PagePosition>
        </PaginationItem>
        {next !== null && destination(next, 'next', labels.next)}
      </PaginationContent>
    </PageNavigation>
  );
}

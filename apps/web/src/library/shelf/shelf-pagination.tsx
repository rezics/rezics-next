import { ChoiceField } from '@rezics/ui/choice-field';
import { PageButton, PageLink, PageNavigation, PagePosition } from '@rezics/ui/page-navigation';
import { PaginationContent, PaginationItem } from '@rezics/ui/shadcn/pagination';
import { useRef, type MouseEvent } from 'react';
import { m } from '../../paraglide/messages.js';
import { CataloguePageNavigation } from '../../search/catalogue-page-navigation';
import type { EntriesWindowControls, ShelfPosition } from './entries-window-navigation';
import type { PersonalLibraryView } from './entries-read';
import { shelfHref, type ShelfPresentationIntent } from './shelf-params';

type Owner = Extract<PersonalLibraryView, { signedIn: true }>;
type Navigation = NonNullable<Owner['navigation']>;
const pageName = (page: number) => m.library_window_number({ page });

export function PageChoice({
  current,
  pages,
  label,
  disabled,
  choose,
}: {
  current: number;
  pages: number[];
  label: (page: number) => string;
  disabled: boolean;
  choose: (page: number, control: HTMLButtonElement) => void;
}) {
  const trigger = useRef<HTMLButtonElement>(null);
  return (
    <PaginationItem>
      <ChoiceField
        ref={trigger}
        aria-label={m.library_shelf_address_cursor()}
        className="ui-control-sm w-fit border-transparent bg-transparent px-1.5 font-medium tabular-nums hover:bg-muted max-sm:gap-0.5 max-sm:px-0.5 max-[23rem]:text-[13px]"
        value={String(current)}
        disabled={disabled}
        items={pages.map((page) => ({ value: String(page), label: label(page) }))}
        onValueChange={(value) => {
          if (trigger.current) choose(Number(value), trigger.current);
        }}
      />
    </PaginationItem>
  );
}

export function VisitedPages<T extends ShelfPosition>({
  current,
  visited,
  choose,
  disabled = false,
}: {
  current: number;
  visited: readonly T[] | undefined;
  choose: ((position: T, control: HTMLButtonElement) => void) | undefined;
  disabled?: boolean;
}) {
  if (!visited || !choose || visited.length < 2)
    return (
      <PaginationItem>
        <PagePosition>{pageName(current)}</PagePosition>
      </PaginationItem>
    );
  const first = current - visited.length;
  return (
    <PageChoice
      current={current}
      pages={Array.from({ length: visited.length + 1 }, (_, i) => first + i)}
      label={pageName}
      disabled={disabled}
      choose={(page, control) => {
        const target = visited[page - first];
        if (target !== undefined) choose(target, control);
      }}
    />
  );
}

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
  const current = navigation?.page ?? controls?.number;
  const previous = navigation && navigation.page > 1 ? navigation.page - 1 : controls?.previous;
  const forward = navigation && navigation.page < navigation.through ? navigation.page + 1 : next;
  const start = !navigation && controls?.first && !controls.visited?.includes(null);
  if (!forward && previous === undefined && !start) return null;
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
  if (navigation && navigation.through === navigation.pages && !top) {
    return (
      <div data-shelf-pages="bottom" aria-busy={controls?.busy}>
        <CataloguePageNavigation
          page={navigation.page}
          pages={navigation.pages}
          hrefForPage={href}
          labels={labels}
          disabled={!!controls?.busy}
          onPageChange={(page) => {
            if (page !== current) move(page, 'page');
          }}
        />
      </div>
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
        {!top && current === 1 && previous === undefined && (
          <PaginationItem>
            <PageButton direction="previous" disabled>
              {labels.previous}
            </PageButton>
          </PaginationItem>
        )}
        {previous !== undefined && destination(previous, 'previous', labels.previous)}
        {navigation ? (
          <PageChoice
            current={navigation.page}
            pages={Array.from({ length: navigation.through }, (_, i) => i + 1)}
            label={(page) => `${page} / ${navigation.pages}`}
            disabled={!!controls?.busy}
            choose={(page) => move(page, 'page')}
          />
        ) : current ? (
          <VisitedPages
            current={current}
            visited={controls?.visited}
            disabled={!!controls?.busy}
            choose={(position) => move(position, 'previous')}
          />
        ) : (
          <PaginationItem>
            <PagePosition>{m.subject_connections_current_page()}</PagePosition>
          </PaginationItem>
        )}
        {forward !== null && destination(forward, 'next', labels.next)}
        {!top && current && forward === null && (
          <PaginationItem>
            <PageButton direction="next" disabled>
              {labels.next}
            </PageButton>
          </PaginationItem>
        )}
      </PaginationContent>
    </PageNavigation>
  );
}

import { ViewMenu, shelfViewOptions, type ShelfView } from '@rezics/ui/view-menu';
import { LibraryDisclosureSummary } from '../disclosure-summary';
import { SortMenu } from '@rezics/ui/sort-selector';
import { useHydrated, useNavigate } from '@tanstack/react-router';
import { buttonVariants } from '@rezics/ui/shadcn/button';
import { useOperation } from '../../kernel/exposure';
import { m } from '../../paraglide/messages.js';
import type { LibraryEntryStateWrite } from './entries-read';
import {
  shelfHref,
  type ShelfTitleFilter,
  explicitShelfDisplay,
  type ShelfSort,
  type ShelfDisplay,
  type ShelfSearch,
  type ShelfPresentationIntent,
} from './shelf-params';
import { replaceShelfAddress, type ShelfPresentationResolution } from './shelf-preferences';
import { ShelfColumnsControl } from './shelf-columns';

type Display = ShelfDisplay;

export function PresentationNotice({
  presentation,
  display,
  label,
}: {
  presentation?: ShelfPresentationResolution;
  display: Display;
  label?: string;
}) {
  if (!presentation) return null;
  return (
    <div role="note" className="w-full text-sm text-muted-foreground" data-testid="shelf-presentation-source">
      {display.layoutSource === 'url'
        ? m.library_layout_source_url()
        : display.layoutSource === 'type'
          ? m.library_layout_source_type()
          : display.layoutSource === 'all'
            ? m.library_layout_source_all()
            : m.library_layout_source_application()}{' '}
      {presentation.sources.size === 'url'
        ? m.library_size_source_url()
        : presentation.sources.size === 'saved'
          ? m.library_size_source_saved()
          : m.library_size_source_application()}{' '}
      {!label
        ? presentation.sources.columns === 'url'
          ? m.library_columns_source_url()
          : presentation.sources.columns === 'saved'
            ? m.library_columns_source_saved()
            : m.library_columns_source_application()
        : null}{' '}
      {!label
        ? presentation.sources.sort === 'url'
          ? m.library_sort_source_url()
          : presentation.sources.sort === 'saved'
            ? m.library_sort_source_saved()
            : m.library_sort_source_application()
        : null}
      {!label && presentation.unsupported.sort ? (
        <span className="block">{m.library_saved_sort_unsupported({ field: presentation.unsupported.sort })}</span>
      ) : null}
      {!label && presentation.unsupported.columns.length ? (
        <span className="block">{m.library_saved_columns_unsupported()}</span>
      ) : null}
    </div>
  );
}
export function DisplayControls({
  state,
  type,
  locale,
  display,
  label,
  cursor,
  filterSort,
  tableAvailable,
  presentation,
  isCurrent,
}: {
  state?: LibraryEntryStateWrite;
  type?: string;
  locale: string;
  display: Display;
  label?: string;
  filterSort?: ShelfSort & ShelfTitleFilter;
  cursor?: string;
  tableAvailable?: boolean;
  presentation?: ShelfPresentationResolution;
  isCurrent?: () => boolean;
}) {
  const hydrated = useHydrated();
  const navigate = useNavigate();
  const typeSearch = type ? { type } : {};
  const stateSearch: ShelfPresentationIntent = presentation?.intent ?? {
    ...typeSearch,
    ...(state ? { state } : {}),
    ...(filterSort ?? {}),
    ...explicitShelfDisplay(display),
    ...(cursor ? { cursor } : {}),
    ...(label ? { label } : {}),
  };
  const coverSizes = { large: 'l', medium: 'm', small: 's' } as const;
  const covers = { l: 'large', m: 'medium', s: 'small' } as const;
  const value = display.layout === 'grid' ? covers[display.size] : display.layout;
  const options = shelfViewOptions({
    large: m.library_view_large_covers(),
    medium: m.library_view_medium_covers(),
    small: m.library_view_small_covers(),
    list: m.library_layout_list(),
    table: m.library_layout_table(),
  });
  const choice = (view: ShelfView): ShelfPresentationIntent =>
    view === 'list' || view === 'table'
      ? { ...stateSearch, layout: view, layoutExplicit: true }
      : { ...stateSearch, layout: 'grid', layoutExplicit: true, size: coverSizes[view], sizeExplicit: true };
  // Remove only the URL overrides owned by View. Sort, title lookup and the current window stay intact.
  const {
    layout,
    size,
    columns,
    layoutExplicit: _layout,
    sizeExplicit: _size,
    columnsExplicit: _columns,
    ...defaults
  } = stateSearch;
  const canReset = !!(layout || size || columns);
  const navigateToChoice = (next: ShelfPresentationIntent) => {
    if (!(isCurrent?.() ?? true)) return;
    void navigate({ to: '/library', search: (previous) => replaceShelfAddress(previous, next), resetScroll: false });
  };
  if (!hydrated) {
    return (
      <details className="min-w-0 max-w-full">
        <LibraryDisclosureSummary className="text-sm">{m.library_view()}</LibraryDisclosureSummary>
        <nav aria-label={m.library_view()} className="min-w-0">
          {options.map((option) => (
            <a
              key={option.value}
              href={shelfHref(locale, choice(option.value))}
              aria-current={value === option.value ? 'page' : undefined}
              className="ui-menu-row aria-[current=page]:font-semibold"
            >
              {option.label}
            </a>
          ))}
          {canReset && (
            <a className="ui-menu-row border-t" href={shelfHref(locale, defaults)}>
              {m.library_view_reset()}
            </a>
          )}
        </nav>
      </details>
    );
  }
  return (
    <ViewMenu
      label={m.library_view()}
      layout={display.layout}
      compact
      closeOnNavigation
      options={options}
      value={value}
      onValueChange={(next) => navigateToChoice(choice(next))}
      show={
        display.layout === 'table' && !label && tableAvailable
          ? {
              label: m.library_view_show(),
              content: (
                <ShelfColumnsControl
                  {...(display.columns ? { value: display.columns } : {})}
                  view={stateSearch}
                  {...(isCurrent ? { isCurrent } : {})}
                />
              ),
            }
          : undefined
      }
      reset={canReset ? { label: m.library_view_reset(), onSelect: () => navigateToChoice(defaults) } : undefined}
    />
  );
}

function shelfOrderOptions() {
  return [
    { value: 'lastActivity', label: m.library_sort_activity() },
    { value: 'createdAt', label: m.library_sort_created() },
    { value: 'finishedAt', label: m.library_sort_finished() },
    { value: 'priority', label: m.library_rich_entry_priority() },
    { value: 'title', label: m.library_column_title() },
    { value: 'personalScore', label: m.library_score_order() },
  ] as const;
}

function directionLabels(order: ShelfSort['orderBy']) {
  switch (order) {
    case 'priority':
      return { asc: m.library_priority_ascending(), desc: m.library_priority_descending() };
    case 'personalScore':
      return { asc: m.library_score_lowest(), desc: m.library_score_highest() };
    case 'title':
      return { asc: 'A–Z', desc: 'Z–A' };
    default:
      return { asc: m.library_sort_oldest(), desc: m.library_sort_newest() };
  }
}

/** A new field starts in its natural order. Pin both values so a saved default cannot reverse it. */
export function SortControls({
  locale,
  first,
  sort,
  onSort,
  isCurrent,
}: {
  locale: string;
  first: ShelfPresentationIntent;
  sort: ShelfSort;
  onSort?: (() => void) | undefined;
  isCurrent?: () => boolean;
}) {
  const navigate = useNavigate();
  const hydrated = useHydrated();
  const entries = useOperation('library_entry.list');
  const progress = useOperation('progress_session.list');
  if (!entries || !progress) return null;
  const titleLookup = !!(first.titleContains || first.titlePrefix);
  const options = shelfOrderOptions().filter(({ value }) => !titleLookup || value === 'title');
  const shortLabels: Partial<Record<ShelfSort['orderBy'], string>> = {
    priority: m.library_sort_priority(),
    personalScore: m.library_sort_score(),
  };
  const labels = directionLabels(sort.orderBy);
  const byField = (orderBy: ShelfSort['orderBy']): ShelfSort =>
    orderBy === sort.orderBy
      ? sort
      : { orderBy, direction: orderBy === 'priority' || orderBy === 'title' ? 'asc' : 'desc' };
  const select = (next: ShelfSort) => {
    if (!(isCurrent?.() ?? true) || (next.orderBy === sort.orderBy && next.direction === sort.direction)) return;
    onSort?.();
    void navigate({ to: '/library', search: (previous) => replaceShelfAddress(previous, { ...first, ...next }) });
  };
  if (!hydrated) {
    const link = (next: ShelfSort, label: string) => (
      <a
        key={next.orderBy + next.direction}
        className="ui-menu-row aria-[current=page]:font-semibold"
        aria-current={next.orderBy === sort.orderBy && next.direction === sort.direction ? 'page' : undefined}
        href={shelfHref(locale, { ...first, ...next })}
      >
        {label}
      </a>
    );
    return (
      <details className="min-w-0 max-w-full" data-shelf-sort>
        <LibraryDisclosureSummary className="text-sm">{m.library_sort_by()}</LibraryDisclosureSummary>
        {!titleLookup && (
          <nav aria-label={m.library_sort_by()}>{options.map(({ value, label }) => link(byField(value), label))}</nav>
        )}
        <nav aria-label={m.library_sort_direction()} className="border-t">
          {link({ ...sort, direction: 'asc' }, labels.asc)}
          {link({ ...sort, direction: 'desc' }, labels.desc)}
        </nav>
      </details>
    );
  }
  return (
    <div data-shelf-sort className="min-w-0 max-w-full">
      <SortMenu
        label={m.library_sort_by()}
        value={sort.orderBy}
        options={options}
        onValueChange={(field) => select(byField(field))}
        direction={{
          label: m.library_sort_direction(),
          value: sort.direction,
          ascending: labels.asc,
          descending: labels.desc,
          onValueChange: (direction) => select({ ...sort, direction }),
        }}
        triggerLabel={shortLabels[sort.orderBy]}
        className="@max-sm/toolbar:gap-1 @max-sm/toolbar:px-1 @max-sm/toolbar:[&>svg]:hidden @max-[22rem]/toolbar:text-[13px] @max-sm/toolbar:max-w-[clamp(5rem,100cqw-14rem,7.5rem)] @max-sm/toolbar:text-balance @max-sm/toolbar:whitespace-normal @max-sm/toolbar:leading-tight @max-[20rem]/toolbar:px-0.5"
        closeOnNavigation
      />
    </div>
  );
}

/** A document navigation deliberately performs a fresh read even when already on the first page. */
export function EntriesFirstPage({ locale, view }: { locale: string; view: ShelfSearch }) {
  const { cursor: _cursor, page: _page, ...first } = view;
  return (
    <a href={shelfHref(locale, first)} className={buttonVariants({ variant: 'outline', className: 'ui-control' })}>
      {m.library_entries_first_page()}
    </a>
  );
}

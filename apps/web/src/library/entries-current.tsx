import { Menu } from '@rezics/ui/menu';
import { LibraryDisclosureSummary } from './disclosure-summary';
import { SortMenu } from '@rezics/ui/sort-selector';
import { ToolbarButton } from '@rezics/ui/toolbar';
import { LayoutGridIcon, ListIcon, Table2Icon } from 'lucide-react';
import { useHydrated, useNavigate } from '@tanstack/react-router';
import { choiceGroupClass, choiceItemClass } from '@rezics/ui/choice-controls';
import { ToggleGroup, ToggleGroupItem } from '@rezics/ui/shadcn/toggle-group';
import { buttonVariants } from '@rezics/ui/shadcn/button';
import { useOperation } from '../kernel/exposure';
import { m } from '../paraglide/messages.js';
import type { LibraryEntryStateWrite } from './entries-read';
import {
  shelfHref,
  shelfTitleFilter,
  type ShelfTitleFilter,
  shelfLayouts,
  shelfSizes,
  explicitShelfDisplay,
  type ShelfSort,
  type ShelfLayout,
  type ShelfSize,
  type ShelfDisplay,
  type ShelfSearch,
  type ShelfPresentationIntent,
} from './shelf-params';
import { replaceShelfAddress, shelfIntentWith, type ShelfPresentationResolution } from './shelf-preferences';
import { ShelfColumnsControl } from './shelf-columns';

type Display = ShelfDisplay;
const layoutIcons = { grid: LayoutGridIcon, list: ListIcon, table: Table2Icon };

function layoutLabel(layout: ShelfLayout): string {
  return layout === 'grid'
    ? m.library_layout_grid()
    : layout === 'list'
      ? m.library_layout_list()
      : m.library_layout_table();
}
function sizeLabel(size: ShelfSize): string {
  return size === 's' ? m.library_size_small() : size === 'm' ? m.library_size_medium() : m.library_size_large();
}
function PresentationNotice({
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
  inline = false,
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
  inline?: boolean;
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
  const labelSearch = label ? { label } : {};
  const restoreHref = shelfHref(locale, {
    ...(stateSearch.titleContains || stateSearch.titlePrefix
      ? { ...shelfTitleFilter(stateSearch), orderBy: 'title', direction: stateSearch.direction ?? 'desc' }
      : {}),
    ...(label ? labelSearch : typeSearch),
    ...(state ? { state } : {}),
  });
  const choice = (patch: Partial<ShelfPresentationIntent>) =>
    presentation ? shelfIntentWith(presentation, patch) : { ...stateSearch, ...patch };
  const navigateToChoice = (patch: Partial<ShelfPresentationIntent>) => {
    if (!(isCurrent?.() ?? true)) return;
    const next = choice(patch);
    void navigate({ to: '/library', search: (previous) => replaceShelfAddress(previous, next) });
  };
  const viewDetails = (
    <div className="flex min-w-0 flex-wrap items-center gap-x-3 border-t pt-2">
      <a className="ui-control-sm inline-flex items-center text-sm text-destination hover:underline" href={restoreHref}>
        {m.library_shelf_restore_defaults()}
      </a>
      <a
        className="ui-control-sm inline-flex items-center text-sm text-destination hover:underline"
        href={`/${locale}/settings#shelf`}
      >
        {m.settings_shelf_heading()}
      </a>
      {presentation && (
        <details className="w-full">
          <LibraryDisclosureSummary className="text-sm">{m.library_shelf_view_details()}</LibraryDisclosureSummary>
          <PresentationNotice presentation={presentation} display={display} {...(label ? { label } : {})} />
        </details>
      )}
    </div>
  );
  if (!hydrated) {
    const selected = (current: boolean) =>
      buttonVariants({ variant: current ? 'default' : 'outline', className: 'ui-control' });
    return (
      <div className="flex min-w-0 flex-wrap items-center gap-2">
        <nav aria-label={m.library_layout()} className="flex min-w-0 flex-wrap gap-1">
          {shelfLayouts.map((layout) => (
            <a
              key={layout}
              href={shelfHref(locale, choice({ layout, layoutExplicit: true }))}
              aria-current={display.layout === layout ? 'page' : undefined}
              className={selected(display.layout === layout)}
            >
              {layoutLabel(layout)}
            </a>
          ))}
        </nav>
        {display.layout === 'grid' ? (
          <nav aria-label={m.library_size()} className="flex min-w-0 flex-wrap gap-1">
            {shelfSizes.map((size) => (
              <a
                key={size}
                href={shelfHref(locale, choice({ size, sizeExplicit: true }))}
                aria-current={display.size === size ? 'page' : undefined}
                className={selected(display.size === size)}
              >
                {sizeLabel(size)}
              </a>
            ))}
          </nav>
        ) : null}
        {viewDetails}
      </div>
    );
  }
  const choices = (
    <div className="w-full min-w-0 space-y-4 px-1 py-2 text-sm md:w-80">
      <div className="space-y-2">
        <p className="font-medium">{m.library_layout()}</p>
        <ToggleGroup
          aria-label={m.library_layout()}
          className={`${choiceGroupClass} w-full`}
          spacing={0}
          value={[display.layout]}
          onValueChange={(values) => {
            const layout = values[0] as ShelfLayout | undefined;
            if (layout) navigateToChoice({ layout, layoutExplicit: true });
          }}
          variant="outline"
        >
          {shelfLayouts.map((layout) => {
            const Icon = layoutIcons[layout];
            return (
              <ToggleGroupItem
                key={layout}
                value={layout}
                className={`${choiceItemClass} h-auto min-w-0 flex-1 flex-col gap-1 py-2 whitespace-normal wrap-anywhere`}
              >
                <Icon aria-hidden="true" />
                {layoutLabel(layout)}
              </ToggleGroupItem>
            );
          })}
        </ToggleGroup>
      </div>
      {display.layout === 'table' && !label && tableAvailable ? (
        <ShelfColumnsControl
          {...(display.columns ? { value: display.columns } : {})}
          view={stateSearch}
          {...(isCurrent ? { isCurrent } : {})}
        />
      ) : null}
      {display.layout === 'grid' ? (
        <div data-shelf-size className="space-y-2">
          <p className="font-medium">{m.library_size()}</p>
          <ToggleGroup
            className={`${choiceGroupClass} w-full`}
            aria-label={m.library_size()}
            spacing={0}
            value={[display.size]}
            onValueChange={(values) => {
              const size = values[0] as ShelfSize | undefined;
              if (size) navigateToChoice({ size, sizeExplicit: true });
            }}
            variant="outline"
          >
            {shelfSizes.map((size) => (
              <ToggleGroupItem
                key={size}
                value={size}
                className={`${choiceItemClass} min-w-0 flex-1 whitespace-normal wrap-anywhere`}
              >
                {sizeLabel(size)}
              </ToggleGroupItem>
            ))}
          </ToggleGroup>
        </div>
      ) : null}
      {viewDetails}
    </div>
  );
  if (inline) return choices;
  const LayoutIcon = layoutIcons[display.layout];
  return (
    <Menu
      closeOnNavigation
      title={m.library_shelf_tools()}
      trigger={
        <ToolbarButton
          label={m.library_shelf_tools()}
          title={`${m.library_shelf_tools()} · ${layoutLabel(display.layout)}`}
          icon={<LayoutIcon />}
          disclosure
          compact
          data-shelf-view={display.layout}
        />
      }
      content={choices}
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

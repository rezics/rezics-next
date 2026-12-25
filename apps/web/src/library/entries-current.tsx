import { ResourceDetails } from '../resource-details';
import { LibraryDisclosureSummary } from './disclosure-summary';
import { Field, FieldLabel } from '@rezics/ui/shadcn/field';
import { useId, useState } from 'react';
import { LayoutGridIcon, ListIcon, Table2Icon } from 'lucide-react';
import { useNavigate } from '@tanstack/react-router';
import { choiceGroupClass, choiceItemClass, choiceMobileEndClass } from '@rezics/ui/choice-controls';
import { ToggleGroup, ToggleGroupItem } from '@rezics/ui/shadcn/toggle-group';
import { Button, buttonVariants } from '@rezics/ui/shadcn/button';
import { Select, SelectContent, SelectGroup, SelectItem, SelectTrigger, SelectValue } from '@rezics/ui/shadcn/select';
import { cn } from '@rezics/ui/utils';
import { useOperation } from '../kernel/exposure';
import { m } from '../paraglide/messages.js';
import type { LibraryEntryStateWrite } from './entries-read';
import {
  shelfHref,
  shelfLayouts,
  shelfSizes,
  explicitShelfDisplay,
  validateShelfSearch,
  type ShelfSort,
  type ShelfLayout,
  type ShelfSize,
  type ShelfDisplay,
  type ShelfSearch,
  type ShelfPresentationIntent,
} from './shelf-params';
import { replaceShelfAddress, shelfIntentWith, type ShelfPresentationResolution } from './shelf-preferences';
import { ShelfColumnsControl } from './shelf-columns';
import { useHydrated } from './shelf-rows';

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
  compact = false,
}: {
  compact?: boolean;
  state?: LibraryEntryStateWrite;
  type?: string;
  locale: string;
  display: Display;
  label?: string;
  filterSort?: ShelfSort;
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
  const labelSearch = label ? { label } : {};
  const restoreHref = shelfHref(locale, {
    ...(stateSearch.titlePrefix
      ? { titlePrefix: stateSearch.titlePrefix, orderBy: 'title', direction: stateSearch.direction ?? 'desc' }
      : {}),
    ...(label ? labelSearch : typeSearch),
    ...(state ? { state } : {}),
  });
  const choice = (patch: Partial<ShelfPresentationIntent>, clearCursor = false): ShelfPresentationIntent => {
    const next = presentation ? shelfIntentWith(presentation, patch, { clearCursor }) : { ...stateSearch, ...patch };
    if (clearCursor) {
      delete next.cursor;
      delete next.page;
    }
    return next;
  };
  const navigateToChoice = (patch: Partial<ShelfPresentationIntent>) => {
    if (!(isCurrent?.() ?? true)) return;
    const next = choice(patch);
    void navigate({ to: '/library', search: (previous) => replaceShelfAddress(previous, next) });
  };
  const clearStateView: ShelfPresentationIntent = { ...stateSearch };
  delete clearStateView.state;
  const viewDetails = (
    <>
      <a className={buttonVariants({ variant: 'ghost', size: 'sm', className: 'ui-control-sm' })} href={restoreHref}>
        {m.library_shelf_restore_defaults()}
      </a>
      {compact ? (
        <a
          className={buttonVariants({ variant: 'ghost', size: 'sm', className: 'ui-control-sm' })}
          href={`/${locale}/settings#display`}
        >
          {m.settings_shelf_heading()}
        </a>
      ) : null}
      <PresentationNotice {...(presentation ? { presentation } : {})} display={display} {...(label ? { label } : {})} />
    </>
  );
  const guidance = compact ? (
    <ResourceDetails label={m.library_shelf_view_details()} locale={locale} className="text-sm">
      <div className="flex max-w-xl flex-wrap gap-2">{viewDetails}</div>
    </ResourceDetails>
  ) : (
    viewDetails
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
              className={`${selected(display.layout === layout)}${layout === 'table' ? ' max-sm:hidden' : ''}`}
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
        {state && !compact ? (
          <a
            className={buttonVariants({ variant: 'outline', size: 'sm', className: 'ui-control-sm' })}
            href={shelfHref(locale, clearStateView)}
          >
            {m.library_clear_state()}
          </a>
        ) : null}
        {guidance}
      </div>
    );
  }
  return (
    <div className="flex min-w-0 flex-wrap items-center gap-2">
      <ToggleGroup
        aria-label={m.library_layout()}
        className={choiceGroupClass}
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
              title={layoutLabel(layout)}
              className={cn(
                choiceItemClass,
                layout === 'table' && 'max-sm:hidden',
                layout === 'list' && choiceMobileEndClass,
              )}
            >
              {compact ? <Icon aria-hidden="true" /> : null}
              <span className={compact ? 'sr-only' : undefined}>{layoutLabel(layout)}</span>
            </ToggleGroupItem>
          );
        })}
      </ToggleGroup>
      {display.layout === 'table' && !label && tableAvailable ? (
        <div className="hidden sm:block">
          <ShelfColumnsControl
            {...(display.columns ? { value: display.columns } : {})}
            disabled={!hydrated}
            view={stateSearch}
            {...(isCurrent ? { isCurrent } : {})}
          />
        </div>
      ) : null}
      {display.layout === 'grid' ? (
        <details data-shelf-size className="min-w-0">
          <LibraryDisclosureSummary className="text-sm font-medium">
            {m.library_size()} · {sizeLabel(display.size)}
          </LibraryDisclosureSummary>
          <ToggleGroup
            className={choiceGroupClass}
            aria-label={m.library_size()}
            spacing={0}
            value={[display.size]}
            onValueChange={(values) => {
              const size = values[0] as ShelfSize | undefined;
              if (size && (isCurrent?.() ?? true))
                void navigate({
                  to: '/library',
                  search: (previous) => replaceShelfAddress(previous, choice({ size, sizeExplicit: true })),
                });
            }}
            variant="outline"
          >
            {shelfSizes.map((size) => (
              <ToggleGroupItem key={size} value={size} className={choiceItemClass}>
                {sizeLabel(size)}
              </ToggleGroupItem>
            ))}
          </ToggleGroup>
        </details>
      ) : null}
      {state && !compact ? (
        <a
          className={buttonVariants({ variant: 'outline', size: 'sm', className: 'ui-control-sm' })}
          href={shelfHref(locale, clearStateView)}
        >
          {m.library_clear_state()}
        </a>
      ) : null}
      {guidance}
    </div>
  );
}

/** Ordinary URL form works before hydration and resets the keyset when the selected predicate changes. */
export function SortControls({
  compact = false,
  locale,
  state,
  type,
  display,
  sort,
  presentation,
  isCurrent,
}: {
  compact?: boolean;
  locale: string;
  state?: string;
  type?: string;
  display: Display;
  sort: ShelfSort;
  presentation?: ShelfPresentationResolution;
  isCurrent?: () => boolean;
}) {
  const orderSelectId = useId();
  const directionSelectId = useId();
  const navigate = useNavigate();
  const entries = useOperation('library_entry.list');
  const progress = useOperation('progress_session.list');
  const address = JSON.stringify([
    locale,
    state,
    type,
    display.layout,
    display.size,
    display.columns,
    sort.orderBy,
    sort.direction,
  ]);
  const [selection, setSelection] = useState({ address, ...sort });
  // Replace pending edits with a newly supplied address without remounting focused controls.
  if (selection.address !== address) setSelection({ address, ...sort });
  const scoreOrder = selection.orderBy === 'personalScore';
  const priorityOrder = selection.orderBy === 'priority';
  if (!entries || !progress) return null;
  const orderOptions = [
    { value: 'lastActivity', label: m.library_sort_activity() },
    { value: 'createdAt', label: m.library_sort_created() },
    { value: 'finishedAt', label: m.library_sort_finished() },
    { value: 'priority', label: m.library_rich_entry_priority() },
    { value: 'title', label: m.library_column_title() },
    { value: 'personalScore', label: m.library_score_order() },
  ];
  const directionOptions = [
    {
      value: 'desc',
      label: priorityOrder
        ? m.library_priority_descending()
        : scoreOrder
          ? m.library_score_highest()
          : selection.orderBy === 'title'
            ? 'Z–A'
            : m.library_sort_newest(),
    },
    {
      value: 'asc',
      label: priorityOrder
        ? m.library_priority_ascending()
        : scoreOrder
          ? m.library_score_lowest()
          : selection.orderBy === 'title'
            ? 'A–Z'
            : m.library_sort_oldest(),
    },
  ];
  const form = (
    <form
      method="get"
      action={`/${locale}/library`}
      className="flex flex-wrap items-end gap-2"
      onSubmit={(event) => {
        event.preventDefault();
        if (!(isCurrent?.() ?? true)) return;
        const changed = selection.orderBy !== sort.orderBy || selection.direction !== sort.direction;
        const next: ShelfPresentationIntent = presentation
          ? shelfIntentWith(
              presentation,
              {
                ...(selection.orderBy !== sort.orderBy ? { orderBy: selection.orderBy } : {}),
                ...(selection.direction !== sort.direction ? { direction: selection.direction } : {}),
              },
              { clearCursor: changed },
            )
          : validateShelfSearch(Object.fromEntries(new FormData(event.currentTarget)));
        void navigate({ to: '/library', search: (previous) => replaceShelfAddress(previous, next) });
      }}
    >
      {state ? <input type="hidden" name="state" value={state} /> : null}
      {type ? <input type="hidden" name="type" value={type} /> : null}
      {display.layoutExplicit ? <input type="hidden" name="layout" value={display.layout} /> : null}
      {display.sizeExplicit ? <input type="hidden" name="size" value={display.size} /> : null}
      {display.columnsExplicit && display.columns ? (
        <input type="hidden" name="columns" value={display.columns} />
      ) : null}
      <Field className="grid min-w-0 max-w-full gap-1 text-sm">
        <FieldLabel id={`${orderSelectId}-label`} htmlFor={orderSelectId}>
          {m.library_sort_by()}
        </FieldLabel>
        <Select<string, false>
          items={orderOptions}
          name="orderBy"
          value={selection.orderBy}
          onValueChange={(value) => {
            if (value === null || !(isCurrent?.() ?? true)) return;
            const orderBy = validateShelfSearch({ orderBy: value }).orderBy;
            if (orderBy) setSelection({ ...selection, orderBy });
          }}
        >
          <SelectTrigger
            id={orderSelectId}
            aria-labelledby={`${orderSelectId}-label`}
            className="ui-touch-target w-full max-w-full"
          >
            <SelectValue />
          </SelectTrigger>
          <SelectContent alignItemWithTrigger={false}>
            <SelectGroup>
              {orderOptions.map(({ value, label, ...itemProps }) => (
                <SelectItem key={value ?? ''} value={value} {...itemProps}>
                  {label}
                </SelectItem>
              ))}
            </SelectGroup>
          </SelectContent>
        </Select>
      </Field>
      <Field className="grid min-w-0 max-w-full gap-1 text-sm">
        <FieldLabel id={`${directionSelectId}-label`} htmlFor={directionSelectId}>
          {m.library_sort_direction()}
        </FieldLabel>
        <Select<string, false>
          items={directionOptions}
          name="direction"
          value={selection.direction}
          onValueChange={(value) => {
            if (value === null || !(isCurrent?.() ?? true)) return;
            const direction = validateShelfSearch({ direction: value }).direction;
            if (direction) setSelection({ ...selection, direction });
          }}
        >
          <SelectTrigger
            id={directionSelectId}
            aria-labelledby={`${directionSelectId}-label`}
            className="ui-touch-target w-full max-w-full"
          >
            <SelectValue />
          </SelectTrigger>
          <SelectContent alignItemWithTrigger={false}>
            <SelectGroup>
              {directionOptions.map(({ value, label, ...itemProps }) => (
                <SelectItem key={value ?? ''} value={value} {...itemProps}>
                  {label}
                </SelectItem>
              ))}
            </SelectGroup>
          </SelectContent>
        </Select>
      </Field>
      <Button type="submit" variant="outline" className="ui-control">
        {m.library_sort_apply()}
      </Button>
    </form>
  );
  if (!compact) return form;
  return (
    <details className="min-w-0 max-w-full" data-shelf-sort>
      <LibraryDisclosureSummary className="text-sm">
        <span className="max-md:sr-only">{m.library_sort_by()} · </span>
        {orderOptions.find(({ value }) => value === sort.orderBy)?.label}
        {sort.direction === 'asc' ? ' ↑' : ' ↓'}
      </LibraryDisclosureSummary>
      {form}
    </details>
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

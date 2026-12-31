import { Menu } from '@rezics/ui/menu';
import { FilterLink, FilterPanel } from '@rezics/ui/filter-panel';
import { CheckIcon, ChevronDownIcon } from 'lucide-react';
import { DocumentMenu } from '../../features/document-menu';
import { Button, buttonVariants } from '@rezics/ui/shadcn/button';
import { m } from '../../paraglide/messages.js';
import { getLocale, locales } from '../../paraglide/runtime.js';
import { Exposure } from '../../kernel/exposure';
import { shelfHref, type ShelfPresentationIntent } from './shelf-params';
import { libraryNavigation } from '../navigation';
import type { PersonalLibraryView } from './entries-read';
import type { ShelfSummaryState } from './shelf-summary-observation';

export type ShelfSummaryPresentation = { page: ShelfSummaryState; retry: () => unknown };
const target = buttonVariants({ variant: 'outline', className: 'ui-control' });
const firstUseImports = libraryNavigation.filter(
  (destination) =>
    destination.kind === 'navigation' &&
    destination.id.startsWith('library.import-') &&
    destination.signedIn === true &&
    destination.operation !== undefined &&
    typeof destination.href === 'string',
);

export function shelfSummaryFirstUse(
  summary: ShelfSummaryState | undefined,
  page: PersonalLibraryView,
  cursor?: string,
) {
  return (
    page.signedIn &&
    !page.readState &&
    !page.type &&
    !page.state &&
    !cursor &&
    !page.navigation?.sparse &&
    (page.navigation?.page ?? 1) === 1 &&
    page.entries.length === 0 &&
    page.next === null &&
    summary?.state === 'loaded' &&
    summary.summary.tabs.all.total === 0
  );
}

export function ShelfSummaryCount({
  page,
  locale,
  bucket = 'all',
}: {
  page: ShelfSummaryState;
  locale: string;
  bucket?: 'all' | 'collections';
}) {
  if (page.state !== 'loaded') return null;
  const { shown, total } = page.summary.tabs[bucket];
  const number = new Intl.NumberFormat(locale);
  return (
    <span className="ms-2 text-sm font-normal text-muted-foreground max-[23rem]:ms-1 max-[23rem]:text-xs">
      {shown === total
        ? number.format(total)
        : m.library_summary_count({ shown: number.format(shown), total: number.format(total) })}
    </span>
  );
}

export function ShelfStateFilter({
  summary,
  locale,
  view,
  stateLabel,
  filterLabels,
  interactive = false,
}: {
  summary?: ShelfSummaryPresentation | undefined;
  locale: string;
  view: ShelfPresentationIntent;
  stateLabel?: string | undefined;
  filterLabels?: Record<string, string> | undefined;
  interactive?: boolean;
}) {
  const labels = {
    in_progress: filterLabels?.in_progress ?? m.library_state_in_progress(),
    planned: filterLabels?.planned ?? m.library_state_planned(),
    completed: filterLabels?.completed ?? m.library_state_completed(),
    paused: filterLabels?.paused ?? m.library_state_paused(),
    dropped: filterLabels?.dropped ?? m.library_state_dropped(),
  };
  const states = Object.keys(labels) as (keyof typeof labels)[];
  const selected = states.find((state) => state === view.state);
  const current = view.state
    ? (stateLabel ?? (selected ? labels[selected] : m.library_other()))
    : m.library_state_all();
  const number = new Intl.NumberFormat(locale);
  const { cursor: _cursor, page: _page, state: _state, ...selection } = view;
  const options = (
    <nav data-shelf-state-options aria-label={m.library_shelf_address_state()} className="min-w-0 p-1">
      <FilterPanel placement="stack" className="grid gap-1.5 divide-y-0">
        {view.state && !selected ? (
          <p aria-current="page" className="px-3 py-2 text-sm font-semibold wrap-anywhere">
            {current}
          </p>
        ) : null}
        {[undefined, ...states].map((state) => {
          const counts = summary?.page.state === 'loaded' ? summary.page.summary.tabs[state ?? 'all'] : null;
          const active = state === view.state;
          return (
            <FilterLink
              key={state ?? 'all'}
              selected={active}
              unrestricted={!state}
              href={shelfHref(locale, { ...selection, ...(state ? { state } : {}) })}
              aria-current={active ? 'page' : undefined}
              className="justify-start px-3 [&>span]:flex [&>span]:flex-1 [&>span]:items-center [&>span]:gap-3"
            >
              <span className="min-w-0 flex-1 wrap-anywhere">{state ? labels[state] : m.library_state_all()}</span>
              {counts ? (
                <span className="text-xs text-muted-foreground tabular-nums">
                  {counts.shown === counts.total
                    ? number.format(counts.total)
                    : m.library_summary_count({
                        shown: number.format(counts.shown),
                        total: number.format(counts.total),
                      })}
                </span>
              ) : null}
            </FilterLink>
          );
        })}
      </FilterPanel>
    </nav>
  );
  const label = (
    <>
      <span className={view.state ? 'sr-only' : undefined}>{m.library_shelf_address_state()}</span>
      <span className={view.state ? 'min-w-0 wrap-anywhere' : 'sr-only'}>{current}</span>
    </>
  );
  if (!interactive)
    return (
      <DocumentMenu title={m.library_shelf_address_state()} label={label}>
        {options}
      </DocumentMenu>
    );
  return (
    <Menu
      title={m.library_shelf_address_state()}
      closeOnNavigation
      content={options}
      trigger={
        <Button
          type="button"
          data-shelf-state-filter
          variant="ghost"
          size="sm"
          className="ui-control-sm min-w-0 max-w-full gap-1 rounded-md px-1.5 whitespace-normal max-sm:gap-0.5 max-sm:px-1 max-[23rem]:text-[13px]"
        >
          {view.state && <CheckIcon aria-hidden />}
          {label}
          <ChevronDownIcon aria-hidden="true" />
        </Button>
      }
    />
  );
}

/** Count failures stay visible without opening the filter or replacing the current entries. */
export function ShelfSummaryNotice({ summary }: { summary: ShelfSummaryPresentation }) {
  const { page, retry } = summary;
  const message =
    page.state === 'loaded'
      ? null
      : page.state === 'preparing'
        ? m.library_summary_preparing()
        : page.state === 'stale'
          ? m.library_summary_stale()
          : page.state === 'closed'
            ? m.platform_closed_message()
            : page.state === 'denied'
              ? m.library_sort_denied()
              : page.state === 'signed-out'
                ? m.library_sign_in()
                : m.library_summary_unavailable();
  if (!message) return null;
  return (
    <div
      className="flex items-center gap-2 rounded-lg bg-muted/60 px-3 py-1 text-sm text-muted-foreground"
      role="status"
    >
      <p className="min-w-0 flex-1 wrap-anywhere">{message}</p>
      {['unavailable', 'preparing', 'stale'].includes(page.state) ? (
        <Button
          className="ui-control-sm max-w-[45%] whitespace-normal"
          type="button"
          variant="link"
          size="sm"
          onClick={() => void retry()}
        >
          {m.library_summary_retry()}
        </Button>
      ) : null}
    </div>
  );
}

export function ShelfSummaryFirstUseLinks({ locale, showGuidance = true }: { locale: string; showGuidance?: boolean }) {
  const messageLocale = locales.find((supported) => supported === locale) ?? getLocale();
  return (
    <div className="max-w-md space-y-4">
      {showGuidance ? (
        <>
          <p className="group-has-[[data-shelf-resume]>section]/library:hidden">
            {m.library_summary_first_use_guidance({}, { locale: messageLocale })}
          </p>
          <p
            role="status"
            className="hidden text-start text-sm text-muted-foreground group-has-[[data-shelf-resume]>section]/library:block"
          >
            {m.library_shelf_no_entries({}, { locale: messageLocale })}
          </p>
        </>
      ) : null}
      <div className="flex flex-wrap justify-center gap-2">
        <a className={buttonVariants({ className: 'ui-control' })} href={`/${locale}/catalogue`}>
          {m.library_browse({}, { locale: messageLocale })}
        </a>
      </div>
      <ShelfImportLinks locale={messageLocale} />
    </div>
  );
}

export function ShelfImportLinks({ locale, menu = false }: { locale: string; menu?: boolean }) {
  const messageLocale = locales.find((supported) => supported === locale) ?? getLocale();
  return (
    <nav
      aria-label={m.library_summary_first_use_imports({}, { locale: messageLocale })}
      className="has-[ul:empty]:hidden"
    >
      <ul className={menu ? 'border-t pt-1' : 'flex flex-wrap justify-center gap-2'}>
        {firstUseImports.map((destination) =>
          typeof destination.href === 'string' && destination.operation ? (
            <Exposure key={destination.id} operation={destination.operation}>
              <li>
                <a className={menu ? 'ui-menu-row' : target} href={`/${locale}${destination.href}`}>
                  {typeof destination.label === 'string'
                    ? destination.label
                    : destination.label({ locale: messageLocale, pathname: destination.href })}
                </a>
              </li>
            </Exposure>
          ) : null,
        )}
      </ul>
    </nav>
  );
}

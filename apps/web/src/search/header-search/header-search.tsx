import { useRecentSearches } from '../recent-history-hook';
import { Cover, coverRatio, type CoverRatio } from '@rezics/ui/cover';
import { Button, buttonVariants } from '@rezics/ui/shadcn/button';
import { Input } from '@rezics/ui/shadcn/input';
import { Kbd } from '@rezics/ui/shadcn/kbd';
import { cn } from '@rezics/ui/utils';
import { ArrowLeft, ArrowUp, Search, SlidersHorizontal } from 'lucide-react';
import {
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useReducer,
  useRef,
  useState,
  type ComponentProps,
  type RefObject,
} from 'react';
import { m } from '../../paraglide/messages.js';
import { coverSrc } from '../../media/cover-src';
import { coverOf, coverSubject } from '../../media/summary';
import { subjectHref } from '../../subject/subject-href';
import { hitYear, localizedLabel, SubjectMeta } from '../result-meta';
import type { SuggestionResult } from '../suggestions';
import { headerSearchAction, removesHeaderScope } from './authority';
import {
  isSearchResourceScope,
  parseSearchResourceScope,
  removeSearchResourceScope,
  searchFilterWithScope,
  type SearchResourceScope,
} from '../advanced-scope';
import { withoutRetiredScopeFacets } from '../search-scope-restart';
import { useHeaderSearchFilterRegion, type HeaderSearchFilterRegion } from './filter-region';
import { searchFiltersHref } from './filter-entry';
import { ScopeChip } from './scope-chip';
import {
  headerSearchScopeKey,
  initialHeaderSearchState,
  reduceHeaderSearchState,
  type HeaderSearchState,
} from './state';
import { loadGlobalHeaderSuggestions, loadScopedHeaderSuggestions, type HeaderSuggestionLoader } from './suggestions';
import type { SearchDiscovery } from '../recent-panel';
import { HeaderDiscoveryPanel } from './discovery-panel';
import type { SearchRealmDiscoveryLoader } from '../realm-discovery-section';
import { applyRecentSearch, type RecentEntry, type RecentHistory } from '../recent-history';
import { nextSuggestion, startTypeahead, validSuggestionText } from '../typeahead';
import type { SearchScope } from './types';
import { canEnterHeaderSearch } from './keyboard';
import { isWithinGlobalSearchQueryLimit } from '../query-text-limit';
import type { BrowserSession } from '../../session/browser-state';
import { headerSearchSessionKey } from './session-key';
import { headerSearchEditEvent, headerSearchEntry, type HeaderSearchEdit } from './edit-link';
import { diagnoseText } from '../../../../../packages/search-text/src/index.ts';
import { SearchTextMeaning } from '../search-text-meaning';
import { queryTextDiagnosis } from '../query-text-recovery';
import { useSearchRetryWait } from '../search-recovery-retry';

const compactSearch = '(max-width: 1023px)';
const retryableSuggestions = ['error', 'unavailable', 'preparing', 'restart'];

function formatSuggestionDate(value: string, precision: 'year' | 'month' | 'day', locale: string): string {
  const [year, month, day] = value.split('-');
  const date = new Date(0);
  date.setUTCHours(0, 0, 0, 0);
  date.setUTCFullYear(Number(year), Number(month ?? '01') - 1, Number(day ?? '01'));
  return new Intl.DateTimeFormat(locale, {
    year: 'numeric',
    ...(precision === 'year' ? {} : { month: 'short' as const }),
    ...(precision === 'day' ? { day: 'numeric' as const } : {}),
    timeZone: 'UTC',
  }).format(date);
}

type HeaderSuggestionOwner = {
  sessionKey: string | null;
  locale: string;
  query: string;
  scopeKey: string;
  fieldsKey: string;
  loader: HeaderSuggestionLoader | undefined;
};

function resourceScope(scope?: SearchScope): SearchResourceScope | undefined {
  if (!scope || (scope.kind !== 'Realm' && scope.kind !== 'Collection')) return undefined;
  const candidate = { kind: scope.kind === 'Realm' ? 'realm' : 'collection', id: scope.id };
  return isSearchResourceScope(candidate) ? candidate : undefined;
}

export function headerSearchFields(
  fields: readonly [string, string][] | undefined,
  scope: SearchScope | undefined,
  action: string | undefined,
): [string, string][] {
  const carried = (fields ?? []).filter(([key]) => key !== 'q' && key !== 'cursor');
  const currentFilters = carried.filter(([key]) => key === 'filter');
  const previousScope = currentFilters.length === 1 ? parseSearchResourceScope(currentFilters[0]![1]).scope : undefined;
  const nextScope = resourceScope(scope);
  const other = withoutRetiredScopeFacets(
    carried.filter(([key]) => key !== 'filter'),
    previousScope,
    nextScope,
  );
  const actionFields = action
    ? [...new URL(action, 'https://rezics.invalid').searchParams].filter(([key]) => key !== 'q' && key !== 'cursor')
    : [];
  const actionFilters = actionFields.filter(([key]) => key === 'filter');
  if (!scope) {
    if (currentFilters.length !== 1) return [...other, ...currentFilters];
    const filter = removeSearchResourceScope(currentFilters[0]![1]);
    return filter ? [...other, ['filter', filter]] : other;
  }

  const occupiedKeys = new Set(carried.map(([key]) => key));
  const defaultFields = actionFields.filter(([key]) => key !== 'filter' && !occupiedKeys.has(key));
  if (!nextScope || currentFilters.length > 1)
    return [...other, ...currentFilters, ...defaultFields, ...(currentFilters.length ? [] : actionFilters)];

  const filter = currentFilters[0]?.[1] ?? actionFilters[0]?.[1];
  const scopedFilter = searchFilterWithScope(filter, nextScope);
  return [...other, ...defaultFields, ...(scopedFilter ? [['filter', scopedFilter] as [string, string]] : [])];
}

function sameHeaderSuggestionOwner(a: HeaderSuggestionOwner | null, b: HeaderSuggestionOwner): boolean {
  return Boolean(
    a &&
    a.sessionKey === b.sessionKey &&
    a.locale === b.locale &&
    a.query === b.query &&
    a.scopeKey === b.scopeKey &&
    a.fieldsKey === b.fieldsKey &&
    a.loader === b.loader,
  );
}

export type HeaderSearchProps = {
  locale: string;
  /** ShellSearch supplies the installed session observation; isolated presenters default to anonymous. */
  session?: BrowserSession;
  /** Read the same owner at dispatch time, including cache changes queued before a render. */
  readSession?: () => BrowserSession;
  observeSession?: (retire: () => void) => () => void;
  history?: RecentHistory | undefined;
  discovery?: SearchDiscovery | undefined;
  loadRealmDiscovery?: SearchRealmDiscoveryLoader | undefined;
  scope?: SearchScope | undefined;
  initialQuery?: string;
  fields?: readonly [string, string][] | undefined;
  loadSuggestions?: HeaderSuggestionLoader;
  /** Only supply this for an existing suggestion operation that enforces the current scope. */
  loadScopedSuggestions?: HeaderSuggestionLoader;
  onNavigate?(href: string): void;
  /** Resolve a member's list presentation only when supplied by the read. Otherwise use its own type. */
  suggestionRatio?: ((suggestion: SuggestionResult['subjects'][number]) => CoverRatio | undefined) | undefined;
  /** Reserved named empty action slot. No action is rendered. */
  slots?: { ask?: null };
  /** Use the same full-screen sheet when an enclosing surface requires it. */
  presentation?: 'responsive' | 'sheet';
  /** Opt in only for the default ShellSearch owner; isolated instances never claim the document shortcut. */
  keyboardShortcut?: boolean;
  /** Owns the document fragment used to return from the Search editor. */
  editEntry?: boolean;
};

type ViewProps = Pick<
  HeaderSearchProps,
  | 'locale'
  | 'fields'
  | 'suggestionRatio'
  | 'history'
  | 'discovery'
  | 'loadRealmDiscovery'
  | 'keyboardShortcut'
  | 'editEntry'
> & {
  id: string;
  state: HeaderSearchState;
  region: HeaderSearchFilterRegion | null;
  inputRef?: RefObject<HTMLInputElement | null>;
  formRef?: RefObject<HTMLFormElement | null>;
  inputProps?: ComponentProps<'input'>;
  formProps?: ComponentProps<'form'>;
  onOpen?(): void;
  onClose?(): void;
  onRemoveScope?(): void;
  onFilters?(href?: string): void;
  onSuggestion?(href: string): void;
  canSelectSuggestion?(): boolean;
  onActive?(index: number): void;
  onRetry?(activation?: { keyboard: boolean }): void;
  onRecent?(entry: RecentEntry): void;
  onQuery?(query: string): void;
  onSyntaxChange?(value: boolean): void;
  queryLimitError?: boolean;
  editError?: string | undefined;
  triggerRef?: RefObject<HTMLButtonElement | null>;
  recent?: React.ReactNode;
};

/** The real single-input presenter, also rendered by the stack-free regression. */
export function HeaderSearchView({
  id,
  state,
  locale,
  fields = [],
  region,
  inputRef,
  formRef,
  inputProps,
  formProps,
  onOpen,
  onClose,
  onRemoveScope = () => undefined,
  onFilters,
  onSuggestion,
  canSelectSuggestion,
  onActive,
  onRetry,
  suggestionRatio,
  triggerRef,
  recent,
  history,
  discovery,
  loadRealmDiscovery,
  onRecent,
  onQuery,
  queryLimitError = false,
  onSyntaxChange,
  editError,
  keyboardShortcut = false,
  editEntry = false,
}: ViewProps) {
  const { expanded, phoneSheet, scope, query, suggestions, result, activeIndex } = state;
  const [pointerFocus, setPointerFocus] = useState(false);
  const retryable = onRetry !== undefined && retryableSuggestions.includes(suggestions);
  const retryWaiting = useSearchRetryWait(retryable ? state.retryAt : undefined);
  const action = headerSearchAction(locale, scope);
  const messageOptions = { locale: locale as never };
  const subjects = suggestions === 'ready' ? (result?.subjects ?? []) : [];
  const triggerLabel =
    query ||
    (scope
      ? m.header_search_in_scope({ scope: scope.name }, messageOptions)
      : m.header_search_global({}, messageOptions));
  const shortcutLabel = 'Ctrl/⌘ K';
  const triggerName = keyboardShortcut ? `${triggerLabel} ${shortcutLabel}` : triggerLabel;
  const showQueryLimitError = !scope && queryLimitError;
  const status = !action
    ? m.header_search_scope_unavailable({}, messageOptions)
    : suggestions === 'closed'
      ? m.platform_closed_message({}, messageOptions)
      : suggestions === 'restart'
        ? m.search_suggestions_restart({}, messageOptions)
        : suggestions === 'credentials'
          ? m.search_suggestions_credentials({}, messageOptions)
          : suggestions === 'invalid'
            ? m.search_suggestions_invalid({}, messageOptions)
            : suggestions === 'preparing'
              ? m.discovery_not_ready({}, messageOptions)
              : suggestions === 'error'
                ? m.search_suggestions_failed({}, messageOptions)
                : suggestions === 'loading'
                  ? m.header_search_loading({}, messageOptions)
                  : suggestions === 'empty'
                    ? m.search_no_suggestions({}, messageOptions)
                    : suggestions === 'unavailable'
                      ? m.search_suggestions_unavailable({}, messageOptions)
                      : '';
  // Plain GET forms replace an action's query string; retain its declared context as hidden controls.
  const target = action ? new URL(action, 'https://rezics.invalid') : undefined;
  const retained = headerSearchFields(fields, scope, action);
  const advanced = retained.some(([key, value]) => key === 'syntax' && value === 'advanced');
  const filtersHref = region ? undefined : searchFiltersHref(locale, target?.pathname, query, retained);
  const filterButtonClass = 'min-w-0 rounded-full';
  const filterLabel = (
    <>
      <SlidersHorizontal aria-hidden="true" />
      {m.search_filters({}, messageOptions)}
      {region && region.activeCount > 0 ? ` (${new Intl.NumberFormat(locale).format(region.activeCount)})` : ''}
    </>
  );
  return (
    <div
      id={editEntry ? headerSearchEntry : undefined}
      data-header-search
      data-expanded={expanded}
      role={phoneSheet ? 'dialog' : undefined}
      aria-modal={phoneSheet || undefined}
      aria-label={phoneSheet ? m.search_label({}, messageOptions) : undefined}
      className="relative min-h-11 w-full min-w-0"
    >
      {keyboardShortcut && (
        <span id={`${id}-keyboard-help`} className="sr-only">
          {m.header_search_keyboard_help({}, messageOptions)}
        </span>
      )}
      <button
        ref={triggerRef}
        type="button"
        onClick={(event) => {
          setPointerFocus(event.detail > 0);
          onOpen?.();
        }}
        aria-label={triggerName}
        aria-expanded={expanded}
        aria-controls={`${id}-form`}
        aria-keyshortcuts={keyboardShortcut ? 'Control+k Meta+k' : undefined}
        aria-describedby={keyboardShortcut ? `${id}-keyboard-help` : undefined}
        title={keyboardShortcut ? m.header_search_keyboard_help({}, messageOptions) : undefined}
        className={cn(
          'header-search-trigger',
          buttonVariants({ variant: 'outline' }),
          'h-11 w-full min-w-0 justify-start gap-2.5 rounded-full border-transparent bg-muted px-4 text-start text-sm text-foreground hover:bg-muted lg:hidden dark:bg-muted',
          expanded && 'hidden',
        )}
      >
        <Search aria-hidden="true" className="shrink-0 text-current/75" />
        <span className={cn('truncate', !query && 'text-current/75')}>{triggerLabel}</span>
        {keyboardShortcut && (
          <>
            {' '}
            <Kbd className="ms-auto shrink-0">{shortcutLabel}</Kbd>
          </>
        )}
      </button>
      <form
        {...formProps}
        ref={formRef}
        id={`${id}-form`}
        role="search"
        aria-label={m.search_label({}, messageOptions)}
        method="get"
        action={target?.pathname}
        data-phone-sheet={phoneSheet}
        className={cn(
          'header-search-surface bg-background text-foreground',
          expanded
            ? cn(
                'fixed inset-0 z-50 flex h-dvh flex-col overflow-hidden overscroll-contain p-3 pt-[max(.75rem,env(safe-area-inset-top))] pb-[max(.75rem,env(safe-area-inset-bottom))] ps-[max(.75rem,env(safe-area-inset-left))] pe-[max(.75rem,env(safe-area-inset-right))]',
                !phoneSheet &&
                  'lg:absolute lg:inset-auto lg:top-0 lg:h-auto lg:max-h-[min(80dvh,42rem)] lg:w-full lg:rounded-3xl lg:bg-popover lg:p-0 lg:text-popover-foreground lg:shadow-lg lg:ring-1 lg:ring-border',
              )
            : 'hidden rounded-full bg-muted lg:block',
        )}
      >
        {retained.map(([name, value], index) => (
          <input key={`${name}-${index}`} type="hidden" name={name} value={value} />
        ))}
        <div data-search-composer className={expanded ? 'shrink-0 border-b border-border/60' : undefined}>
          <div
            className={cn(
              'flex h-11 min-w-0 items-center gap-2.5 rounded-md px-4',
              !pointerFocus &&
                'has-[input:focus-visible]:-outline-offset-2 has-[input:focus-visible]:outline-2 has-[input:focus-visible]:outline-ring',
            )}
          >
            {expanded ? (
              <Button
                type="button"
                variant="ghost"
                size="icon"
                onClick={onClose}
                aria-label={m.header_search_close({}, messageOptions)}
                className={cn('-ms-3 size-11 rounded-full', !phoneSheet && 'lg:hidden')}
              >
                <ArrowLeft aria-hidden="true" />
              </Button>
            ) : null}
            <Search
              aria-hidden="true"
              className={cn('size-4 shrink-0 text-current/75', expanded && (phoneSheet ? 'hidden' : 'hidden lg:block'))}
            />
            {scope && <ScopeChip scope={scope} locale={locale} onRemove={onRemoveScope} />}
            <Input
              {...inputProps}
              onPointerDown={(event) => {
                inputProps?.onPointerDown?.(event);
                // Text fields match :focus-visible even when a pointer places the caret.
                if (event.button === 0) setPointerFocus(true);
              }}
              onBlur={(event) => {
                inputProps?.onBlur?.(event);
                setPointerFocus(false);
              }}
              ref={inputRef}
              name={action ? 'q' : undefined}
              type="text"
              role={advanced ? 'searchbox' : 'combobox'}
              aria-label={m.search_label({}, messageOptions)}
              aria-autocomplete={advanced ? 'none' : 'list'}
              aria-haspopup={advanced ? undefined : 'listbox'}
              aria-expanded={advanced ? undefined : expanded}
              aria-controls={expanded && !advanced ? `${id}-suggestions` : undefined}
              aria-activedescendant={expanded && !advanced && subjects[activeIndex] ? `${id}-option-${activeIndex}` : undefined}
              aria-keyshortcuts={keyboardShortcut ? 'Control+k Meta+k' : undefined}
              aria-invalid={Boolean(showQueryLimitError || editError) || undefined}
              aria-describedby={
                [
                  keyboardShortcut && `${id}-keyboard-help`,
                  expanded && status && `${id}-status`,
                  showQueryLimitError && `${id}-query-limit-error`,
                  editError && `${id}-edit-error`,
                ]
                  .filter(Boolean)
                  .join(' ') || undefined
              }
              title={keyboardShortcut ? m.header_search_keyboard_help({}, messageOptions) : undefined}
              placeholder={
                scope
                  ? m.header_search_in_scope({ scope: scope.name }, messageOptions)
                  : m.header_search_global({}, messageOptions)
              }
              value={query}
              autoComplete="off"
              maxLength={scope ? 256 : undefined}
              className="h-full min-w-0 flex-1 rounded-none border-0 bg-transparent p-0 text-base text-inherit caret-current shadow-none placeholder:text-current/75 placeholder:opacity-100 focus-visible:ring-0 md:text-sm/normal dark:bg-transparent"
            />
            {keyboardShortcut && !expanded && (
              <Kbd aria-hidden="true" className="shrink-0">
                Ctrl/⌘ K
              </Kbd>
            )}
          </div>
          {expanded && action?.split('?')[0] === headerSearchAction(locale) && (
            <div className="space-y-1 px-3 pb-2 text-sm">
              <label className="inline-flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={advanced}
                  onChange={(event) => onSyntaxChange?.(event.currentTarget.checked)}
                />
                {m.search_text_operators({}, messageOptions)}
              </label>
              {!advanced && /[()|"\\-]/u.test(query) && (
                <p className="text-muted-foreground">{m.search_text_literal_help({}, messageOptions)}</p>
              )}
              {advanced && <p className="text-muted-foreground">{m.search_text_grammar({}, messageOptions)}</p>}
              {advanced && <SearchTextMeaning query={query} locale={locale} />}
            </div>
          )}
          {expanded && editError ? (
            <p role="alert" id={`${id}-edit-error`} className="px-3 pb-3 text-sm text-destructive">
              {editError}
            </p>
          ) : null}
          {expanded && (
            <div className="flex items-center gap-3 px-3 pb-3">
              {region ? (
                <Button type="button" variant="outline" className={filterButtonClass} onClick={() => onFilters?.()}>
                  {filterLabel}
                </Button>
              ) : filtersHref ? (
                <a
                  href={filtersHref}
                  className={buttonVariants({ variant: 'outline', className: filterButtonClass })}
                  onClick={(event) => {
                    if (
                      !onFilters ||
                      event.button !== 0 ||
                      event.metaKey ||
                      event.ctrlKey ||
                      event.shiftKey ||
                      event.altKey
                    )
                      return;
                    event.preventDefault();
                    onFilters(filtersHref);
                  }}
                >
                  {filterLabel}
                </a>
              ) : scope ? (
                <Button
                  type="button"
                  variant="outline"
                  className={filterButtonClass}
                  disabled
                  title={m.header_search_filters_unavailable({}, messageOptions)}
                >
                  {filterLabel}
                </Button>
              ) : null}
              <Button
                type="submit"
                size="icon"
                className="ms-auto size-9 rounded-full pointer-coarse:size-11"
                disabled={!action || (!query.trim() && !scope)}
                aria-label={m.search_submit({}, messageOptions)}
              >
                <ArrowUp aria-hidden="true" />
              </Button>
            </div>
          )}
        </div>
        {showQueryLimitError && (
          <p id={`${id}-query-limit-error`} role="alert" className="px-4 pb-3 text-sm text-destructive">
            {m.search_query_limit_error({}, messageOptions)}
          </p>
        )}
        {expanded && !advanced && (
          <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
            {!query.trim() && (
              <HeaderDiscoveryPanel
                recent={recent}
                language={locale}
                query={query}
                global={!scope}
                history={history}
                discovery={discovery}
                loadRealmDiscovery={loadRealmDiscovery}
                onSelect={onRecent}
                onQuery={onQuery}
              />
            )}
            {status && (
              <p id={`${id}-status`} role="status" className="px-4 py-5 text-sm text-muted-foreground">
                {status}
              </p>
            )}
            {retryWaiting && retryable && (
              <p role="status" className="px-4 pb-2 text-sm text-muted-foreground">
                {m.settings_retry_wait({}, messageOptions)}
              </p>
            )}
            {retryable && (
              <Button
                type="button"
                variant="outline"
                className="mx-4 w-fit"
                disabled={retryWaiting}
                onClick={(event) => {
                  if (retryWaiting) return;
                  onRetry?.({
                    keyboard:
                      event.detail === 0 && event.currentTarget.ownerDocument.activeElement === event.currentTarget,
                  });
                }}
              >
                {m.search_facet_retry({}, messageOptions)}
              </Button>
            )}
            <ul
              id={`${id}-suggestions`}
              role="listbox"
              aria-label={m.header_search_suggestions({}, messageOptions)}
              aria-busy={suggestions === 'loading'}
              className="px-2 py-2"
            >
              {subjects.map((suggestion, index) => {
                const label = localizedLabel(suggestion.labels, locale);
                const subject = coverSubject(suggestion.id, label.text, suggestion.summary, suggestion.type);
                const href = subjectHref({ id: suggestion.id, label: label.text }, locale).href;
                const workContext = suggestion.workContext?.status === 'available' ? suggestion.workContext : undefined;
                const relation = workContext?.relation;
                const relationDate = relation?.date?.state === 'value' ? relation.date : undefined;
                return (
                  <li
                    key={suggestion.id}
                    id={`${id}-option-${index}`}
                    role="option"
                    aria-selected={activeIndex === index}
                    onPointerMove={() => onActive?.(index)}
                    className={cn('rounded-xl', activeIndex === index && 'bg-accent')}
                  >
                    <a
                      href={href}
                      tabIndex={-1}
                      onPointerDown={(event) => {
                        if (canSelectSuggestion && !canSelectSuggestion()) {
                          event.preventDefault();
                          return;
                        }
                        if (event.button === 0 && !event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey)
                          event.preventDefault();
                      }}
                      className="flex min-h-14 items-center gap-3 rounded-xl px-2 py-2 hover:bg-accent focus-visible:outline-2 focus-visible:outline-ring"
                      onClick={(event) => {
                        if (canSelectSuggestion && !canSelectSuggestion()) {
                          event.preventDefault();
                          return;
                        }
                        if (
                          onSuggestion &&
                          !event.metaKey &&
                          !event.ctrlKey &&
                          !event.shiftKey &&
                          !event.altKey &&
                          event.button === 0
                        ) {
                          event.preventDefault();
                          onSuggestion(href);
                        }
                      }}
                      onAuxClick={(event) => {
                        if (canSelectSuggestion && !canSelectSuggestion()) event.preventDefault();
                      }}
                    >
                      <Cover
                        subject={subject}
                        cover={coverOf(suggestion.summary)}
                        size="xs"
                        maxBlockSize={40}
                        ratio={suggestionRatio?.(suggestion) ?? coverRatio(subject.types)}
                        src={coverSrc}
                        decorative
                      />
                      <span className="flex min-w-0 flex-col gap-1">
                        <span className="truncate text-sm" lang={label.lang}>
                          {label.text}
                        </span>
                        {workContext && (
                          <span
                            data-suggestion-work-context
                            className="min-w-0 whitespace-normal text-xs leading-tight text-muted-foreground [overflow-wrap:anywhere]"
                          >
                            <bdi lang={workContext.creator.role.language} dir="auto">
                              {workContext.creator.role.value}
                            </bdi>
                            <span aria-hidden="true"> · </span>
                            <bdi lang={workContext.creator.label.language} dir="auto">
                              {workContext.creator.label.value}
                            </bdi>
                          </span>
                        )}
                        {relation && (
                          <span
                            data-suggestion-work-relation
                            className="min-w-0 whitespace-normal text-xs leading-tight text-muted-foreground [overflow-wrap:anywhere]"
                          >
                            <bdi lang={relation.label.language} dir="auto">
                              {relation.label.value}
                            </bdi>
                            {relationDate && (
                              <>
                                <span aria-hidden="true"> · </span>
                                <time lang={locale} dir="auto" dateTime={relationDate.value}>
                                  {formatSuggestionDate(relationDate.value, relationDate.precision, locale)}
                                </time>
                              </>
                            )}
                          </span>
                        )}
                        <SubjectMeta
                          type={localizedLabel(result?.types?.[suggestion.type] ?? {}, locale)}
                          year={hitYear(suggestion.facts)}
                          locale={locale}
                          className="text-xs text-muted-foreground"
                        />
                      </span>
                    </a>
                  </li>
                );
              })}
            </ul>
          </div>
        )}
        {/* Keep a default submit control for plain GET submission before the composer is expanded. */}
        {!expanded && (
          <button type="submit" className="sr-only" tabIndex={-1} disabled={!action}>
            {m.search_submit({}, messageOptions)}
          </button>
        )}
      </form>
      <noscript>
        <style>{'.header-search-trigger{display:none}.header-search-surface{display:block}'}</style>
      </noscript>
    </div>
  );
}

function HeaderSearchController({
  locale,
  session,
  readSession,
  observeSession: subscribeSession,
  scope,
  initialQuery = '',
  fields,
  loadSuggestions = loadGlobalHeaderSuggestions,
  loadScopedSuggestions = loadScopedHeaderSuggestions,
  onNavigate,
  suggestionRatio,
  presentation = 'responsive',
  history,
  discovery,
  loadRealmDiscovery,
  keyboardShortcut = false,
  editEntry = false,
}: HeaderSearchProps) {
  const [state, dispatch] = useReducer(reduceHeaderSearchState, undefined, () =>
    initialHeaderSearchState(scope, initialQuery),
  );
  const suppliedScopeKey = headerSearchScopeKey(scope);
  const appliedScopeKey = useRef(suppliedScopeKey);
  const scopeChanged = suppliedScopeKey !== appliedScopeKey.current;
  // A new supplied scope takes ownership during render; the reducer sync follows in layout.
  const requestScope = scopeChanged ? scope : state.scope;
  const requestScopeKey = headerSearchScopeKey(requestScope);
  const requestState = requestScope === state.scope ? state : { ...state, scope: requestScope };
  const id = useId();
  const input = useRef<HTMLInputElement>(null);
  const form = useRef<HTMLFormElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const returningFocus = useRef(false);
  const pendingFocus = useRef<'input' | 'return' | null>(null);
  const pendingRetryEntry = useRef(false);
  const edit = useRef<HeaderSearchEdit | null>(null);
  const editSelection = useRef<HeaderSearchEdit['selection']>(undefined);
  const [editError, setEditError] = useState<string>();
  const priorFocus = useRef<HTMLElement | null>(null);
  const request = useRef<(() => void) | null>(null);
  const sessionKey = headerSearchSessionKey(session);
  const [observedSession, observeSession] = useState(sessionKey);
  const currentSession = useRef(sessionKey);
  const resultsRetired = useRef(false);
  currentSession.current = sessionKey;
  const sessionMatches = sessionKey !== null && sessionKey === observedSession;
  const loader = requestScope ? loadScopedSuggestions : loadSuggestions;
  const routeSyntax = fields?.some(([key, value]) => key === 'syntax' && value === 'advanced') ?? false;
  const [syntaxEdit, setSyntaxEdit] = useState<{ route: boolean; value: boolean }>();
  const action = headerSearchAction(locale, requestScope);
  const advanced =
    action?.split('?')[0] === headerSearchAction(locale) &&
    (syntaxEdit?.route === routeSyntax ? syntaxEdit.value : routeSyntax);
  const searchFields = (fields ?? []).filter(([key]) => key !== 'syntax');
  if (advanced) searchFields.push(['syntax', 'advanced']);
  const suggestionFieldsKey = JSON.stringify(headerSearchFields(searchFields, requestScope, action));
  const suggestionFields = useMemo(() => JSON.parse(suggestionFieldsKey) as [string, string][], [suggestionFieldsKey]);
  const owner: HeaderSuggestionOwner = {
    sessionKey,
    locale,
    query: requestState.query,
    scopeKey: requestScopeKey,
    fieldsKey: suggestionFieldsKey,
    loader,
  };
  const renderedOwner = useRef(owner);
  renderedOwner.current = owner;
  const committedOwner = useRef(owner);
  const suggestionsOwner = useRef<HeaderSuggestionOwner | null>(null);
  const resultOwner = useRef<HeaderSuggestionOwner | null>(null);
  const requestGeneration = useRef(0);
  const sessionIsCurrent = () =>
    sessionMatches &&
    currentSession.current === sessionKey &&
    (!readSession || headerSearchSessionKey(readSession()) === sessionKey);
  // Mask during render as well as clearing stored state before input can select an old option.
  const canSelectSuggestion = () =>
    !advanced &&
    sessionIsCurrent() &&
    sameHeaderSuggestionOwner(renderedOwner.current, owner) &&
    sameHeaderSuggestionOwner(resultOwner.current, owner) &&
    !resultsRetired.current &&
    requestState.suggestions === 'ready' &&
    Boolean(requestState.result);
  const suggestionsCurrent = sameHeaderSuggestionOwner(suggestionsOwner.current, owner);
  const resultCurrent = sameHeaderSuggestionOwner(resultOwner.current, owner) && !resultsRetired.current;
  const visibleState: HeaderSearchState =
    sessionMatches && suggestionsCurrent
      ? {
          ...requestState,
          result: resultCurrent ? requestState.result : undefined,
          activeIndex: resultCurrent ? requestState.activeIndex : -1,
        }
      : {
          ...requestState,
          suggestions: session?.state === 'unavailable' && requestState.query.trim() ? 'unavailable' : 'idle',
          result: undefined,
          retryAt: undefined,
          activeIndex: -1,
        };
  const [attempt, retry] = useReducer((value: number) => value + 1, 0);
  const [composing, setComposing] = useState(false);
  const [queryLimitError, setQueryLimitError] = useState(false);
  const region = useHeaderSearchFilterRegion();
  const retireRetryEntry = () => {
    pendingRetryEntry.current = false;
  };
  const requestRetry = (activation?: { keyboard: boolean }) => {
    if (activation?.keyboard) pendingRetryEntry.current = true;
    retry();
  };
  useLayoutEffect(
    () =>
      subscribeSession?.(() => {
        requestGeneration.current += 1;
        retireRetryEntry();
        resultsRetired.current = true;
        suggestionsOwner.current = null;
        resultOwner.current = null;
        request.current?.();
        request.current = null;
        dispatch({ type: 'invalidate' });
        retry();
      }),
    [subscribeSession],
  );
  useLayoutEffect(() => {
    if (appliedScopeKey.current === suppliedScopeKey) return;
    appliedScopeKey.current = suppliedScopeKey;
    dispatch({ type: 'sync-scope', scope });
  }, [suppliedScopeKey]);
  useLayoutEffect(() => {
    if (sameHeaderSuggestionOwner(committedOwner.current, owner)) return;
    committedOwner.current = owner;
    requestGeneration.current += 1;
    retireRetryEntry();
    resultsRetired.current = true;
    suggestionsOwner.current = null;
    resultOwner.current = null;
    request.current?.();
    request.current = null;
    dispatch({ type: 'invalidate' });
  }, [owner.sessionKey, owner.locale, owner.query, owner.scopeKey, owner.fieldsKey, owner.loader]);
  useLayoutEffect(() => {
    requestGeneration.current += 1;
    retireRetryEntry();
    resultsRetired.current = true;
    suggestionsOwner.current = null;
    resultOwner.current = null;
    request.current?.();
    request.current = null;
    dispatch({ type: 'invalidate' });
    observeSession(sessionKey);
  }, [sessionKey]);
  useLayoutEffect(() => retireRetryEntry, []);
  useEffect(() => {
    dispatch({ type: 'sync-query', query: initialQuery });
  }, [initialQuery]);
  useEffect(() => {
    if (!sessionIsCurrent()) return;
    if (advanced || !requestState.expanded || !requestState.query.trim() || composing) return;
    if (!validSuggestionText(requestState.query)) {
      suggestionsOwner.current = owner;
      resultOwner.current = null;
      resultsRetired.current = false;
      dispatch({ type: 'suggestions', state: 'invalid' });
      return;
    }
    if (!loader || !headerSearchAction(locale, requestScope)) {
      suggestionsOwner.current = owner;
      resultOwner.current = null;
      resultsRetired.current = false;
      dispatch({ type: 'suggestions', state: 'unavailable' });
      return;
    }
    suggestionsOwner.current = owner;
    resultOwner.current = null;
    resultsRetired.current = true;
    dispatch({ type: 'suggestions', state: 'loading' });
    const generation = ++requestGeneration.current;
    const requestIsCurrent = () =>
      generation === requestGeneration.current &&
      sameHeaderSuggestionOwner(renderedOwner.current, owner) &&
      sessionIsCurrent();
    const contextualLoader: HeaderSuggestionLoader = (query, selectedLocale, signal, selectedScope) =>
      loader(query, selectedLocale, signal, selectedScope, suggestionFields);
    const cancel = startTypeahead(
      contextualLoader,
      requestState.query,
      locale,
      requestScope,
      (result) => {
        if (requestIsCurrent()) {
          suggestionsOwner.current = owner;
          resultOwner.current = owner;
          resultsRetired.current = false;
          dispatch({ type: 'suggestions', state: result.subjects.length ? 'ready' : 'empty', result });
        }
      },
      (failure, retryAt) => {
        if (requestIsCurrent()) {
          suggestionsOwner.current = owner;
          resultOwner.current = null;
          resultsRetired.current = false;
          dispatch({ type: 'suggestions', state: failure, retryAt });
        }
      },
    );
    request.current = cancel;
    return cancel;
  }, [
    requestState.query,
    requestScopeKey,
    suggestionFieldsKey,
    requestState.expanded,
    locale,
    composing,
    attempt,
    suggestionFields,
    loader,
    sessionKey,
    sessionMatches,
    readSession,
  ]);
  const close = (reason: 'escape' | 'outside', restore = false) => {
    edit.current = null;
    editSelection.current = undefined;
    setEditError(undefined);
    request.current?.();
    dispatch({ type: reason });
    // A new opening reads current native data; no result survives dismissal or account navigation.
    dispatch({ type: 'invalidate' });
    pendingFocus.current = restore ? 'return' : null;
    pendingRetryEntry.current = false;
    if (!restore) priorFocus.current = null;
  };
  const setHistoryOpen = history?.setOpen;
  useEffect(() => {
    setHistoryOpen?.(state.expanded);
  }, [state.expanded, setHistoryOpen]);
  const open = () => {
    if (!state.expanded) {
      const active = input.current?.ownerDocument.activeElement;
      priorFocus.current = active instanceof HTMLElement ? active : null;
      pendingFocus.current = 'input';
    } else input.current?.focus();
    dispatch({
      type: presentation === 'sheet' || window.matchMedia(compactSearch).matches ? 'open-phone' : 'focus',
    });
    if (state.query.trim() && state.suggestions === 'idle') dispatch({ type: 'query', query: state.query });
  };
  // Focus only after the responsive input/trigger visibility has committed, including Escape restoration.
  useLayoutEffect(() => {
    const pending = pendingFocus.current;
    if (!pending) return;
    pendingFocus.current = null;
    returningFocus.current = true;
    if (pending === 'input') {
      input.current?.focus();
      if (editSelection.current) {
        input.current?.setSelectionRange(editSelection.current.start, editSelection.current.end);
        editSelection.current = undefined;
      }
    } else {
      const prior = priorFocus.current;
      const fallback =
        window.matchMedia(compactSearch).matches || presentation === 'sheet' ? trigger.current : input.current;
      const target =
        prior?.isConnected &&
        prior !== prior.ownerDocument.body &&
        prior.getClientRects().length &&
        !prior.closest('[inert],[aria-hidden="true"]')
          ? prior
          : fallback;
      target?.focus({ preventScroll: true });
      if (target?.ownerDocument.activeElement !== target) fallback?.focus({ preventScroll: true });
      priorFocus.current = null;
    }
    returningFocus.current = false;
  }, [state.expanded, state.phoneSheet, presentation]);
  useLayoutEffect(() => {
    const selection = editSelection.current;
    if (!selection || !state.expanded) return;
    input.current?.setSelectionRange(selection.start, selection.end);
    editSelection.current = undefined;
  }, [state.query, state.expanded]);
  useLayoutEffect(() => {
    if (!pendingRetryEntry.current) return;
    if (!visibleState.expanded) {
      pendingRetryEntry.current = false;
      return;
    }
    if (retryableSuggestions.includes(visibleState.suggestions)) return;
    pendingRetryEntry.current = false;
    const document = input.current?.ownerDocument;
    const active = document?.activeElement;
    if (
      !input.current ||
      !document ||
      (active && active !== document.body && active !== document.documentElement && form.current?.contains(active))
    )
      return;
    input.current.focus();
  }, [visibleState.suggestions, visibleState.expanded, visibleState.phoneSheet]);
  useEffect(() => {
    if (!keyboardShortcut) return;
    const document = input.current?.ownerDocument;
    if (!document) return;
    const shortcut = (event: KeyboardEvent) => {
      const field = input.current;
      const entry = state.expanded || !window.matchMedia(compactSearch).matches ? field : trigger.current;
      if (composing || !field || !entry || !canEnterHeaderSearch(event, field, entry)) return;
      event.preventDefault();
      open();
    };
    const editQuery = (event: Event) => {
      const detail = (event as CustomEvent<HeaderSearchEdit>).detail;
      if (!detail?.source.isConnected || !input.current || input.current.disabled || composing) return;
      event.preventDefault();
      open();
      edit.current = detail;
      editSelection.current = detail.selection;
      setEditError(undefined);
      dispatch({ type: 'query', query: detail.query });
      if (state.expanded && detail.selection && detail.query === state.query) {
        input.current.setSelectionRange(detail.selection.start, detail.selection.end);
        editSelection.current = undefined;
      }
    };
    const editFromFragment = () => {
      const browser = document.defaultView;
      if (!browser || browser.location.hash !== `#${headerSearchEntry}`) return;
      const address = new URL(browser.location.href);
      address.hash = '';
      browser.history.replaceState(browser.history.state, '', address);
      open();
    };
    document.addEventListener('keydown', shortcut);
    if (editEntry) {
      document.addEventListener(headerSearchEditEvent, editQuery);
      document.defaultView?.addEventListener('hashchange', editFromFragment);
      editFromFragment();
    }
    return () => {
      document.removeEventListener('keydown', shortcut);
      document.removeEventListener(headerSearchEditEvent, editQuery);
      document.defaultView?.removeEventListener('hashchange', editFromFragment);
    };
  }, [keyboardShortcut, editEntry, composing, state.expanded, state.query, state.suggestions, presentation]);
  useEffect(() => {
    if (!state.expanded) return;
    const outside = (event: PointerEvent) => {
      if (!form.current?.contains(event.target as Node)) close('outside');
    };
    document.addEventListener('pointerdown', outside);
    return () => document.removeEventListener('pointerdown', outside);
  }, [state.expanded]);
  useEffect(() => {
    if (!state.expanded || presentation === 'sheet') return;
    const compact = window.matchMedia(compactSearch);
    const sync = () => dispatch({ type: compact.matches ? 'open-phone' : 'focus' });
    compact.addEventListener('change', sync);
    return () => compact.removeEventListener('change', sync);
  }, [state.expanded, presentation]);
  useEffect(() => {
    if (!state.phoneSheet) return;
    const previous = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const viewport = window.visualViewport;
    const panel = form.current;
    // Mobile keyboards can shrink the visual viewport without changing dvh.
    const fit = () => {
      if (!viewport || !panel) return;
      panel.style.height = `${viewport.height}px`;
      panel.style.top = `${viewport.offsetTop}px`;
    };
    fit();
    viewport?.addEventListener('resize', fit);
    viewport?.addEventListener('scroll', fit);
    return () => {
      document.body.style.overflow = previous;
      viewport?.removeEventListener('resize', fit);
      viewport?.removeEventListener('scroll', fit);
      panel?.style.removeProperty('height');
      panel?.style.removeProperty('top');
    };
  }, [state.phoneSheet]);
  useEffect(() => {
    const discard = () => close('outside');
    const hidden = () => {
      if (document.hidden) discard();
    };
    window.addEventListener('pagehide', discard);
    document.addEventListener('visibilitychange', hidden);
    return () => {
      window.removeEventListener('pagehide', discard);
      document.removeEventListener('visibilitychange', hidden);
    };
  }, []);
  const visit = (href: string) => {
    close('outside');
    if (onNavigate) onNavigate(href);
    else window.location.assign(href);
  };
  const searchLanguages = (scope?: SearchScope) => {
    const action = headerSearchAction(locale, scope);
    const context = headerSearchFields(searchFields, scope, action);
    const selected = context.flatMap(([key, value]) => (key === 'language' ? [value] : []));
    return selected.length ? selected : undefined;
  };
  const submitQuery = (query: string, scope: SearchScope | undefined, resumed?: RecentEntry, shorthand = false) => {
    const action = headerSearchAction(locale, scope);
    if (!action || (!query.trim() && !scope)) return;
    if (!scope && !isWithinGlobalSearchQueryLimit(query)) {
      setQueryLimitError(true);
      return;
    }
    setQueryLimitError(false);
    const syntax = resumed?.syntax ?? (shorthand ? 'advanced' : undefined);
    history?.remember(query, scope, resumed ? resumed.languages : searchLanguages(scope), syntax);
    const url = new URL(action, window.location.origin);
    url.searchParams.delete('q');
    url.searchParams.delete('cursor');
    // Follow the same native GET context as the mounted form. Native routes revalidate remembered scopes.
    const context = headerSearchFields(resumed ? undefined : fields, scope, action);
    if (context.some(([key]) => key === 'filter')) url.searchParams.delete('filter');
    for (const [key, value] of context) url.searchParams.append(key, value);
    url.searchParams.delete('syntax');
    if (shorthand) url.searchParams.set('syntax', 'advanced');
    if (resumed) applyRecentSearch(url.searchParams, query, resumed.languages, resumed.syntax);
    else if (query.trim()) url.searchParams.set('q', query);
    visit(`${url.pathname}${url.search}`);
  };
  const removeSearchScope = () => {
    const current = requestState.scope ?? state.scope;
    request.current?.();
    if (current?.kind === 'Realm' || current?.kind === 'Collection') {
      const action = headerSearchAction(locale);
      if (!action) return;
      const url = new URL(action, window.location.origin);
      for (const [key, value] of headerSearchFields(searchFields, undefined, action))
        url.searchParams.append(key, value);
      if (requestState.query.trim()) url.searchParams.set('q', requestState.query);
      visit(`${url.pathname}${url.search}`);
      return;
    }
    dispatch({ type: 'remove-scope' });
    input.current?.focus();
  };
  return (
    <HeaderSearchView
      id={id}
      keyboardShortcut={keyboardShortcut}
      editEntry={editEntry}
      history={history}
      discovery={discovery}
      loadRealmDiscovery={loadRealmDiscovery}
      onQuery={(query) => submitQuery(query, undefined, undefined, true)}
      onRecent={(entry) => {
        dispatch({ type: 'sync-scope', scope: entry.scope });
        dispatch({ type: 'query', query: entry.query });
        if (headerSearchAction(locale, entry.scope)) submitQuery(entry.query, entry.scope, entry);
        else input.current?.focus();
      }}
      state={visibleState}
      canSelectSuggestion={canSelectSuggestion}
      locale={locale}
      onSyntaxChange={(value) => {
        setEditError(undefined);
        setSyntaxEdit({ route: routeSyntax, value });
      }}
      queryLimitError={queryLimitError}
      editError={editError}
      fields={suggestionFields}
      region={requestState.scope ? null : region}
      inputRef={input}
      formRef={form}
      triggerRef={trigger}
      suggestionRatio={suggestionRatio}
      onOpen={open}
      onClose={() => close('escape', true)}
      onRemoveScope={removeSearchScope}
      onSuggestion={(href) => {
        if (!canSelectSuggestion()) return;
        if (!advanced && (requestState.scope || isWithinGlobalSearchQueryLimit(requestState.query)))
          history?.remember(requestState.query, requestState.scope, searchLanguages(requestState.scope));
        visit(href);
      }}
      onActive={(index) => {
        if (canSelectSuggestion()) dispatch({ type: 'active', index });
      }}
      {...(sessionMatches ? { onRetry: requestRetry } : {})}
      onFilters={(href) => {
        if (href) return visit(href);
        close('outside');
        region?.open();
      }}
      inputProps={{
        onFocus: () => {
          if (!state.expanded && !returningFocus.current) open();
        },
        onClick: () => {
          if (!state.expanded) open();
        },
        onChange: (event) => {
          setEditError(undefined);
          request.current?.();
          if (!state.expanded) open();
          const query = event.currentTarget.value;
          dispatch({ type: 'query', query });
          if (requestState.scope || isWithinGlobalSearchQueryLimit(query)) setQueryLimitError(false);
        },
        onCompositionStart: () => {
          request.current?.();
          dispatch({ type: 'invalidate' });
          setComposing(true);
        },
        onCompositionEnd: (event) => {
          const query = event.currentTarget.value;
          dispatch({ type: 'query', query });
          if (requestState.scope || isWithinGlobalSearchQueryLimit(query)) setQueryLimitError(false);
          setComposing(false);
        },
        onKeyDown: (event) => {
          if (event.defaultPrevented || composing || event.nativeEvent.isComposing || event.nativeEvent.keyCode === 229)
            return;
          if ((event.key === 'ArrowDown' || event.key === 'ArrowUp') && !state.expanded) {
            event.preventDefault();
            open();
            return;
          }
          if (removesHeaderScope(event.key, requestState.query, requestState.scope)) {
            event.preventDefault();
            removeSearchScope();
          }
          const subjects = canSelectSuggestion() ? (visibleState.result?.subjects ?? []) : [];
          const next = nextSuggestion(event.key, visibleState.activeIndex, subjects.length);
          if (next !== undefined && state.expanded) {
            event.preventDefault();
            dispatch({ type: 'active', index: next });
            document.getElementById(`${id}-option-${next}`)?.scrollIntoView({ block: 'nearest' });
          }
          if (
            event.key === 'Enter' &&
            state.expanded &&
            visibleState.activeIndex >= 0 &&
            subjects[visibleState.activeIndex]
          ) {
            event.preventDefault();
            const hit = subjects[visibleState.activeIndex]!;
            if (!advanced && (requestState.scope || isWithinGlobalSearchQueryLimit(requestState.query)))
              history?.remember(requestState.query, requestState.scope, searchLanguages(requestState.scope));
            visit(subjectHref({ id: hit.id, label: localizedLabel(hit.labels, locale).text }, locale).href);
          }
        },
      }}
      formProps={{
        onSubmit: (event) => {
          const { query } = requestState;
          const activeEdit = edit.current;
          const editing = activeEdit?.source.isConnected && activeEdit.apply;
          if (!composing && !advanced && !editing && !requestState.scope && !isWithinGlobalSearchQueryLimit(query)) {
            event.preventDefault();
            setQueryLimitError(true);
            return;
          }
          if (!composing && query && (advanced || editing || (!requestState.scope && query.trim()))) {
            const diagnostic = diagnoseText(query, advanced ? 'advanced' : 'literal');
            if (diagnostic) {
              event.preventDefault();
              const options = { locale: locale as never };
              setEditError(
                `${queryTextDiagnosis(diagnostic, options)} ${m.search_text_position({ position: diagnostic.codePointStart + 1 }, options)}`,
              );
              input.current?.focus();
              input.current?.setSelectionRange(diagnostic.start, diagnostic.end);
              return;
            }
          }
          if (!composing && editing) {
            event.preventDefault();
            close('outside');
            editing(query, advanced ? 'advanced' : undefined);
            return;
          }
          const action = headerSearchAction(locale, requestState.scope);
          if (composing || !action || (!requestState.query.trim() && !requestState.scope)) {
            event.preventDefault();
            return;
          }
          setQueryLimitError(false);
          history?.remember(
            requestState.query,
            requestState.scope,
            searchLanguages(requestState.scope),
            advanced ? 'advanced' : undefined,
          );
          if (!onNavigate) return;
          event.preventDefault();
          const url = new URL(action, window.location.origin);
          url.search = new URLSearchParams(new FormData(event.currentTarget) as never).toString();
          if (requestState.query.trim()) url.searchParams.set('q', requestState.query);
          else url.searchParams.delete('q');
          visit(`${url.pathname}${url.search}`);
        },
        onBlur: (event) => {
          if (!state.phoneSheet && !event.currentTarget.contains(event.relatedTarget as Node | null)) close('outside');
        },
        onKeyDown: (event) => {
          if (event.defaultPrevented || composing || event.nativeEvent.isComposing || event.nativeEvent.keyCode === 229)
            return;
          if (event.key === 'Escape') {
            event.preventDefault();
            event.stopPropagation();
            close('escape', true);
          }
          if (event.key === 'Tab' && state.phoneSheet) {
            const controls = Array.from(
              form.current?.querySelectorAll<HTMLElement>('input:not([type="hidden"]),a[href],button:not(:disabled)') ??
                [],
            ).filter((control) => control.tabIndex >= 0 && control.getClientRects().length > 0);
            const first = controls[0],
              last = controls.at(-1);
            if (event.shiftKey && document.activeElement === first) {
              event.preventDefault();
              last?.focus();
            } else if (!event.shiftKey && document.activeElement === last) {
              event.preventDefault();
              first?.focus();
            }
          }
        },
      }}
    />
  );
}

function ConnectedHeaderSearch(props: HeaderSearchProps) {
  const history = useRecentSearches();
  return <HeaderSearchController {...props} history={history} />;
}
export function HeaderSearch(props: HeaderSearchProps) {
  return props.history ? <HeaderSearchController {...props} /> : <ConnectedHeaderSearch {...props} />;
}

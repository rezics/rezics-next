import { takeNativeComposition } from './native-entry';
import { useRecentSearches } from '../recent';
import { Cover, coverRatio, type CoverRatio } from '@rezics/ui/cover';
import { FilterButton } from '@rezics/ui/filter-panel';
import { Button, buttonVariants } from '@rezics/ui/shadcn/button';
import { InputGroup, InputGroupAddon, InputGroupInput } from '@rezics/ui/shadcn/input-group';
import { Kbd } from '@rezics/ui/shadcn/kbd';
import { cn } from '@rezics/ui/utils';
import { ArrowLeft, ArrowLeftRight, ArrowUp, FileText, Globe, Plus, Search, SlidersHorizontal, X } from 'lucide-react';
import {
  Activity,
  lazy,
  Suspense,
  useEffect,
  useEffectEvent,
  useId,
  useImperativeHandle,
  useLayoutEffect,
  useMemo,
  useReducer,
  useRef,
  useState,
  type ComponentProps,
  type ReactNode,
  type RefObject,
} from 'react';
import { m } from '../../paraglide/messages.js';
import { locales } from '../../paraglide/runtime.js';
import { useLocalProductPath } from '../../shell/path-link';
import { recentHistoryDestination } from '../recent-replay';
import { coverSrc } from '../../media/cover-src';
import { coverOf, coverSubject } from '../../media/summary';
import { subjectHref } from '../../subject/subject-href';
import { localizedLabel, SubjectMeta } from '../results';
import { hitCalendarDate } from '../release-search-date';
import type { SuggestionResult } from './suggestion-page';
import { headerSearchAction, isLocalHeaderSearchHref, removesSearchChip } from './authority';
import {
  isSearchResourceScope,
  parseSearchResourceScope,
  removeSearchResourceScope,
  searchFilterWithScope,
  searchResourceScopeAction,
  type SearchResourceScope,
} from '../advanced-scope';
import { collectionBlocksApply, withoutRetiredScopeFacets } from '../search-scope-restart';
import {
  PageFilterOutlet,
  useHeaderSearchFilterRegion,
  useShowCommittedQuery,
  useSearchComposer,
  type HeaderSearchFilterRegion,
  type SearchEditor,
} from './filter-region';
import { ScopeAvatar, ScopeChip, SearchChip } from './scope-chip';
import {
  headerSearchScopeKey,
  initialHeaderSearchState,
  reduceHeaderSearchState,
  type HeaderSearchState,
} from './state';
import {
  HEADER_SUGGESTION_LIMIT,
  admittedSuggestionType,
  loadGlobalHeaderSuggestions,
  loadScopedHeaderSuggestions,
  type HeaderSuggestionLoader,
} from './suggestions';
import type { RecentPanel as RecentPanelView } from '../recent-panel';
import type { SearchRealmDiscoveryLoader } from '../realm-discovery-section';
import { applyRecentSearch, type RecentEntry, type RecentHistory } from '../recent-history';
import { nextSuggestion, startTypeahead } from '../typeahead';
import { validSuggestionText } from '../contracts/suggestion-prefix';
import type { HeaderSearchPage, ListSearch, SearchLookup, SearchScope } from './types';
import { diagnoseText, type TextDiagnostic } from '../../../../../packages/search-text/src/index.ts';
import { queryTextDiagnosis } from '../query-text-recovery';
import { usesQueryTextOperators } from '../query-text-operators';
import { useSearchOperatorPreference } from '../operator-preference';
import { canEnterHeaderSearch } from './keyboard';
import { isWithinGlobalSearchQueryLimit } from '../query-text-limit';
import type { BrowserSession } from '../../session/browser-state';
import { headerSearchSessionKey } from './session-key';
import { SearchProgress, preparationDelay } from '../search-window/progress';
import { useRetryWait } from '@rezics/ui/hooks/use-retry-wait';
import { discoverySearchHref, searchFormFields, searchUrlIntake } from '../search-params';
import { parseSearch } from '../../router-search';
import { isGeneralSearchPath } from '../search-address';

const DraftFilters = lazy(() => import('./draft-filters'));

const compactSearch = '(max-width: 1023px)';
const retryableSuggestions = ['error', 'unavailable', 'preparing', 'restart'];
const RecentPanel = lazy<typeof RecentPanelView>(() =>
  import('../recent-panel').then(
    ({ RecentPanel }) => ({ default: RecentPanel }),
    () => ({
      default: function RecentPanelUnavailable({ expanded, language }) {
        return expanded ? (
          <p role="status" className="px-4 py-5 text-sm text-muted-foreground">
            {m.search_suggestions_unavailable({}, { locale: language as never })}
          </p>
        ) : null;
      },
    }),
  ),
);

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
  draftKey: string | undefined;
  locale: string;
  query: string;
  scopeKey: string;
  fieldsKey: string;
  loader: HeaderSuggestionLoader | undefined;
};

function compactScopeName(name: string) {
  if (name.length <= 32) return name;
  const parts = Array.from(new Intl.Segmenter().segment(name), ({ segment }) => segment);
  return parts.length <= 32 ? name : parts.slice(0, 19).join('') + '…' + parts.slice(-12).join('');
}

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
  const actionFields = action
    ? [...new URL(action, 'https://rezics.invalid').searchParams].filter(([key]) => key !== 'q' && key !== 'cursor')
    : [];
  const actionFilters = actionFields.filter(([key]) => key === 'filter');
  const nextScope = resourceScope(scope);
  const previousScope =
    (currentFilters.length === 1 ? parseSearchResourceScope(currentFilters[0]![1]).scope : undefined) ??
    (scope && actionFilters.length === 1 ? parseSearchResourceScope(actionFilters[0]![1]).scope : undefined) ??
    nextScope;
  const other = withoutRetiredScopeFacets(
    carried.filter(([key]) => key !== 'filter'),
    previousScope,
    scope && !nextScope ? previousScope : nextScope,
  );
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
  const scopedFilter =
    filter && parseSearchResourceScope(filter).invalidInput ? filter : searchFilterWithScope(filter, nextScope);
  return [...other, ...defaultFields, ...(scopedFilter ? [['filter', scopedFilter] as [string, string]] : [])];
}

function sameHeaderSuggestionOwner(a: HeaderSuggestionOwner | null, b: HeaderSuggestionOwner): boolean {
  return Boolean(
    a &&
    a.sessionKey === b.sessionKey &&
    a.draftKey === b.draftKey &&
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
  loadRealmDiscovery?: SearchRealmDiscoveryLoader | undefined;
  scope?: SearchScope | undefined;
  list?: ListSearch | undefined;
  lookups?: readonly SearchLookup[] | undefined;
  initialQuery?: string;
  fields?: readonly [string, string][] | undefined;
  /** Identity of a new route draft, including a browser-history replacement. */
  draftKey?: string;
  /** A query already committed to the results route can be restarted directly when its native scope is removed. */
  committed?: boolean;
  pages?: readonly HeaderSearchPage[] | undefined;
  isCurrentPreset?: (() => boolean) | undefined;
  loadSuggestions?: HeaderSuggestionLoader;
  /** Only supply this for an existing suggestion operation that enforces the current scope. */
  loadScopedSuggestions?: HeaderSuggestionLoader;
  onNavigate?(href: string, scope?: SearchScope): void;
  onFollowSuggestion?(href: string, query: string, quickType?: string): void;
  standalone?: boolean;
  /** Resolve a member's list presentation only when supplied by the read. Otherwise use its own type. */
  suggestionRatio?: ((suggestion: SuggestionResult['subjects'][number]) => CoverRatio | undefined) | undefined;
  /** Reserved named empty action slot. No action is rendered. */
  slots?: { ask?: null };
  /** A measured Zone slot can fit the scoped input even on a phone. Opening still uses the phone sheet. */
  presentation?: 'responsive' | 'field' | 'icon' | 'sheet';
  /** Show the server-rendered GET field while the shell is starting, including on a phone. */
  nativeEntry?: boolean;
  /** Opt in only for the default ShellSearch owner; isolated instances never claim the document shortcut. */
  keyboardShortcut?: boolean;
};

function hasSearchDraft(query: string, scope: SearchScope | undefined, fields: readonly [string, string][]) {
  return Boolean(query.trim() || scope || fields.some(([key]) => key !== 'syntax'));
}

function headerDraftHref(action: string, query: string, fields: readonly [string, string][]) {
  const target = new URL(action, 'https://rezics.invalid');
  const params = new URLSearchParams([...fields]);
  if (query.trim()) params.set('q', query);
  return `${target.pathname}${params.size ? `?${params}` : ''}`;
}

/** Local suggestions come from the active route's admitted links and retain real local anchor destinations. */
function matchingHeaderSearchPages(pages: readonly HeaderSearchPage[], query: string, locale: string) {
  const term = query.trim().toLocaleLowerCase(locale);
  const matches: HeaderSearchPage[] = [];
  const seen = new Set<string>();
  for (const page of pages) {
    if (!isLocalHeaderSearchHref(page.href) || seen.has(page.href)) continue;
    if (!page.label.toLocaleLowerCase(locale).includes(term)) continue;
    seen.add(page.href);
    matches.push(page);
    if (matches.length === HEADER_SUGGESTION_LIMIT) break;
  }
  return matches;
}

type SearchChoice = { id: string; label: string; pressed?: boolean; select(): void };

type ViewProps = Pick<
  HeaderSearchProps,
  'locale' | 'fields' | 'suggestionRatio' | 'history' | 'loadRealmDiscovery' | 'keyboardShortcut' | 'nativeEntry'
> & {
  id: string;
  list?: ListSearch | undefined;
  onClear?(): void;
  conditions?: SearchChoice[];
  choices?: SearchChoice[];
  recentScopes?: SearchChoice[];
  directSearch?: boolean;
  switchScope?: (Pick<SearchChoice, 'label' | 'select'> & { scope?: SearchScope; resume?: boolean }) | undefined;
  editingRealmDraft?: boolean;
  hideFilters?: boolean;
  state: HeaderSearchState;
  region: HeaderSearchFilterRegion | null;
  inputRef?: RefObject<HTMLInputElement | null>;
  formRef?: RefObject<HTMLFormElement | null>;
  inputProps?: ComponentProps<'input'>;
  formProps?: ComponentProps<'form'>;
  panelRef?: RefObject<HTMLDivElement | null>;
  editing?: boolean;
  onPanelKeyDown?: ComponentProps<'div'>['onKeyDown'];
  filters?: ReactNode;
  showSuggestions?: boolean;
  onOpen?(): void;
  onClose?(): void;
  onRemoveScope?(): void;
  onFilters?(): void;
  onSuggestion?(href: string, suggestion: SuggestionResult['subjects'][number]): void;
  canSelectSuggestion?(): boolean;
  pages?: readonly HeaderSearchPage[];
  hasLocalPages?: boolean;
  onPage?(href: string): void;
  canSelectPage?(): boolean;
  onActive?(index: number): void;
  onRetry?(activation?: { keyboard: boolean }): void;
  onRecent?(entry: RecentEntry): void;
  onQuery?(query: string): void;
  queryLimitError?: boolean;
  syntaxError?: TextDiagnostic | undefined;
  usesSearchQueryLimit?: boolean;
  iconTrigger?: boolean;
  inlineField?: boolean;
  triggerRef?: RefObject<HTMLButtonElement | null>;
  recent?: React.ReactNode;
};

/** The real single-input presenter, also rendered by the stack-free regression. */
export function HeaderSearchView({
  id,
  list,
  onClear,
  conditions = [],
  choices = [],
  recentScopes = [],
  directSearch,
  switchScope,
  editingRealmDraft,
  hideFilters,
  state,
  locale,
  fields = [],
  region,
  inputRef,
  formRef,
  inputProps,
  formProps,
  panelRef,
  editing = false,
  onPanelKeyDown,
  filters,
  showSuggestions = true,
  onOpen,
  onClose,
  onRemoveScope = () => undefined,
  onFilters,
  onSuggestion,
  canSelectSuggestion,
  pages = [],
  hasLocalPages = false,
  onPage,
  canSelectPage,
  onActive,
  onRetry,
  suggestionRatio,
  triggerRef,
  recent,
  history,
  loadRealmDiscovery,
  onRecent,
  onQuery,
  queryLimitError = false,
  syntaxError,
  usesSearchQueryLimit,
  iconTrigger = false,
  inlineField = false,
  nativeEntry = false,
  keyboardShortcut = false,
}: ViewProps) {
  const { phoneSheet, scope, query, suggestions, result, activeIndex } = state;
  const editorOpen = editing && !!filters;
  const expanded = state.expanded || editorOpen;
  const plainList = Boolean(list && !list.subjects);
  const modal = (phoneSheet && !plainList) || editorOpen;
  const compactList = plainList && phoneSheet;
  const anchored = !modal && (!iconTrigger || compactList);
  const motion = useRef<HTMLDivElement>(null);
  const [retainDetails, setRetainDetails] = useState(false);
  const detailsClosing = anchored && !expanded && retainDetails;
  const detailsPresent = expanded || detailsClosing;
  useLayoutEffect(() => {
    if (anchored && expanded) {
      setRetainDetails(true);
      return;
    }
    if (!retainDetails) return;
    const animation = anchored ? motion.current?.getAnimations?.()[0] : undefined;
    if (!animation) {
      setRetainDetails(false);
      return;
    }
    let retired = false;
    const finish = () => {
      if (!retired) setRetainDetails(false);
    };
    void animation.finished.then(finish, finish);
    return () => {
      retired = true;
    };
  }, [anchored, expanded, retainDetails]);
  const retryable = onRetry !== undefined && retryableSuggestions.includes(suggestions);
  const checking =
    suggestions === 'preparing' && state.retryAt !== undefined && scope?.kind !== 'Collection' && onRetry;
  const retryWaiting = useRetryWait(retryable && !checking ? state.retryAt : undefined);
  const action = list ? undefined : headerSearchAction(locale, scope);
  const results = expanded ? list?.results : undefined;
  const listName = list?.scopeLabel ?? list?.label;
  const listHint = plainList && list?.scopeLabel && !list.pattern && !list.disabled ? list.label : undefined;
  const clearLabel = list?.clearLabel ?? m.header_search_clear({}, { locale: locale as never });
  const retained = headerSearchFields(fields, scope, action);
  const target = action ? new URL(action, 'https://rezics.invalid') : undefined;
  // Enter can submit the retained order directly, including before the filter editor mounts.
  const scoped = retained.some(([key]) => key === 'filter')
    ? searchUrlIntake({}, new URLSearchParams(retained).toString())
    : undefined;
  const blockedOrder =
    !!target &&
    isGeneralSearchPath(target.pathname) &&
    scoped?.kind === 'ready' &&
    collectionBlocksApply(scoped.request);
  const operatorExpression =
    usesQueryTextOperators(query) && retained.some(([key, value]) => key === 'syntax' && value === 'advanced');
  const suggestionsOpen = expanded && showSuggestions;
  const suggestionsPresented = detailsPresent && showSuggestions && !operatorExpression;
  const catalogue = Boolean(list?.catalogue || region?.catalogue);
  const canClear = catalogue ? Boolean(query) : Boolean(list && (query || list.query));
  const showRecent =
    !list && !catalogue && !query.trim() && !region?.activeCount && !choices.some((choice) => choice.pressed);
  const messageOptions = { locale: locale as never };
  const filterProps = {
    disabled: !region && !editorOpen,
    onClick: onFilters,
    'aria-expanded': editorOpen || region?.expanded,
    'aria-controls': editorOpen ? 'header-search-filter-form' : region?.expanded ? region.controls : undefined,
    'aria-describedby': !editorOpen && region?.pendingLabel ? `${id}-pending-filters` : undefined,
    ...(!region ? { title: m.header_search_filters_unavailable({}, messageOptions) } : {}),
  };
  const filterControl = !hideFilters && (
    <>
      {editorOpen || editingRealmDraft ? (
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="ui-touch-target h-auto min-h-9 max-w-full shrink whitespace-normal wrap-anywhere"
          {...filterProps}
        >
          <SlidersHorizontal aria-hidden />
          {editorOpen ? m.search_close_filters({}, messageOptions) : m.search_edit_criteria({}, messageOptions)}
        </Button>
      ) : (
        <FilterButton
          label={m.search_filters({}, messageOptions)}
          count={region?.activeCount ? region.activeCount.toLocaleString(locale) : undefined}
          {...filterProps}
        />
      )}
      {!editorOpen && region?.pendingLabel && (
        <span id={`${id}-pending-filters`} className="text-sm text-muted-foreground">
          {region.pendingLabel}
        </span>
      )}
    </>
  );
  const summary = !editorOpen && !hideFilters ? region?.summary : undefined;
  const catalogueName = list?.catalogue ? listName : region?.catalogueLabel;
  const catalogueHint =
    !editorOpen && catalogueName && m.header_search_in_scope({ scope: catalogueName }, messageOptions);
  const searchPrompt = region?.catalogue
    ? (!detailsPresent && (region.cataloguePlaceholder || catalogueHint)) || m.search_placeholder({}, messageOptions)
    : m.header_search_global({}, messageOptions);
  const subjects =
    suggestions === 'ready' ? (result?.subjects ?? []).slice(0, HEADER_SUGGESTION_LIMIT - pages.length) : [];
  const triggerScope = listName ?? scope?.name;
  const triggerLabel = triggerScope
    ? query
      ? `${triggerScope} · ${query}`
      : m.header_search_in_scope({ scope: triggerScope }, messageOptions)
    : query || searchPrompt;
  const shortcutLabel = 'Ctrl/⌘ K';
  const namedSubmit = Boolean(!catalogue && directSearch && query.trim() && !list && action);
  const catalogueSubmit = catalogue && !phoneSheet;
  const inputSubmit = !namedSubmit && (catalogue || modal || inlineField);
  const inlineFilters =
    modal && !editorOpen && !editingRealmDraft && !region?.pendingLabel && !scope && !list && !conditions.length;
  const submit = !editorOpen && expanded && (
    <Button
      type="submit"
      size={namedSubmit ? 'default' : catalogueSubmit ? 'sm' : 'icon-sm'}
      className={cn(
        'ui-touch-target shrink-0',
        catalogue && 'max-w-1/3',
        namedSubmit
          ? cn(
              'h-auto min-h-9 max-w-full whitespace-normal wrap-anywhere text-start',
              scope ? 'w-full justify-start lg:w-auto' : 'ms-auto',
            )
          : inputSubmit
            ? 'me-1'
            : 'ms-auto',
      )}
      disabled={
        list
          ? list.disabled || results?.readOnly || results?.invalid || (!list.catalogue && !query.trim() && !list.query)
          : blockedOrder || !action || !hasSearchDraft(query, scope, retained)
      }
      aria-label={
        namedSubmit && scope
          ? m.header_search_in_scope({ scope: scope.name }, messageOptions)
          : m.search_submit({}, messageOptions)
      }
    >
      {namedSubmit ? (
        <>
          <Search aria-hidden="true" />
          <span className="line-clamp-2 min-w-0">
            {scope
              ? m.header_search_in_scope({ scope: compactScopeName(scope.name) }, messageOptions)
              : m.search_submit({}, messageOptions)}
          </span>
        </>
      ) : catalogueSubmit ? (
        <span className="truncate">{m.search_submit({}, messageOptions)}</span>
      ) : (
        <ArrowUp aria-hidden="true" />
      )}
    </Button>
  );
  const byteLimit = usesSearchQueryLimit ?? !scope;
  const showQueryLimitError = expanded && byteLimit && queryLimitError;
  const status =
    !action && !list?.subjects
      ? hasLocalPages
        ? pages.length
          ? ''
          : m.zone_search_no_pages({}, messageOptions)
        : m.header_search_scope_unavailable({}, messageOptions)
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
  const linkProperties = (
    href: string,
    canSelect: (() => boolean) | undefined,
    select: ((href: string) => void) | undefined,
  ): Pick<ComponentProps<'a'>, 'href' | 'tabIndex' | 'onPointerDown' | 'onClick' | 'onAuxClick' | 'onContextMenu'> => ({
    href,
    tabIndex: -1,
    onPointerDown(event) {
      if (canSelect && !canSelect()) {
        event.preventDefault();
        return;
      }
      if (event.button === 0 && !event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey)
        event.preventDefault();
    },
    onClick(event) {
      if (canSelect && !canSelect()) {
        event.preventDefault();
        return;
      }
      if (select && !event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey && event.button === 0) {
        event.preventDefault();
        select(href);
      }
    },
    onAuxClick(event) {
      if (canSelect && !canSelect()) event.preventDefault();
    },
    onContextMenu(event) {
      if (canSelect && !canSelect()) event.preventDefault();
    },
  });
  return (
    <div
      data-header-search
      data-list-search={list ? '' : undefined}
      data-expanded={expanded}
      role={modal ? 'dialog' : undefined}
      aria-modal={modal || undefined}
      aria-label={modal ? m.search_label({}, messageOptions) : undefined}
      data-search-panel-closing={detailsClosing || undefined}
      className="ui-touch-target relative flex min-h-10 w-full min-w-0 items-center justify-center"
      onKeyDown={onPanelKeyDown}
    >
      {keyboardShortcut && !list && !inlineField && (
        <span id={`${id}-keyboard-help`} className="sr-only">
          {m.header_search_keyboard_help({}, messageOptions)}
        </span>
      )}
      <div
        className={cn(
          'header-search-entry',
          iconTrigger
            ? 'contents'
            : '@container/search-trigger grid w-full min-w-0 grid-cols-[auto_minmax(0,1fr)_auto] items-center lg:hidden',
          (expanded || nativeEntry || inlineField) && 'hidden',
        )}
      >
        <button
          ref={triggerRef}
          type="button"
          onClick={onOpen}
          aria-label={iconTrigger ? triggerLabel : undefined}
          aria-expanded={expanded}
          aria-controls={`${id}-form`}
          aria-keyshortcuts={keyboardShortcut ? 'Control+k Meta+k' : undefined}
          aria-describedby={keyboardShortcut && !list && !inlineField ? `${id}-keyboard-help` : undefined}
          title={keyboardShortcut && !inlineField ? m.header_search_keyboard_help({}, messageOptions) : undefined}
          className={cn(
            'header-search-trigger ui-touch-target',
            iconTrigger
              ? buttonVariants({ variant: 'ghost', size: 'icon' })
              : cn(
                  buttonVariants({ variant: 'outline' }),
                  'col-span-full row-start-1 grid w-full min-w-0 grid-cols-subgrid text-start text-muted-foreground',
                ),
            'transition-none',
          )}
        >
          <Search aria-hidden="true" className="shrink-0 text-muted-foreground" />
          {!iconTrigger &&
            (scope && query ? (
              <span className="flex min-w-0 flex-1 items-center">
                <bdi className="max-w-[70%] shrink-0 truncate font-medium text-foreground">{scope.name}</bdi>
                <span className="shrink-0 whitespace-pre"> · </span>
                <bdi className="min-w-0 truncate">{query}</bdi>
              </span>
            ) : (
              <span className="truncate">{triggerLabel}</span>
            ))}
        </button>
        {!iconTrigger && keyboardShortcut && (
          <Kbd
            aria-hidden="true"
            className="col-start-3 row-start-1 me-3 hidden text-foreground @min-[22rem]/search-trigger:inline-flex"
          >
            {shortcutLabel}
          </Kbd>
        )}
      </div>
      <div
        className={
          editorOpen ? 'fixed inset-0 z-50 flex h-dvh justify-center bg-black/25 lg:items-start lg:p-5' : 'contents'
        }
        data-search-advanced-panel={editorOpen || undefined}
        onPointerDown={
          editorOpen
            ? (event) => {
                if (event.target === event.currentTarget) onClose?.();
              }
            : undefined
        }
        ref={panelRef}
      >
        <div
          className={
            editorOpen
              ? 'flex min-h-0 w-full min-w-0 flex-col overflow-x-hidden overflow-y-auto overscroll-contain bg-background text-foreground lg:max-h-[calc(100dvh-2.5rem)] lg:max-w-3xl lg:overflow-hidden lg:rounded-xl lg:shadow-xl lg:ring-1 lg:ring-foreground/10'
              : 'contents'
          }
        >
          <form
            {...formProps}
            onSubmit={blockedOrder ? (event) => event.preventDefault() : formProps?.onSubmit}
            ref={formRef}
            id={`${id}-form`}
            role="search"
            aria-label={list?.label ?? m.search_label({}, messageOptions)}
            method="get"
            action={target?.pathname}
            data-phone-sheet={phoneSheet && !plainList}
            className={cn(
              'header-search-surface min-w-0 text-foreground',
              editorOpen
                ? 'shrink-0 px-2 pt-[max(.5rem,env(safe-area-inset-top))] lg:px-4'
                : expanded && !anchored
                  ? cn(
                      'fixed inset-0 z-50 flex h-dvh flex-col overflow-x-hidden overflow-y-auto overscroll-contain bg-background p-3 pt-[max(.75rem,env(safe-area-inset-top))] pb-[max(.75rem,env(safe-area-inset-bottom))] ps-[max(.75rem,env(safe-area-inset-left))] pe-[max(.75rem,env(safe-area-inset-right))]',
                      !phoneSheet &&
                        'lg:absolute lg:inset-auto lg:end-0 lg:top-0.5 lg:h-auto lg:w-[min(38rem,80vw)] lg:overflow-visible lg:bg-transparent lg:p-0 lg:pointer-coarse:top-0',
                    )
                  : cn(
                      'ui-touch-target relative h-9 w-full',
                      !nativeEntry && !inlineField && !compactList && 'hidden',
                      anchored && 'lg:block',
                      detailsPresent && 'z-50',
                    ),
            )}
          >
            {retained.map(([name, value], index) => (
              <input key={`${name}-${index}`} type="hidden" name={name} value={value} />
            ))}
            {/* The form reserves one line. Only its shared border and contents grow below that line. */}
            <InputGroup
              data-search-composer
              className={cn(
                modal ? 'contents' : 'h-auto flex-col items-stretch',
                anchored &&
                  (compactList
                    ? 'fixed inset-x-2 top-[max(.25rem,env(safe-area-inset-top))] w-auto'
                    : 'absolute inset-x-0 top-0'),
                detailsPresent ? 'rounded-2xl bg-popover text-popover-foreground shadow-md' : 'rounded-full',
              )}
            >
              {/* Count the frame's two border pixels inside the control height, even on touch. */}
              <div
                className={cn(
                  'ui-touch-target flex min-h-9 min-w-0 shrink-0 items-center',
                  !modal && '-my-px',
                  expanded && (conditions.length > 0 || (modal && (scope || list))) && 'flex-wrap gap-y-1',
                )}
              >
                {(modal || results) && (
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    onClick={onClose}
                    aria-label={m.header_search_close({}, messageOptions)}
                    className="ui-touch-target"
                  >
                    <ArrowLeft aria-hidden="true" />
                  </Button>
                )}
                {editorOpen && scope && (
                  <span
                    className="max-w-[40%] truncate rounded-full bg-secondary px-2 py-1 text-xs text-secondary-foreground"
                    title={scope.name}
                  >
                    {scope.name}
                  </span>
                )}
                {!editorOpen && (!modal || scope || list || conditions.length > 0) && (
                  <InputGroupAddon
                    className={cn(
                      'order-none min-w-0 justify-start gap-1 py-0',
                      (modal || list) && 'ps-1',
                      !expanded && (list?.subjects && !query ? 'max-w-[65%]' : 'max-w-[58%]'),
                      !expanded && list && 'max-lg:[&>span~span]:hidden',
                      expanded && 'max-w-full flex-wrap',
                      modal && (conditions.length > 0 || scope || list) && 'w-[calc(100%-3rem)] lg:w-auto',
                    )}
                  >
                    {!modal && (!list || list.catalogue || (listHint && !expanded)) && (
                      <Search
                        aria-hidden="true"
                        className={cn('size-4 shrink-0', list?.compactPlaceholder && query && 'max-sm:hidden')}
                      />
                    )}
                    {scope && <ScopeChip scope={scope} locale={locale} onRemove={onRemoveScope} />}
                    {listName && !list?.catalogue && (
                      <SearchChip
                        label={listName}
                        disabled={list?.disabled}
                        removeLabel={m.header_search_remove_scope({ scope: listName }, messageOptions)}
                        onRemove={onRemoveScope}
                      />
                    )}
                    {(expanded ? conditions : conditions.slice(0, 1)).map(({ id, label, select }) => (
                      <SearchChip
                        key={id}
                        label={label}
                        disabled={list?.disabled}
                        removeLabel={m.search_empty_remove_facet({ value: label }, messageOptions)}
                        onRemove={select}
                      />
                    ))}
                  </InputGroupAddon>
                )}
                <InputGroupInput
                  {...inputProps}
                  ref={inputRef}
                  name={action ? 'q' : undefined}
                  data-native-search={nativeEntry || undefined}
                  type={plainList ? 'search' : 'text'}
                  disabled={list?.disabled}
                  readOnly={list?.results?.readOnly}
                  spellCheck={list?.spellCheck}
                  pattern={list?.pattern}
                  autoCapitalize={list?.spellCheck === false ? 'none' : undefined}
                  role={plainList || operatorExpression ? 'searchbox' : 'combobox'}
                  aria-label={list?.label ?? m.search_label({}, messageOptions)}
                  aria-autocomplete={plainList ? undefined : operatorExpression ? 'none' : 'list'}
                  aria-haspopup={plainList || operatorExpression ? undefined : 'listbox'}
                  aria-expanded={plainList || operatorExpression ? undefined : suggestionsOpen}
                  aria-controls={suggestionsOpen && !operatorExpression ? `${id}-suggestions` : undefined}
                  aria-activedescendant={
                    suggestionsOpen &&
                    !operatorExpression &&
                    (pages[activeIndex] || subjects[activeIndex - pages.length])
                      ? `${id}-option-${activeIndex}`
                      : undefined
                  }
                  aria-keyshortcuts={keyboardShortcut ? 'Control+k Meta+k' : undefined}
                  aria-invalid={
                    results?.invalid || showQueryLimitError || (expanded && Boolean(syntaxError)) || undefined
                  }
                  aria-describedby={
                    [
                      keyboardShortcut && !list && !inlineField && `${id}-keyboard-help`,
                      results?.describedBy,
                      expanded && catalogueHint && `${id}-catalogue-hint`,
                      expanded && summary && `${id}-filter-summary`,
                      expanded && !editorOpen && blockedOrder && `${id}-collection-order`,
                      suggestionsOpen && !operatorExpression && status && `${id}-status`,
                      showQueryLimitError && `${id}-query-limit-error`,
                      expanded && syntaxError && `${id}-syntax-error`,
                    ]
                      .filter(Boolean)
                      .join(' ') || undefined
                  }
                  title={
                    list?.label ??
                    (keyboardShortcut && !inlineField ? m.header_search_keyboard_help({}, messageOptions) : undefined)
                  }
                  placeholder={
                    list
                      ? listHint
                        ? (list.compactPlaceholder ?? m.search_placeholder({}, messageOptions))
                        : list.subjects && !expanded
                          ? m.search_submit({}, messageOptions)
                          : (list.placeholder ?? m.search_submit({}, messageOptions))
                      : scope
                        ? m.header_search_in_scope({ scope: scope.name }, messageOptions)
                        : searchPrompt
                  }
                  value={query}
                  autoComplete="off"
                  maxLength={list ? list.maxLength : byteLimit ? undefined : 256}
                  className={cn(
                    'min-w-16 transition-none',
                    !expanded && list && 'min-w-0',
                    list && 'px-1.5 [&::-webkit-search-cancel-button]:hidden',
                  )}
                />
                {canClear && (
                  <Button
                    type="button"
                    size="icon-sm"
                    variant="ghost"
                    disabled={list?.disabled}
                    aria-label={clearLabel}
                    title={clearLabel}
                    onClick={onClear}
                  >
                    <X aria-hidden="true" />
                  </Button>
                )}
                {detailsPresent && inlineFilters && filterControl}
                {inputSubmit && submit}
                {keyboardShortcut && !inlineField && !modal && !(expanded && inputSubmit) && (
                  <InputGroupAddon align="inline-end" aria-hidden="true" className="hidden shrink-0 py-0 lg:flex">
                    <Kbd className="text-foreground">{shortcutLabel}</Kbd>
                  </InputGroupAddon>
                )}
              </div>
              <div
                ref={motion}
                data-search-motion={anchored || undefined}
                inert={anchored && !expanded ? true : undefined}
                className={cn(
                  anchored
                    ? 'grid overflow-hidden rounded-b-2xl motion-safe:transition-[grid-template-rows] motion-safe:duration-150 motion-safe:ease-out'
                    : 'contents',
                  anchored && (expanded ? 'grid-rows-[1fr]' : 'grid-rows-[0fr]'),
                )}
              >
                <div className={anchored ? 'min-h-0 overflow-hidden' : 'contents'}>
                  {detailsPresent && (
                    <div
                      data-search-details
                      className={cn('flex min-h-0 flex-col', modal ? 'flex-1' : 'max-h-[min(70dvh,38rem)]')}
                    >
                      {(catalogueHint || summary) && (
                        <div className="min-w-0 shrink-0 space-y-1 px-4 pt-2 text-sm">
                          {catalogueHint && (
                            <p id={`${id}-catalogue-hint`} className="truncate font-medium">
                              {catalogueHint}
                            </p>
                          )}
                          {summary && (
                            <p id={`${id}-filter-summary`} className="line-clamp-2 wrap-anywhere text-muted-foreground">
                              {summary}
                            </p>
                          )}
                        </div>
                      )}
                      <div className="flex shrink-0 flex-wrap items-center gap-1 border-b border-border/60 px-2 py-2 empty:hidden">
                        {list?.matchControl ??
                          (!catalogueHint && listHint && listHint !== listName && (
                            <span
                              className={cn(
                                'min-w-0 flex-1 px-2 text-sm text-muted-foreground wrap-anywhere',
                                results ? 'basis-32' : 'basis-40',
                              )}
                            >
                              {listHint}
                            </span>
                          ))}
                        {!inlineFilters && filterControl}
                        {!editorOpen &&
                          choices.map(({ id, label, select, pressed }) => (
                            <Button
                              type="button"
                              variant={pressed ? 'secondary' : 'ghost'}
                              aria-pressed={pressed}
                              size="sm"
                              key={id}
                              className="ui-touch-target h-auto min-h-9 max-w-full gap-1 px-2 whitespace-normal wrap-anywhere"
                              onClick={select}
                            >
                              {pressed ? <X aria-hidden="true" /> : <Plus aria-hidden="true" />}
                              {label}
                            </Button>
                          ))}
                        {!editorOpen && switchScope && (
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            className="ui-touch-target ms-auto h-auto min-h-9 min-w-0 max-w-full whitespace-normal wrap-anywhere"
                            title={switchScope.label}
                            aria-label={switchScope.label}
                            aria-describedby={switchScope.resume ? id + '-resume' : undefined}
                            disabled={list?.disabled}
                            onClick={switchScope.select}
                          >
                            {list || scope || region?.catalogue ? (
                              <Globe aria-hidden="true" />
                            ) : (
                              <ArrowLeft aria-hidden="true" />
                            )}
                            {switchScope.scope && <ScopeAvatar scope={switchScope.scope} />}
                            <span className="line-clamp-2 min-w-0 text-start">
                              {switchScope.scope
                                ? m.header_search_in_scope(
                                    { scope: compactScopeName(switchScope.scope.name) },
                                    messageOptions,
                                  )
                                : switchScope.label}
                              {switchScope.resume && (
                                <span id={id + '-resume'} className="block text-xs text-muted-foreground">
                                  {m.creator_editions_resume({}, messageOptions)}
                                </span>
                              )}
                            </span>
                          </Button>
                        )}
                        {!inputSubmit && submit}
                        {!editorOpen && recentScopes.length > 0 && (
                          <div
                            role="group"
                            aria-label={m.search_scope_heading({}, messageOptions)}
                            className="flex w-full min-w-0 gap-1"
                          >
                            {recentScopes.map(({ id, label, select }) => (
                              <Button
                                key={id}
                                type="button"
                                variant="ghost"
                                size="sm"
                                className="ui-touch-target h-auto min-h-9 min-w-0 max-w-full"
                                aria-label={m.header_search_in_scope({ scope: label }, messageOptions)}
                                title={label}
                                onClick={select}
                              >
                                {scope ? <ArrowLeftRight aria-hidden="true" /> : <Plus aria-hidden="true" />}
                                <span className="truncate">{compactScopeName(label)}</span>
                              </Button>
                            ))}
                          </div>
                        )}
                      </div>
                      {!editorOpen && blockedOrder && (
                        <p
                          id={`${id}-collection-order`}
                          role="status"
                          className="px-4 py-2 text-sm text-muted-foreground"
                        >
                          {m.search_collection_apply_blocked({}, messageOptions)}
                        </p>
                      )}
                      {results && (
                        <div tabIndex={-1} className="min-h-0 space-y-2 overflow-y-auto overscroll-contain p-3 text-sm">
                          {results.content}
                        </div>
                      )}
                      {byteLimit && queryLimitError && (
                        <p id={`${id}-query-limit-error`} role="alert" className="px-4 pb-3 text-sm text-destructive">
                          {m.search_query_limit_error({}, messageOptions)}
                        </p>
                      )}
                      {syntaxError && (
                        <p id={`${id}-syntax-error`} role="alert" className="px-4 py-3 text-sm text-destructive">
                          {queryTextDiagnosis(syntaxError, messageOptions)}
                        </p>
                      )}
                      {suggestionsPresented && (
                        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
                          {showRecent && (
                            <Suspense
                              fallback={
                                expanded ? (
                                  <p role="status" className="px-4 py-5 text-sm text-muted-foreground">
                                    {m.header_search_loading({}, messageOptions)}
                                  </p>
                                ) : null
                              }
                            >
                              <RecentPanel
                                expanded={expanded}
                                recent={recent}
                                language={locale}
                                query={query}
                                global={!scope}
                                history={history}
                                loadRealmDiscovery={loadRealmDiscovery}
                                onSelect={onRecent}
                                onQuery={onQuery}
                              />
                            </Suspense>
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
                          {checking && suggestionsOpen ? (
                            <div className="mx-4">
                              <SearchProgress
                                key={JSON.stringify([locale, query, headerSearchScopeKey(scope), retained])}
                                receipt={state.retryAt}
                                locale={locale}
                                retryAt={state.retryAt}
                                limit={12}
                                delay={preparationDelay}
                                read={checking}
                              />
                            </div>
                          ) : (
                            retryable && (
                              <Button
                                type="button"
                                variant="outline"
                                className="ui-touch-target mx-4 w-fit"
                                disabled={retryWaiting}
                                onClick={(event) => {
                                  if (retryWaiting) return;
                                  onRetry?.({
                                    keyboard:
                                      event.detail === 0 &&
                                      event.currentTarget.ownerDocument.activeElement === event.currentTarget,
                                  });
                                }}
                              >
                                {m.search_facet_retry({}, messageOptions)}
                              </Button>
                            )
                          )}
                          <ul
                            id={`${id}-suggestions`}
                            role="listbox"
                            aria-label={m.header_search_suggestions({}, messageOptions)}
                            aria-busy={suggestions === 'loading'}
                            className="p-1 empty:p-0"
                          >
                            {pages.map((page, index) => (
                              <li
                                key={page.href}
                                id={`${id}-option-${index}`}
                                role="option"
                                aria-selected={activeIndex === index}
                                onPointerMove={() => onActive?.(index)}
                                className={cn('rounded-xl', activeIndex === index && 'bg-accent')}
                              >
                                <a
                                  {...linkProperties(page.href, canSelectPage, onPage)}
                                  className="ui-touch-target flex min-h-9 items-center gap-3 rounded-xl px-3 py-2 text-sm font-medium hover:bg-accent focus-visible:outline-2 focus-visible:outline-ring"
                                >
                                  <FileText aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" />
                                  <span className="truncate">{page.label}</span>
                                </a>
                              </li>
                            ))}
                            {subjects.map((suggestion, subjectIndex) => {
                              const index = pages.length + subjectIndex;
                              const label = localizedLabel(suggestion.labels, locale);
                              const cover = coverOf(suggestion.summary);
                              const subject = coverSubject(
                                suggestion.id,
                                label.text,
                                suggestion.summary,
                                suggestion.type,
                              );
                              const href = subjectHref({ id: suggestion.id, label: label.text }, locale).href;
                              const workContext =
                                suggestion.workContext?.status === 'available' ? suggestion.workContext : undefined;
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
                                    {...linkProperties(
                                      href,
                                      canSelectSuggestion,
                                      onSuggestion && ((target) => onSuggestion(target, suggestion)),
                                    )}
                                    className="ui-touch-target flex min-h-9 items-center gap-3 rounded-xl px-3 py-2 hover:bg-accent focus-visible:outline-2 focus-visible:outline-ring"
                                  >
                                    {(!list?.subjects || cover) && (
                                      <Cover
                                        subject={subject}
                                        cover={cover}
                                        size="xs"
                                        ratio={suggestionRatio?.(suggestion) ?? coverRatio(subject.types)}
                                        src={coverSrc}
                                        decorative
                                      />
                                    )}
                                    <span className="flex min-w-0 flex-col gap-1">
                                      <span
                                        className="text-sm font-medium whitespace-normal wrap-anywhere"
                                        lang={label.lang}
                                        dir="auto"
                                      >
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
                                                {formatSuggestionDate(
                                                  relationDate.value,
                                                  relationDate.precision,
                                                  locale,
                                                )}
                                              </time>
                                            </>
                                          )}
                                        </span>
                                      )}
                                      <SubjectMeta
                                        type={localizedLabel(result?.types?.[suggestion.type] ?? {}, locale)}
                                        year={hitCalendarDate(suggestion.facts)?.year}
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
                    </div>
                  )}
                </div>
              </div>
            </InputGroup>
            {/* Keep a default submit control for plain GET submission before the composer is expanded. */}
            {(!expanded || editorOpen) && (
              <button type="submit" hidden tabIndex={-1} disabled={list ? list.disabled : blockedOrder || !action}>
                {m.search_submit({}, messageOptions)}
              </button>
            )}
          </form>
          {filters && (
            <Activity mode={editorOpen ? 'visible' : 'hidden'}>
              <div
                data-search-advanced-fields
                className="min-h-0 min-w-0 flex-1 scroll-pb-20 overflow-y-auto overscroll-contain px-3 pt-3 lg:px-5 lg:pt-5"
              >
                <div className="flow-root">{filters}</div>
              </div>
            </Activity>
          )}
        </div>
      </div>
      <noscript>
        <style>{'.header-search-entry{display:none}.header-search-surface{display:block}'}</style>
      </noscript>
    </div>
  );
}

// A list's match picker can move focus and pointer events to its popup outside the form.
function ownsSearchTarget(form: HTMLFormElement | null, target: EventTarget | null) {
  if (!form || !(target instanceof Node)) return false;
  if (form.contains(target)) return true;
  for (const trigger of form.querySelectorAll('[role="combobox"][aria-expanded="true"][aria-controls]')) {
    const popup = form.ownerDocument.getElementById(trigger.getAttribute('aria-controls')!);
    if ((popup?.closest('[data-slot="select-content"]') ?? popup)?.contains(target)) return true;
  }
  return false;
}

function HeaderSearchController({
  locale,
  session,
  readSession,
  observeSession: subscribeSession,
  list,
  lookups,
  scope,
  initialQuery = '',
  fields,
  draftKey,
  committed = true,
  pages,
  isCurrentPreset,
  loadSuggestions = loadGlobalHeaderSuggestions,
  loadScopedSuggestions = loadScopedHeaderSuggestions,
  onNavigate,
  onFollowSuggestion,
  standalone = false,
  suggestionRatio,
  presentation = 'responsive',
  nativeEntry = false,
  history,
  loadRealmDiscovery,
  keyboardShortcut = false,
}: HeaderSearchProps) {
  const localSearch = useLocalProductPath('/search');
  const operatorsEnabled = useSearchOperatorPreference();
  const [state, dispatch] = useReducer(reduceHeaderSearchState, undefined, () =>
    initialHeaderSearchState(scope, initialQuery),
  );
  const suppliedScopeKey = headerSearchScopeKey(scope);
  const appliedScopeKey = useRef(suppliedScopeKey);
  const appliedDraft = useRef({ key: draftKey, query: initialQuery });
  const draftChanged = appliedDraft.current.key !== draftKey;
  // Undefined follows the page, null explicitly selects global search.
  const [selection, setSelection] = useState<string | null>();
  const [quickType, setQuickType] = useState<string>();
  // Only an explicit switch back inside this open composer can resume the other input.
  const [alternate, setAlternate] = useState<{ global: boolean; query: string; type: string | undefined }>();
  // Mask the old draft during render, before effects can run after navigation.
  const selected = draftChanged ? undefined : selection;
  const lookup = lookups?.find((item) => item.id === selected);
  const local: ListSearch | undefined =
    selected === undefined ? list : lookup ? { ...lookup, query: '', spellCheck: false } : undefined;
  const selectedType = draftChanged ? undefined : quickType;
  const queryChanged = draftChanged || appliedDraft.current.query !== initialQuery;
  const scopeChanged = suppliedScopeKey !== appliedScopeKey.current;
  // A new supplied scope takes ownership during render; the reducer sync follows in layout.
  const requestScope = scopeChanged || draftChanged ? scope : state.scope;
  const requestScopeKey = headerSearchScopeKey(requestScope);
  const requestState = { ...state, scope: requestScope, query: queryChanged ? initialQuery : state.query };
  const id = useId();
  const input = useRef<HTMLInputElement>(null);
  const form = useRef<HTMLFormElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const listDraft = local === list ? requestState.query : list?.query;
  useLayoutEffect(() => {
    if (list?.results?.readOnly) {
      setAlternate(undefined);
      if (local === list) dispatch({ type: 'sync-query', query: list.query });
    }
  }, [list, local]);
  useLayoutEffect(() => {
    if (listDraft !== undefined) list?.onDraftChange?.(listDraft, local === list ? input.current : null);
  }, [list, listDraft, local, state.phoneSheet]);
  const [editorSeed, setEditorSeed] = useState<{ owner: string; href: string; query: string; active: boolean }>();
  const editorOwner = JSON.stringify([
    draftKey,
    locale,
    headerSearchSessionKey(session),
    suppliedScopeKey,
    requestScopeKey,
    selectedType,
    Boolean(local),
  ]);
  const seed = editorSeed?.owner === editorOwner ? editorSeed : undefined;
  const editorOpen = !!seed?.active && state.expanded;
  const trigger = useRef<HTMLButtonElement>(null);
  const returningFocus = useRef(false);
  const pendingFocus = useRef<'input' | 'return' | null>(null);
  const pendingSelection = useRef<{ start: number; end: number } | undefined>(undefined);
  const pendingRetryEntry = useRef(false);
  const priorFocus = useRef<HTMLElement | null>(null);
  const request = useRef<(() => void) | null>(null);
  const sessionKey = headerSearchSessionKey(session);
  const [observedSession, observeSession] = useState(sessionKey);
  const currentSession = useRef(sessionKey);
  const resultsRetired = useRef(false);
  currentSession.current = sessionKey;
  const sessionMatches = sessionKey !== null && sessionKey === observedSession;
  const loader = local?.subjects?.load ?? (requestScope ? loadScopedSuggestions : loadSuggestions);
  const action = local ? undefined : headerSearchAction(locale, requestScope);
  const supportsOperators = Boolean(
    action && (draftKey !== undefined || action.split('?')[0] === headerSearchAction(locale)),
  );
  const usesSearchQueryLimit = (scope?: SearchScope) =>
    !scope || (draftKey !== undefined && Boolean(headerSearchAction(locale, scope)));
  const rejectsOverlongRealmEdit =
    draftKey !== undefined && requestScope?.kind === 'Realm' && Boolean(resourceScope(requestScope) && action);
  const startingFields =
    draftKey !== undefined && scope && !requestScope
      ? searchFormFields(
          parseSearch(
            new URLSearchParams(headerSearchFields(fields, scope, headerSearchAction(locale, scope))).toString(),
          ),
        )
      : (fields ?? []);
  const routeSyntax = headerSearchFields(startingFields, requestScope, action).some(
    ([key, value]) => key === 'syntax' && value === 'advanced',
  );
  const preservesSyntax = (committed && draftKey !== undefined) || Boolean(initialQuery.trim());
  const advanced = supportsOperators && (routeSyntax || (!preservesSyntax && operatorsEnabled));
  // The native prefix loader accepts ordinary text. A hyphen within a word is ordinary text in both modes.
  const operatorExpression = advanced && usesQueryTextOperators(requestState.query);
  const searchFields = startingFields.filter(([key]) => key !== 'syntax');
  // An account is a result kind. It is never a catalogue Subject or a Subject prefix.
  if (selectedType) searchFields.push([selectedType === 'account' ? 'kinds' : 'type', selectedType]);
  if (advanced) searchFields.push(['syntax', 'advanced']);
  const suggestionFieldsKey = JSON.stringify(headerSearchFields(searchFields, requestScope, action));
  const formFields = useMemo(() => JSON.parse(suggestionFieldsKey) as [string, string][], [suggestionFieldsKey]);
  // The local Realm tab belongs to the GET form. Its filter already carries the full Search scope.
  const catalogueTab = requestScope?.kind === 'Realm' && action?.endsWith('?view=catalogue');
  const suggestionFields = useMemo(
    () => (catalogueTab ? formFields.filter(([key, value]) => key !== 'view' || value !== 'catalogue') : formFields),
    [formFields, catalogueTab],
  );
  // Prefix suggestions require the available endpoint to carry the full context of a typed query.
  const scopedPrefix = requestScope?.kind === 'Realm' || requestScope?.kind === 'Collection';
  const prefixHasFullContext = suggestionFields.some(([key]) => key === 'type')
    ? (!requestScope || scopedPrefix) && admittedSuggestionType(suggestionFields, scopedPrefix) !== undefined
    : draftKey === undefined ||
      suggestionFields.every(([key]) => key === 'syntax' || key === 'language' || (scopedPrefix && key === 'filter'));
  const localAction = local?.subjects?.localAction?.(requestState.query);
  const showSuggestions = (!local || !!local.subjects) && !localAction && !editorOpen;
  const currentPages = !local && requestScope && requestScopeKey === suppliedScopeKey ? pages : undefined;
  const matches = useMemo(
    () =>
      currentPages && !operatorExpression && sessionMatches
        ? matchingHeaderSearchPages(currentPages, requestState.query, locale)
        : [],
    [currentPages, operatorExpression, sessionMatches, requestState.query, locale],
  );
  const owner: HeaderSuggestionOwner = {
    sessionKey,
    draftKey,
    locale,
    query: requestState.query,
    scopeKey: requestScopeKey,
    fieldsKey: suggestionFieldsKey,
    loader,
  };
  const renderedOwner = useRef(owner);
  renderedOwner.current = owner;
  const renderedPages = useRef(pages);
  renderedPages.current = pages;
  const committedOwner = useRef(owner);
  const suggestionsOwner = useRef<HeaderSuggestionOwner | null>(null);
  const resultOwner = useRef<HeaderSuggestionOwner | null>(null);
  const requestGeneration = useRef(0);
  const sessionIsCurrent = () =>
    sessionMatches &&
    currentSession.current === sessionKey &&
    (!readSession || headerSearchSessionKey(readSession()) === sessionKey);
  const presetIsCurrent = () =>
    !local?.disabled && isCurrentPreset?.() !== false && sameHeaderSuggestionOwner(renderedOwner.current, owner);
  const canSelectPage = () =>
    matches.length > 0 && renderedPages.current === pages && sessionIsCurrent() && presetIsCurrent();
  // Mask during render as well as clearing stored state before input can select an old option.
  const canSelectSuggestion = () =>
    !operatorExpression &&
    sessionIsCurrent() &&
    presetIsCurrent() &&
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
          activeIndex: resultCurrent || matches[requestState.activeIndex] ? requestState.activeIndex : -1,
        }
      : {
          ...requestState,
          suggestions: 'idle',
          result: undefined,
          retryAt: undefined,
          activeIndex:
            matches[requestState.activeIndex] && !draftChanged && !scopeChanged && !queryChanged
              ? requestState.activeIndex
              : -1,
        };
  const [attempt, retry] = useReducer((value: number) => value + 1, 0);
  const [composing, setComposing] = useState(false);
  const compositionQuery = useRef<string | undefined>(undefined);
  const [queryLimitError, setQueryLimitError] = useState(false);
  const [syntaxRejection, setSyntaxRejection] = useState<{
    key: string | undefined;
    query: string;
    error: TextDiagnostic;
  }>();
  const syntaxError =
    advanced && syntaxRejection?.key === draftKey && syntaxRejection?.query === requestState.query
      ? syntaxRejection.error
      : undefined;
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
        setAlternate(undefined);
        setEditorSeed(undefined);
        // A scope chosen from Recent belongs to that reader, including any continuation text.
        if (!scope && state.scope) {
          dispatch({ type: 'sync-scope', scope: undefined });
          dispatch({ type: 'sync-query', query: '' });
          setQuickType(undefined);
        }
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
    [subscribeSession, scope, state.scope],
  );
  useLayoutEffect(() => {
    if (scopeChanged || draftChanged) {
      setAlternate(undefined);
      appliedScopeKey.current = suppliedScopeKey;
      dispatch({ type: 'sync-scope', scope });
    }
    if (draftChanged) {
      setSelection(undefined);
      setQuickType(undefined);
    }
    if (queryChanged) {
      appliedDraft.current = { key: draftKey, query: initialQuery };
      dispatch({ type: 'sync-query', query: initialQuery });
      setQueryLimitError(false);
    }
  }, [suppliedScopeKey, draftKey, initialQuery]);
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
  }, [owner.sessionKey, owner.draftKey, owner.locale, owner.query, owner.scopeKey, owner.fieldsKey, owner.loader]);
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
    if (!sessionIsCurrent() || !presetIsCurrent()) return;
    if (
      operatorExpression ||
      !showSuggestions ||
      !prefixHasFullContext ||
      !requestState.expanded ||
      !requestState.query.trim() ||
      composing
    )
      return;
    if (currentPages && requestScope?.kind === 'Zone') return;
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
    if (suggestionsCurrent && (requestState.retryAt ?? 0) > Date.now()) return;
    suggestionsOwner.current = owner;
    resultOwner.current = null;
    resultsRetired.current = true;
    if (
      !suggestionsCurrent ||
      requestState.suggestions !== 'preparing' ||
      requestState.retryAt === undefined ||
      requestScope?.kind === 'Collection'
    )
      dispatch({ type: 'suggestions', state: 'loading' });
    const generation = ++requestGeneration.current;
    const requestIsCurrent = () => generation === requestGeneration.current && presetIsCurrent() && sessionIsCurrent();
    const prefixFields = suggestionFields.filter(([key]) => key !== 'syntax');
    const contextualLoader: HeaderSuggestionLoader = (query, selectedLocale, signal, selectedScope) =>
      loader(query, selectedLocale, signal, selectedScope, prefixFields);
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
    draftKey,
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
    isCurrentPreset,
    prefixHasFullContext,
    currentPages,
    showSuggestions,
    operatorExpression,
  ]);
  const resetListSelection = (next: string | null | undefined, resume = false) => {
    const previous = resume && alternate?.global === (next === null) ? alternate : undefined;
    setAlternate(resume ? { global: selected === null, query: requestState.query, type: selectedType } : undefined);
    setEditorSeed(undefined);
    setQuickType(previous?.type);
    setQueryLimitError(false);
    setSyntaxRejection(undefined);
    setSelection(next);
    dispatch({ type: 'sync-scope', scope: undefined });
    dispatch({ type: 'sync-query', query: previous?.query ?? (next === undefined ? (list?.query ?? '') : '') });
  };
  const close = (reason: 'escape' | 'outside' | 'submit', restore = false) => {
    request.current?.();
    setAlternate(undefined);
    // Unsubmitted list text and match mode must always describe the committed rows after dismissal.
    if (local && reason !== 'submit') {
      local.onCancelDraft?.();
      dispatch({ type: 'sync-query', query: local.query });
    }
    // A global detour must not become the next input target over a still-filtered list.
    if (list && selected === null && presetIsCurrent()) {
      list.onCancelDraft?.();
      resetListSelection(undefined);
    }
    dispatch({ type: reason === 'submit' ? 'outside' : reason });
    // A new opening reads current native data; no result survives dismissal or account navigation.
    dispatch({ type: 'invalidate' });
    pendingSelection.current = undefined;
    pendingFocus.current = restore ? 'return' : null;
    pendingRetryEntry.current = false;
    if (!restore) priorFocus.current = null;
  };
  const closeOutside = useEffectEvent(() => close('outside'));
  const hide = useEffectEvent(() => {
    // A result opens in another tab. Return to the same page of matches in this visit.
    if (!local?.results) close('outside');
  });
  const open = () => {
    if (isCurrentPreset?.() === false) return;
    if (!state.expanded) {
      const active = input.current?.ownerDocument.activeElement;
      if (!editorOpen) priorFocus.current = active instanceof HTMLElement ? active : null;
      pendingFocus.current = 'input';
    } else input.current?.focus();
    dispatch({
      type: presentation === 'sheet' || window.matchMedia(compactSearch).matches ? 'open-phone' : 'focus',
    });
    if (showSuggestions && state.query.trim() && state.suggestions === 'idle')
      dispatch({ type: 'query', query: state.query });
  };
  useLayoutEffect(() => {
    // Take the browser's draft before the first controlled update. Keep the same node and selection for IME.
    const field = input.current;
    if (!nativeEntry || !field || !presetIsCurrent()) return;
    const active = field === field.ownerDocument.activeElement;
    const pending = takeNativeComposition(field) && active;
    if (active) open();
    if (pending) {
      compositionQuery.current = initialQuery;
      setComposing(true);
    }
    if (field.value === initialQuery) return;
    if (rejectsOverlongRealmEdit && !pending && !isWithinGlobalSearchQueryLimit(field.value)) {
      field.value = initialQuery;
      setQueryLimitError(true);
      return;
    }
    dispatch({ type: 'query', query: field.value });
  }, []);
  useLayoutEffect(() => {
    if (editorSeed && !seed) {
      setEditorSeed(undefined);
      if (editorSeed.active) close('outside');
    }
  }, [editorSeed, seed]);
  // Focus only after the responsive input/trigger visibility has committed, including Escape restoration.
  useLayoutEffect(() => {
    const pending = pendingFocus.current;
    if (!pending || (pending === 'return' && (editorOpen || state.expanded))) return;
    pendingFocus.current = null;
    returningFocus.current = true;
    if (pending === 'input') {
      const field = input.current;
      field?.focus({ preventScroll: true });
      const range = pendingSelection.current;
      pendingSelection.current = undefined;
      if (range) field?.setSelectionRange(range.start, range.end);
    } else {
      const prior = priorFocus.current;
      const fallback =
        presentation === 'field' || (presentation === 'responsive' && !window.matchMedia(compactSearch).matches)
          ? input.current
          : trigger.current;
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
  }, [state.expanded, state.phoneSheet, presentation, editorOpen]);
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
      const entry =
        editorOpen ||
        state.expanded ||
        presentation === 'field' ||
        (presentation !== 'icon' && !window.matchMedia(compactSearch).matches)
          ? field
          : trigger.current;
      if (composing || !field || !entry || !canEnterHeaderSearch(event, field, entry)) return;
      event.preventDefault();
      open();
      if (local) field.select();
    };
    document.addEventListener('keydown', shortcut);
    return () => document.removeEventListener('keydown', shortcut);
  }, [
    keyboardShortcut,
    local,
    composing,
    state.expanded,
    state.query,
    state.suggestions,
    presentation,
    isCurrentPreset,
    editorOpen,
  ]);
  useEffect(() => {
    if (!state.expanded || editorOpen) return;
    const outside = (event: PointerEvent) => {
      if (!ownsSearchTarget(form.current, event.target)) closeOutside();
    };
    document.addEventListener('pointerdown', outside);
    return () => document.removeEventListener('pointerdown', outside);
  }, [state.expanded, editorOpen]);
  useEffect(() => {
    if (!state.expanded || presentation === 'sheet') return;
    const compact = window.matchMedia(compactSearch);
    const sync = () => dispatch({ type: compact.matches ? 'open-phone' : 'focus' });
    compact.addEventListener('change', sync);
    return () => compact.removeEventListener('change', sync);
  }, [state.expanded, presentation]);
  useLayoutEffect(() => {
    if ((local && !local.subjects) || (!state.phoneSheet && !editorOpen)) return;
    const surface: HTMLElement | null = editorOpen ? panel.current : form.current;
    if (!surface) return;
    const { body, defaultView: view, documentElement: root } = surface.ownerDocument;
    if (!view) return;
    // The result page portals its form here. The DOM listener also sees Tab from that React subtree.
    const trapTab = (event: KeyboardEvent) => {
      if (event.key !== 'Tab' || event.defaultPrevented || event.isComposing) return;
      const controls = [
        ...surface.querySelectorAll<HTMLElement>(
          'a[href],button,input:not([type="hidden"]),textarea,select,summary,[tabindex]',
        ),
      ].filter(
        (control) =>
          control.tabIndex >= 0 &&
          !control.matches(':disabled') &&
          !control.closest('[inert],[aria-hidden="true"]') &&
          control.getClientRects().length > 0,
      );
      const first = controls[0];
      const last = controls.at(-1);
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last?.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first?.focus();
      }
    };
    surface.addEventListener('keydown', trapTab);
    const previousOverflow = body.style.overflow;
    const previousGutter = root.style.scrollbarGutter;
    const reserveGutter = view.innerWidth > root.clientWidth && view.getComputedStyle(root).scrollbarGutter === 'auto';
    if (reserveGutter) root.style.scrollbarGutter = 'stable';
    body.style.overflow = 'hidden';
    const viewport = view.visualViewport;
    // Mobile keyboards can shrink the visual viewport without changing dvh.
    const fit = () => {
      if (!viewport) return;
      surface.style.height = `${viewport.height}px`;
      surface.style.top = `${viewport.offsetTop}px`;
    };
    fit();
    viewport?.addEventListener('resize', fit);
    viewport?.addEventListener('scroll', fit);
    return () => {
      surface.removeEventListener('keydown', trapTab);
      viewport?.removeEventListener('resize', fit);
      viewport?.removeEventListener('scroll', fit);
      surface.style.removeProperty('height');
      surface.style.removeProperty('top');
      body.style.overflow = previousOverflow;
      if (reserveGutter) root.style.scrollbarGutter = previousGutter;
    };
  }, [local, state.phoneSheet, editorOpen]);
  useEffect(() => {
    const discard = () => closeOutside();
    const hidden = () => {
      if (document.hidden) hide();
    };
    window.addEventListener('pagehide', discard);
    document.addEventListener('visibilitychange', hidden);
    return () => {
      window.removeEventListener('pagehide', discard);
      document.removeEventListener('visibilitychange', hidden);
    };
  }, []);
  const visit = (href: string, scope?: SearchScope) => {
    close('outside');
    setEditorSeed(undefined);
    if (onNavigate) onNavigate(href, scope);
    else window.location.assign(href);
  };
  const searchLanguages = (scope?: SearchScope) => {
    const action = headerSearchAction(locale, scope);
    const context = headerSearchFields(fields, scope, action);
    const selected = context.flatMap(([key, value]) => (key === 'language' ? [value] : []));
    return selected.length ? selected : undefined;
  };
  const validateDraft = (query: string) => {
    if (usesSearchQueryLimit(requestScope) && !isWithinGlobalSearchQueryLimit(query)) {
      setQueryLimitError(true);
      input.current?.focus();
      return false;
    }
    setQueryLimitError(false);
    const error = advanced && query.trim() ? diagnoseText(query) : undefined;
    setSyntaxRejection(error ? { key: draftKey, query, error } : undefined);
    if (!error) return true;
    if (!state.expanded) open();
    input.current?.focus();
    return false;
  };
  const submitQuery = (query: string, scope: SearchScope | undefined, resumed?: RecentEntry, shorthand = false) => {
    const action = headerSearchAction(locale, scope);
    const context = headerSearchFields(resumed ? undefined : searchFields, scope, action);
    if (!presetIsCurrent() || !action || !hasSearchDraft(query, scope, context)) return;
    if (usesSearchQueryLimit(scope) && !isWithinGlobalSearchQueryLimit(query)) {
      setQueryLimitError(true);
      return;
    }
    setQueryLimitError(false);
    const syntax = resumed?.syntax ?? (shorthand ? 'advanced' : undefined);
    history?.remember(query, scope, resumed ? resumed.languages : searchLanguages(scope), syntax);
    const url = new URL(action, window.location.origin);
    // Follow the same native GET context as the mounted form. Native routes revalidate remembered scopes.
    url.search = new URLSearchParams(context).toString();
    url.searchParams.delete('syntax');
    if (shorthand) url.searchParams.set('syntax', 'advanced');
    if (resumed) applyRecentSearch(url.searchParams, query, resumed.languages, resumed.syntax);
    else if (query.trim()) url.searchParams.set('q', query);
    visit(`${url.pathname}${url.search}`, scope);
  };
  const selectSubject = (href: string, hit: SuggestionResult['subjects'][number]) => {
    if (!canSelectSuggestion()) return;
    if (local?.subjects) {
      close('submit');
      // Closing the phone sheet reports the final draft before the page receives its new preset.
      dispatch({ type: 'sync-query', query: localizedLabel(hit.labels, locale).text });
      if (visibleState.result) local.subjects.select(hit, visibleState.result.types);
      return;
    }
    if (!usesSearchQueryLimit(requestState.scope) || isWithinGlobalSearchQueryLimit(requestState.query))
      history?.remember(
        requestState.query,
        requestState.scope,
        searchLanguages(requestState.scope),
        advanced ? 'advanced' : undefined,
      );
    if (standalone && requestScopeKey === suppliedScopeKey)
      onFollowSuggestion?.(href, requestState.query, selectedType);
    visit(href);
  };
  const submitList = () => {
    if (!local || composing || !presetIsCurrent()) return;
    if ((local.subjects || local.catalogue) && !validateDraft(requestState.query)) return;
    if (!local.results) close('submit');
    local.onSubmit(local.subjects ? requestState.query : requestState.query.trim());
  };
  const switchList = (next: string | null | undefined) => {
    if (!presetIsCurrent() || composing) return;
    request.current?.();
    // Crossing a list boundary starts a separate search. Never use the list text as a global prefix.
    open();
    const resume = Boolean(list && !list.subjects && !list.pattern && !lookup && next == null && sessionIsCurrent());
    resetListSelection(next, resume);
  };
  const removeSearchScope = () => {
    if (composing) return;
    if (local) return switchList(null);
    if (!presetIsCurrent()) return;
    const current = requestState.scope ?? state.scope;
    request.current?.();
    if (
      committed &&
      requestScopeKey === suppliedScopeKey &&
      (current?.kind === 'Realm' || current?.kind === 'Collection')
    ) {
      const target = headerSearchAction(locale)!;
      visit(headerDraftHref(target, requestState.query, headerSearchFields(suggestionFields, undefined, target)));
      return;
    }
    open();
    dispatch({ type: 'remove-scope' });
    setQueryLimitError(false);
  };
  const matchesCommittedDraft =
    committed &&
    !selectedType &&
    requestState.query === initialQuery &&
    advanced === routeSyntax &&
    requestScopeKey === suppliedScopeKey;
  // An embedded list owns its own submission. Its summary must disappear on a detour to global Search.
  const hasPageFilters = list
    ? local?.catalogue === true
    : !standalone && (draftKey === undefined ? !requestScope : matchesCommittedDraft);
  const filterRegion = hasPageFilters ? region : null;
  const editingRoute = standalone && !selectedType && requestScopeKey === suppliedScopeKey;
  useShowCommittedQuery(
    editingRoute && presentation !== 'icon' && requestState.query === initialQuery ? initialQuery : undefined,
  );
  const embeddedRealm = !standalone && !committed && requestScope?.kind === 'Realm' && !!region;
  const generalAction =
    draftKey !== undefined && action && isGeneralSearchPath(new URL(action, 'https://rezics.invalid').pathname)
      ? action
      : undefined;
  const effectiveFilters =
    filterRegion ??
    (generalAction && onNavigate && (!standalone || region)
      ? {
          pendingLabel: editingRoute ? region?.pendingLabel : undefined,
          summary: editingRoute ? region?.summary : undefined,
          catalogue: editingRoute && region?.catalogue,
          catalogueLabel: editingRoute ? region?.catalogueLabel : undefined,
          cataloguePlaceholder: editingRoute ? region?.cataloguePlaceholder : undefined,
          activeCount: editingRoute
            ? (region?.activeCount ?? 0)
            : suggestionFields.filter(([key]) => key !== 'syntax' && key !== 'sort' && key !== 'filter').length,
          open() {
            if (!validateDraft(requestState.query)) return;
            request.current?.();
            dispatch({ type: 'invalidate' });
            setEditorSeed(
              seed
                ? { ...seed, active: true }
                : {
                    owner: editorOwner,
                    query: requestState.query,
                    active: true,
                    href: headerDraftHref(generalAction, requestState.query, suggestionFields),
                  },
            );
            if (state.expanded) input.current?.focus();
          },
        }
      : null);
  const composer = useSearchComposer();
  useImperativeHandle(composer ?? null, () => ({
    restorePrefix(query: string, type?: string) {
      if (state.expanded || local || !standalone || !presetIsCurrent()) return;
      setQuickType(type);
      dispatch({ type: 'sync-query', query });
    },
    editQuery(range?: { start: number; end: number }) {
      if (!presetIsCurrent()) return;
      open();
      if (!state.expanded) pendingSelection.current = range;
      else if (range) input.current?.setSelectionRange(range.start, range.end);
    },
    editFilters() {
      if (!standalone || !effectiveFilters || !presetIsCurrent()) return;
      open();
      effectiveFilters.open();
    },
  }));
  const dismiss = () => close('escape', true);
  const commands = useRef<SearchEditor>(null);
  commands.current = {
    query: requestState.query,
    validate: () =>
      !composing &&
      presetIsCurrent() &&
      (sessionKey === null || sessionIsCurrent()) &&
      validateDraft(requestState.query),
    submit(next) {
      visit(discoverySearchHref(locale, next));
    },
    revert: () => dispatch({ type: 'sync-query', query: standalone ? initialQuery : (seed?.query ?? initialQuery) }),
    dismiss,
  };
  const editor = useMemo<SearchEditor>(
    () => ({
      query: requestState.query,
      validate: () => commands.current?.validate() ?? false,
      submit: (next) => commands.current?.submit(next),
      revert: () => commands.current?.revert(),
      dismiss: () => commands.current?.dismiss(),
    }),
    [requestState.query],
  );
  const filters = seed ? (
    editingRoute ? (
      <PageFilterOutlet editor={editor} />
    ) : (
      <Suspense fallback={<p role="status">{m.header_search_loading({}, { locale: locale as never })}</p>}>
        <DraftFilters key={seed.href} href={seed.href} editor={editor} locale={locale} />
      </Suspense>
    )
  ) : null;
  const options = { locale: locale as never };
  const conditions: SearchChoice[] = [];
  const choices: SearchChoice[] = [];
  const recentScopes: SearchChoice[] = [];
  let switchScope: ViewProps['switchScope'];
  for (const item of lookups ?? []) {
    if (item !== lookup)
      choices.push({
        id: item.id,
        label: m.header_search_in_scope({ scope: item.scopeLabel ?? item.label }, options),
        select: () => switchList(item.id),
      });
  }
  if (lookup && list)
    choices.push({
      id: 'current-list',
      label: m.header_search_in_scope({ scope: list.scopeLabel ?? list.label }, options),
      select: () => switchList(undefined),
    });
  if (list || local) {
    switchScope = {
      label: local
        ? (localAction ?? m.header_search_global({}, options))
        : m.header_search_in_scope({ scope: list!.scopeLabel ?? list!.label }, options),
      resume: Boolean(alternate && (alternate.type || alternate.query !== (alternate.global ? '' : list?.query))),
      select: local?.subjects && requestState.query.trim() ? submitList : () => switchList(local ? null : undefined),
    };
  } else if (editingRoute && !requestScope && region?.catalogue && generalAction && localSearch) {
    switchScope = {
      label: m.header_search_global({}, options),
      select() {
        if (!presetIsCurrent() || composing || !validateDraft(requestState.query)) return;
        const global = formFields.filter(([key]) => key === 'language' || key === 'syntax');
        visit(headerDraftHref(generalAction, requestState.query, global));
      },
    };
  } else if (standalone && requestScope && resourceScope(requestScope) && requestScopeKey === suppliedScopeKey) {
    switchScope = {
      label: m.header_search_global({}, options),
      select() {
        if (presetIsCurrent() && !composing && validateDraft(requestState.query)) removeSearchScope();
      },
    };
  } else if (!requestScope && scope && !committed) {
    switchScope = {
      scope,
      label: m.header_search_in_scope({ scope: scope.name }, options),
      select() {
        if (!presetIsCurrent() || composing) return;
        request.current?.();
        setQuickType(undefined);
        dispatch({ type: 'sync-scope', scope });
        open();
      },
    };
  }
  if (local) {
    for (const condition of local.conditions ?? []) {
      const target = condition.active && !local.catalogue ? conditions : choices;
      target.push({
        id: condition.id,
        label: condition.label,
        ...(local.catalogue && condition.active ? { pressed: true } : {}),
        select() {
          if (!presetIsCurrent() || composing) return;
          open();
          condition.onSelect(requestState.query.trim());
        },
      });
    }
  } else if (generalAction) {
    if (
      state.expanded &&
      sessionMatches &&
      localSearch &&
      !list &&
      selectedType !== 'account' &&
      (!scope || (standalone && resourceScope(scope))) &&
      (!requestScope || (standalone && resourceScope(requestScope))) &&
      !region?.pendingLabel &&
      startingFields.every(
        ([key, value]) =>
          key === 'language' ||
          key === 'syntax' ||
          (key === 'sort' && value === 'rating') ||
          (key === 'filter' && scope && parseSearchResourceScope(value).scope && !removeSearchResourceScope(value)),
      )
    ) {
      // Only offer a resource with current action evidence. A stored UUID alone grants nothing.
      const seen = new Set<string>();
      for (const entry of history?.entries ?? []) {
        const recent = entry.scope;
        const resource = resourceScope(recent);
        if (!recent?.name.trim() || !resource || !recentHistoryDestination(entry, locales)) continue;
        const searchAction = searchResourceScopeAction(locale, resource);
        if (seen.has(searchAction) || (requestScope?.kind === recent.kind && requestScope.id === resource.id)) continue;
        seen.add(searchAction);
        recentScopes.push({
          id: searchAction,
          label: recent.name,
          select() {
            if (!presetIsCurrent() || composing || history?.owner?.() === false || !sessionIsCurrent()) return;
            open();
            dispatch({ type: 'sync-scope', scope: { ...recent, searchAction } });
          },
        });
        if (seen.size === (requestScope ? 1 : 2)) break;
      }
    }
    const types = [
      { type: 'schema:Book', label: m.work_franchise_kind_book({}, options) },
      ...(!scope && !requestScope ? [{ type: 'account', label: m.home_card_kind_account({}, options) }] : []),
      { type: 'schema:Person', label: m.work_franchise_kind_person({}, options) },
    ];
    const simple = startingFields.every(
      ([key]) => key === 'syntax' || key === 'language' || (key === 'filter' && !!requestScope),
    );
    if (simple && !choices.length && (!editingRoute || (!region?.activeCount && !region?.pendingLabel)))
      for (const { type, label } of types) {
        if (selectedType && selectedType !== type) continue;
        choices.push({
          id: type,
          label,
          pressed: selectedType === type,
          select() {
            if (!presetIsCurrent() || composing) return;
            request.current?.();
            setQuickType(selectedType ? undefined : type);
            open();
          },
        });
      }
  }
  return (
    <HeaderSearchView
      list={local}
      onClear={() => {
        if (!presetIsCurrent() || composing) return;
        setQueryLimitError(false);
        setSyntaxRejection(undefined);
        dispatch({ type: 'sync-query', query: '' });
        input.current?.focus();
        if (local?.query && !local.catalogue) local.onSubmit('');
      }}
      conditions={conditions}
      choices={choices}
      recentScopes={recentScopes}
      directSearch={selectedType === 'account' || (standalone && (!prefixHasFullContext || operatorExpression))}
      switchScope={switchScope}
      editingRealmDraft={embeddedRealm}
      hideFilters={Boolean(
        (local && !(local.catalogue === true && region)) ||
        (embeddedRealm && !editorOpen && !requestState.query && !selectedType),
      )}
      id={id}
      iconTrigger={presentation === 'icon'}
      inlineField={presentation === 'field'}
      nativeEntry={nativeEntry}
      keyboardShortcut={keyboardShortcut}
      history={history}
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
      hasLocalPages={currentPages !== undefined}
      pages={matches}
      canSelectPage={canSelectPage}
      onPage={(href) => {
        if (canSelectPage()) visit(href);
      }}
      locale={locale}
      queryLimitError={queryLimitError}
      syntaxError={syntaxError}
      usesSearchQueryLimit={(!local || !!local.subjects || !!local.catalogue) && usesSearchQueryLimit(requestScope)}
      fields={formFields}
      region={effectiveFilters}
      inputRef={input}
      formRef={form}
      panelRef={panel}
      editing={editorOpen}
      filters={filters}
      showSuggestions={showSuggestions}
      triggerRef={trigger}
      suggestionRatio={suggestionRatio}
      onOpen={open}
      onClose={dismiss}
      onRemoveScope={removeSearchScope}
      onSuggestion={selectSubject}
      onActive={(index) => {
        if (index < matches.length ? canSelectPage() : canSelectSuggestion()) dispatch({ type: 'active', index });
      }}
      onRetry={requestRetry}
      onFilters={() => {
        if (!presetIsCurrent()) return;
        if (editorOpen && seed) {
          input.current?.focus();
          setEditorSeed({ ...seed, active: false });
          return;
        }
        if (filterRegion) close('outside');
        effectiveFilters?.open();
      }}
      inputProps={{
        onFocus: () => {
          if (!state.expanded && !returningFocus.current) open();
        },
        onClick: () => {
          if (!state.expanded) open();
        },
        onChange: (event) => {
          const query = event.currentTarget.value;
          setSyntaxRejection(undefined);
          if (rejectsOverlongRealmEdit && !composing && !isWithinGlobalSearchQueryLimit(query)) {
            event.currentTarget.value = requestState.query;
            setQueryLimitError(true);
            return;
          }
          request.current?.();
          if (!state.expanded) open();
          dispatch({ type: 'query', query });
          if (!usesSearchQueryLimit(requestState.scope) || isWithinGlobalSearchQueryLimit(query))
            setQueryLimitError(false);
        },
        onCompositionStart: () => {
          compositionQuery.current = requestState.query;
          request.current?.();
          dispatch({ type: 'invalidate' });
          setComposing(true);
        },
        onCompositionEnd: (event) => {
          const query = event.currentTarget.value;
          setSyntaxRejection(undefined);
          const withinLimit = isWithinGlobalSearchQueryLimit(query);
          if (rejectsOverlongRealmEdit && !withinLimit) {
            const previous = compositionQuery.current ?? requestState.query;
            event.currentTarget.value = previous;
            dispatch({ type: 'query', query: previous });
            setQueryLimitError(true);
          } else {
            dispatch({ type: 'query', query });
            if (!usesSearchQueryLimit(requestState.scope) || withinLimit) setQueryLimitError(false);
          }
          compositionQuery.current = undefined;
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
          if (editorOpen) return;
          if (
            !event.repeat &&
            !local?.catalogue &&
            !selectedType &&
            removesSearchChip(event.key, requestState.query, Boolean(local || conditions.length || requestState.scope))
          ) {
            event.preventDefault();
            const last = conditions.at(-1);
            if (last) last.select();
            else removeSearchScope();
            return;
          }
          const localPages = canSelectPage() ? matches : [];
          const subjects = canSelectSuggestion()
            ? (visibleState.result?.subjects ?? []).slice(0, HEADER_SUGGESTION_LIMIT - localPages.length)
            : [];
          const next = nextSuggestion(event.key, visibleState.activeIndex, localPages.length + subjects.length);
          if (next !== undefined && state.expanded) {
            event.preventDefault();
            dispatch({ type: 'active', index: next });
            document.getElementById(`${id}-option-${next}`)?.scrollIntoView({ block: 'nearest' });
          }
          if (event.key === 'Enter' && state.expanded) {
            const activePage =
              localPages[visibleState.activeIndex] ??
              (!action && requestState.query.trim()
                ? localPages.find(
                    (page) =>
                      page.label.toLocaleLowerCase(locale) === requestState.query.trim().toLocaleLowerCase(locale),
                  )
                : undefined);
            if (activePage) {
              event.preventDefault();
              visit(activePage.href);
              return;
            }
            const hit = subjects[visibleState.activeIndex - localPages.length];
            if (!hit) return;
            event.preventDefault();
            selectSubject(
              subjectHref({ id: hit.id, label: localizedLabel(hit.labels, locale).text }, locale).href,
              hit,
            );
          }
        },
      }}
      onPanelKeyDown={(event) => {
        if (event.defaultPrevented || composing || event.nativeEvent.isComposing || event.nativeEvent.keyCode === 229)
          return;
        if (event.key === 'Escape' && (state.expanded || editorOpen)) {
          event.preventDefault();
          event.stopPropagation();
          dismiss();
        }
      }}
      formProps={{
        onSubmit: (event) => {
          if (local) {
            event.preventDefault();
            submitList();
            return;
          }
          if (editorOpen) {
            const advancedForm = panel.current?.querySelector<HTMLFormElement>('#header-search-filter-form');
            if (advancedForm) {
              event.preventDefault();
              if (!composing) advancedForm.requestSubmit();
              return;
            }
            // Until the lazy form mounts there are no additional edits. Submit the original GET fields.
          }
          const action = headerSearchAction(locale, requestState.scope);
          const query = input.current?.value ?? requestState.query;
          if (
            composing ||
            !presetIsCurrent() ||
            !action ||
            !hasSearchDraft(query, requestState.scope, suggestionFields)
          ) {
            event.preventDefault();
            return;
          }
          if (!validateDraft(query)) {
            event.preventDefault();
            return;
          }
          history?.remember(
            query,
            requestState.scope,
            searchLanguages(requestState.scope),
            advanced ? 'advanced' : undefined,
          );
          if (!onNavigate) return;
          event.preventDefault();
          visit(headerDraftHref(action, query, formFields), requestState.scope);
        },
        onBlur: (event) => {
          if (
            !editorOpen &&
            (!state.phoneSheet || (local && !local.subjects)) &&
            !ownsSearchTarget(event.currentTarget, event.relatedTarget)
          )
            close('outside');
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

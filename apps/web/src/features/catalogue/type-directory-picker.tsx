import { namedChoices } from './choice-names';
import { ResourceIdentifier } from '../../resource-identifier';
import { DisclosureLabels } from '@rezics/ui/native-disclosure';
import { Check, Search } from 'lucide-react';
import { useEffect, useId, useLayoutEffect, useRef, useState, type MouseEvent, type ReactNode } from 'react';
import type { CreateType, TypeDirectoryQuery, TypeDirectoryTransport } from './create-subject';
import { Button } from '@rezics/ui/shadcn/button';
import { FieldLabel } from '@rezics/ui/shadcn/field';
import { Input } from '@rezics/ui/shadcn/input';
import { Select, SelectContent, SelectGroup, SelectItem, SelectTrigger, SelectValue } from '@rezics/ui/shadcn/select';
import { m } from '../../paraglide/messages.js';
import { DefinitionMeaning } from './definition-meaning';

type DirectoryPage = { types: CreateType[]; next: string | null; history: (string | null)[] };
const firstPage = { types: [], next: null, history: [null] } satisfies DirectoryPage;
const previousPageLimit = 8;

export function TypeDirectoryPicker({
  locale,
  transport,
  selected,
  initialType,
  disabled,
  invalid,
  describedBy,
  refreshToken,
  onSelectionChange,
  onPendingChange,
  onDescriptorState,
  children,
  offered,
  unavailable,
  admitType,
}: {
  locale: string;
  transport: TypeDirectoryTransport;
  selected: CreateType | null;
  initialType?: string | undefined;
  disabled: boolean;
  invalid: boolean;
  describedBy: string;
  refreshToken: number;
  onSelectionChange: (type: CreateType | null) => void;
  onPendingChange: (pending: boolean) => void;
  onDescriptorState?: (typeId: string, state: 'reading' | 'current' | 'missing' | 'unavailable' | 'unadmitted') => void;
  children?:
    | ((choose: (typeId: string, opener: HTMLButtonElement) => void, disabled: boolean) => ReactNode)
    | undefined;
  offered?: readonly CreateType[];
  unavailable?: readonly string[];
  admitType?: (type: CreateType) => boolean;
}) {
  const options = { locale: locale as never };
  const panelId = useId();
  const [collapsed, setCollapsed] = useState(!!initialType);
  const toggle = useRef<HTMLButtonElement>(null);
  const queryInput = useRef<HTMLInputElement>(null);
  const focusChoice = useRef(false);
  const focusQuery = useRef(false);
  const expanded = !selected || !collapsed;
  const [query, setQuery] = useState('');
  const [mode, setMode] = useState<'prefix' | 'id'>('prefix');
  const [activeSearch, setActiveSearch] = useState<TypeDirectoryQuery | null>(null);
  const [page, setPage] = useState<DirectoryPage>(firstPage);
  const [searchState, setSearchState] = useState<'idle' | 'loading' | 'ready' | 'failed' | 'stale'>('idle');
  const [failedHistory, setFailedHistory] = useState<DirectoryPage['history']>(firstPage.history);
  const [selectionPending, setSelectionPending] = useState(false);
  const [selectionError, setSelectionError] = useState<'missing' | 'unavailable' | 'unadmitted' | null>(null);
  const [retryTypeId, setRetryTypeId] = useState<string>();
  const pageRequest = useRef(0);
  const resultsRegion = useRef<HTMLElement>(null);
  const pageActivation = useRef<{ control: HTMLButtonElement; keyboard: boolean } | null>(null);
  const selectionRequest = useRef(0);
  const selectedRef = useRef(selected);
  selectedRef.current = selected;

  useLayoutEffect(() => {
    if (focusQuery.current && expanded) {
      focusQuery.current = false;
      queryInput.current?.focus();
    }
    if (!focusChoice.current || selectionPending) return;
    focusChoice.current = false;
    if (!expanded) toggle.current?.focus();
  });
  useLayoutEffect(
    () => () => {
      pageRequest.current++;
      selectionRequest.current++;
      focusChoice.current = false;
      focusQuery.current = false;
    },
    [],
  );

  async function loadPage(binding: TypeDirectoryQuery, history: DirectoryPage['history']) {
    const request = ++pageRequest.current;
    const cursor = history.at(-1) ?? null;
    setSearchState('loading');
    try {
      const result = await transport.page({ ...binding, ...(cursor === null ? {} : { cursor }) });
      if (request !== pageRequest.current) return;
      if (!result.ok) {
        setSearchState(result.reason === 'stale' ? 'stale' : 'failed');
        setFailedHistory(history);
        return;
      }
      setPage({ types: result.types, next: result.next, history });
      setSearchState('ready');
    } catch {
      if (request !== pageRequest.current) return;
      setSearchState('failed');
      setFailedHistory(history);
    }
  }

  function runSearch() {
    const binding = mode === 'id' ? { typeId: query } : { query };
    setActiveSearch(binding);
    setPage(firstPage);
    pageActivation.current = null;
    if (mode === 'id' && query.length === 0) {
      pageRequest.current++;
      setSearchState('ready');
      return;
    }
    void loadPage(binding, firstPage.history);
  }

  function invalidateSearch() {
    pageRequest.current++;
    setActiveSearch(null);
    setPage(firstPage);
    pageActivation.current = null;
    setSearchState('idle');
  }

  function turnPage(event: MouseEvent<HTMLButtonElement>, history: DirectoryPage['history']) {
    if (!activeSearch) return;
    pageActivation.current = { control: event.currentTarget, keyboard: event.detail === 0 };
    void loadPage(activeSearch, history);
  }

  useLayoutEffect(() => {
    if (searchState === 'loading') return;
    const activation = pageActivation.current;
    pageActivation.current = null;
    if (!activation || !resultsRegion.current) return;
    const { control, keyboard } = activation;
    const active = document.activeElement;
    if (active !== control && active !== document.body) return;
    if (keyboard) resultsRegion.current.focus();
    else resultsRegion.current.scrollIntoView({ block: 'nearest' });
  }, [page, searchState]);

  async function readDescriptor(typeId: string, opener?: HTMLButtonElement) {
    const request = ++selectionRequest.current;
    setSelectionPending(true);
    setSelectionError(null);
    setRetryTypeId(typeId);
    onPendingChange(true);
    onDescriptorState?.(typeId, 'reading');
    try {
      const result = await transport.descriptor(typeId);
      if (request !== selectionRequest.current) return;
      if (result.ok) {
        if (result.type.id !== typeId) {
          setSelectionError('unavailable');
          onDescriptorState?.(typeId, 'unavailable');
        } else if (admitType && !admitType(result.type)) {
          setSelectionError('unadmitted');
          onDescriptorState?.(typeId, 'unadmitted');
        } else {
          onSelectionChange(result.type);
          if (opener) {
            const active = opener.ownerDocument.activeElement;
            // A late read must not collapse a search the contributor has continued editing.
            if (opener.isConnected && (active === opener || active === opener.ownerDocument.body)) {
              focusChoice.current = true;
              setCollapsed(true);
            }
          }
          setRetryTypeId(undefined);
          setSelectionError(null);
          onDescriptorState?.(typeId, 'current');
        }
      } else {
        setSelectionError(result.reason);
        onDescriptorState?.(typeId, result.reason);
      }
    } catch {
      if (request !== selectionRequest.current) return;
      setSelectionError('unavailable');
      onDescriptorState?.(typeId, 'unavailable');
    } finally {
      if (request === selectionRequest.current) {
        setSelectionPending(false);
        onPendingChange(false);
      }
    }
  }

  // A direct shortcut suggests the initial Type only. Never override a selection or a private handoff.
  useEffect(() => {
    if (initialType && !selectedRef.current) void readDescriptor(initialType);
  }, [initialType]);

  useEffect(() => {
    if (!refreshToken || !selectedRef.current) return;
    void readDescriptor(selectedRef.current.id);
  }, [refreshToken]);

  const { types: results, next, history } = page;
  const continued = history.at(-1) !== null;
  const directoryNames = (rows: readonly CreateType[]) =>
    namedChoices(rows, (row) => ({
      title: row.label || m.catalogue_creation_type_unlabelled({}, options),
      context: [row.description],
      unlabelled: !row.label,
    }));
  const resultNames = directoryNames(results);
  const offeredNames = directoryNames(offered ?? []);
  // The selected descriptor may have been refreshed since this page of suggestions was read.
  const selectedName =
    selected &&
    [...resultNames, ...offeredNames].find(
      ({ item }) =>
        item.id === selected.id && item.label === selected.label && item.description === selected.description,
    );
  return (
    <div className="min-w-0 space-y-3">
      {selected && (
        <div className="flex min-w-0 flex-wrap items-center justify-between gap-x-3 gap-y-1">
          <p lang={selected.labelLanguage ?? locale} className="min-w-0 text-lg font-semibold wrap-anywhere">
            {selected.label && selected.label !== selected.id
              ? selected.label
              : m.catalogue_creation_type_unlabelled({}, options)}
          </p>
          <Button
            ref={toggle}
            variant="outline"
            type="button"
            size="sm"
            className="ui-control-sm max-w-full whitespace-normal wrap-anywhere"
            aria-label={expanded ? m.rw_catalogue_keep({}, options) : m.rw_catalogue_change({}, options)}
            aria-description={selectedName?.name}
            aria-expanded={expanded}
            aria-controls={panelId}
            disabled={disabled || selectionPending}
            onClick={() => {
              focusQuery.current = !expanded;
              setCollapsed(expanded);
            }}
          >
            <DisclosureLabels
              moreLabel={m.rw_catalogue_change({}, options)}
              lessLabel={m.rw_catalogue_keep({}, options)}
            />
          </Button>
        </div>
      )}
      {selectionPending && <p role="status">{m.catalogue_create_type_reading({}, options)}</p>}
      {selectionError && (
        <div role="alert" className="space-y-2">
          <p>
            {selectionError === 'missing'
              ? m.catalogue_create_type_retired({}, options)
              : selectionError === 'unadmitted'
                ? m.related_work_type_unadmitted({}, options)
                : m.catalogue_create_type_read_failed({}, options)}
          </p>
          {selectionError === 'unavailable' && retryTypeId && (
            <Button
              className="ui-control"
              type="button"
              variant="outline"
              disabled={disabled || selectionPending}
              onClick={(event) => void readDescriptor(retryTypeId, event.currentTarget)}
            >
              {m.correction_reload({}, options)}
            </Button>
          )}
        </div>
      )}

      <div
        id={panelId}
        hidden={!expanded}
        className="min-w-0 space-y-4"
        onKeyDown={(event) => {
          if (event.key !== 'Escape' || !selected || event.defaultPrevented || selectionPending) return;
          event.preventDefault();
          setCollapsed(true);
          toggle.current?.focus();
        }}
      >
        {!!offered?.length && (
          <div className="min-w-0 space-y-2">
            <p className="text-sm font-medium">{m.related_work_offered_types({}, options)}</p>
            <ul className="grid min-w-0 gap-3 sm:grid-cols-2">
              {offeredNames.map(({ item: type, name, reference, peers }) => (
                <li key={type.id} className="min-w-0">
                  <Button
                    type="button"
                    variant="outline"
                    className="ui-control h-auto max-w-full whitespace-normal wrap-anywhere"
                    disabled={disabled || selectionPending}
                    aria-label={name}
                    onClick={(event) => void readDescriptor(type.id, event.currentTarget)}
                  >
                    <span lang={type.labelLanguage ?? locale}>
                      {type.label || m.catalogue_creation_type_unlabelled({}, options)}
                    </span>
                  </Button>
                  {reference && <ResourceIdentifier value={type.id} peers={peers} locale={locale} />}
                  {type.description && (
                    <DefinitionMeaning text={type.description} language={type.descriptionLanguage} locale={locale} />
                  )}
                </li>
              ))}
            </ul>
          </div>
        )}
        {!!unavailable?.length && (
          <ul className="min-w-0 space-y-1 text-sm text-muted-foreground">
            {unavailable.map((type) => (
              <li key={type}>{m.related_work_type_unavailable({ type }, options)}</li>
            ))}
          </ul>
        )}
        <div className="grid min-w-0 grid-cols-[minmax(0,1fr)_minmax(0,0.86fr)_auto] items-end gap-2 sm:grid-cols-[minmax(0,1fr)_minmax(0,12rem)_minmax(0,auto)] sm:gap-3">
          <div className="flex min-w-0 flex-col gap-2">
            <FieldLabel htmlFor="create-type-query">{m.catalogue_create_type_search({}, options)}</FieldLabel>
            <Input
              id="create-type-query"
              ref={queryInput}
              className="text-base sm:text-sm"
              value={query}
              maxLength={mode === 'prefix' ? 512 : 4_194_304}
              disabled={disabled}
              aria-invalid={invalid}
              aria-describedby={describedBy}
              onChange={(event) => {
                setQuery(event.target.value);
                invalidateSearch();
              }}
              onKeyDown={(event) => {
                if (event.key === 'Enter' && !event.nativeEvent.isComposing) {
                  event.preventDefault();
                  runSearch();
                }
              }}
            />
          </div>
          <div className="flex min-w-0 flex-col gap-2">
            <FieldLabel htmlFor="create-type-search-mode">
              {m.catalogue_create_type_search_mode({}, options)}
            </FieldLabel>
            <Select
              value={mode}
              disabled={disabled}
              onValueChange={(nextSelectValue) => {
                setMode((nextSelectValue ?? '') as 'prefix' | 'id');
                invalidateSearch();
              }}
            >
              <SelectTrigger
                className="w-full min-w-0 whitespace-normal wrap-anywhere data-[size=default]:h-auto *:data-[slot=select-value]:line-clamp-none"
                id="create-type-search-mode"
              >
                <SelectValue>
                  {mode === 'id'
                    ? m.catalogue_create_type_exact_id({}, options)
                    : m.catalogue_create_type_prefix({}, options)}
                </SelectValue>
              </SelectTrigger>
              <SelectContent>
                <SelectGroup>
                  <SelectItem value="prefix">{m.catalogue_create_type_prefix({}, options)}</SelectItem>
                  <SelectItem value="id">{m.catalogue_create_type_exact_id({}, options)}</SelectItem>
                </SelectGroup>
              </SelectContent>
            </Select>
          </div>
          <Button
            type="button"
            className="ui-control max-sm:size-11 max-sm:px-0"
            disabled={disabled}
            onClick={runSearch}
          >
            <Search aria-hidden />
            <span className="max-sm:sr-only">{m.catalogue_create_type_search_action({}, options)}</span>
          </Button>
        </div>

        {searchState === 'idle' && children?.(readDescriptor, disabled || selectionPending)}
        {searchState !== 'idle' && (
          <section
            aria-label={m.catalogue_create_type_results({}, options)}
            aria-busy={searchState === 'loading'}
            ref={resultsRegion}
            tabIndex={-1}
            className="min-w-0 space-y-3 scroll-mt-[calc(var(--shell-header-height,4rem)+1rem)]"
          >
            {children && (
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-base font-semibold">{m.catalogue_create_type_results({}, options)}</h2>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  className="ui-control-sm"
                  disabled={disabled}
                  onClick={() => {
                    setQuery('');
                    invalidateSearch();
                    queryInput.current?.focus();
                  }}
                >
                  {m.rw_catalogue_choices({}, options)}
                </Button>
              </div>
            )}
            {searchState === 'loading' && <p role="status">{m.catalogue_create_type_searching({}, options)}</p>}
            {searchState === 'failed' && (
              <div role="alert" className="space-y-2">
                <p>{m.catalogue_create_type_search_failed({}, options)}</p>
                <Button
                  className="ui-control"
                  type="button"
                  variant="outline"
                  disabled={disabled}
                  onClick={(event) => turnPage(event, failedHistory)}
                >
                  {m.catalogue_create_retry({}, options)}
                </Button>
              </div>
            )}
            {searchState === 'stale' && (
              <div role="alert" className="space-y-2">
                <p>{m.catalogue_create_type_search_changed({}, options)}</p>
                <Button className="ui-control" type="button" variant="outline" disabled={disabled} onClick={runSearch}>
                  {m.catalogue_create_type_search_action({}, options)}
                </Button>
              </div>
            )}
            {searchState === 'ready' && results.length === 0 && (
              <p role="status">
                {continued || next
                  ? m.catalogue_create_type_empty_page({}, options)
                  : m.catalogue_create_type_no_matches({}, options)}
              </p>
            )}
            {results.length > 0 && (
              <ul className="min-w-0 divide-y divide-border" aria-label={m.catalogue_create_type_results({}, options)}>
                {resultNames.map(({ item: result, name, reference, peers }) => (
                  <li
                    key={result.id}
                    className="flex min-w-0 flex-wrap items-center justify-between gap-x-5 gap-y-2 py-3"
                  >
                    <div className="min-w-0 grow basis-52 space-y-1 text-sm text-muted-foreground wrap-anywhere">
                      <p
                        lang={result.labelLanguage ?? locale}
                        className="text-base font-medium text-foreground wrap-anywhere"
                      >
                        {result.label || m.catalogue_creation_type_unlabelled({}, options)}
                      </p>
                      {result.description && (
                        <DefinitionMeaning
                          text={result.description}
                          language={result.descriptionLanguage}
                          locale={locale}
                        />
                      )}
                      {(activeSearch?.typeId || reference) && (
                        <ResourceIdentifier
                          full={!!activeSearch?.typeId}
                          value={result.id}
                          peers={peers}
                          locale={locale}
                        />
                      )}
                    </div>
                    <Button
                      type="button"
                      size="sm"
                      className="ui-control-sm"
                      variant="outline"
                      disabled={disabled || selectionPending}
                      aria-label={`${m.catalogue_create_type_select({}, options)} ${name}`}
                      onClick={(event) => void readDescriptor(result.id, event.currentTarget)}
                    >
                      {selected?.id === result.id && <Check aria-hidden />}
                      {m.catalogue_create_type_select({}, options)}
                    </Button>
                  </li>
                ))}
              </ul>
            )}
            {searchState === 'ready' && (continued || next) && (
              <div className="flex flex-wrap gap-2">
                {continued && history[0] !== null && (
                  <Button
                    className="ui-control"
                    type="button"
                    variant="outline"
                    disabled={disabled}
                    onClick={(event) => turnPage(event, firstPage.history)}
                  >
                    {m.catalogue_create_type_first({}, options)}
                  </Button>
                )}
                {history.length > 1 && (
                  <Button
                    className="ui-control"
                    type="button"
                    variant="outline"
                    disabled={disabled}
                    onClick={(event) => turnPage(event, history.slice(0, -1))}
                  >
                    {m.catalogue_create_type_previous({}, options)}
                  </Button>
                )}
                {next && (
                  <Button
                    className="ui-control"
                    type="button"
                    variant="outline"
                    disabled={disabled}
                    onClick={(event) => turnPage(event, [...history.slice(-previousPageLimit), next])}
                  >
                    {m.catalogue_create_type_next({}, options)}
                  </Button>
                )}
              </div>
            )}
          </section>
        )}
      </div>
    </div>
  );
}

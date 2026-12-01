import { useEffect, useLayoutEffect, useRef, useState, type MouseEvent } from 'react';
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
  disabled,
  invalid,
  describedBy,
  refreshToken,
  onSelectionChange,
  onPendingChange,
  onDescriptorState,
  offered,
  unavailable,
  admitType,
}: {
  locale: string;
  transport: TypeDirectoryTransport;
  selected: CreateType | null;
  disabled: boolean;
  invalid: boolean;
  describedBy: string;
  refreshToken: number;
  onSelectionChange: (type: CreateType | null) => void;
  onPendingChange: (pending: boolean) => void;
  onDescriptorState?: (typeId: string, state: 'reading' | 'current' | 'missing' | 'unavailable' | 'unadmitted') => void;
  offered?: readonly CreateType[];
  unavailable?: readonly string[];
  admitType?: (type: CreateType) => boolean;
}) {
  const options = { locale: locale as never };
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

  async function readDescriptor(typeId: string, clearSelection: boolean) {
    const request = ++selectionRequest.current;
    setSelectionPending(true);
    setSelectionError(null);
    setRetryTypeId(typeId);
    onPendingChange(true);
    onDescriptorState?.(typeId, 'reading');
    if (clearSelection) onSelectionChange(null);
    try {
      const result = await transport.descriptor(typeId);
      if (request !== selectionRequest.current) return;
      if (result.ok) {
        if (admitType && !admitType(result.type)) {
          if (clearSelection) onSelectionChange(null);
          setSelectionError('unadmitted');
          onDescriptorState?.(typeId, 'unadmitted');
        } else {
          onSelectionChange(result.type);
          setRetryTypeId(undefined);
          setSelectionError(null);
          onDescriptorState?.(typeId, 'current');
        }
      } else {
        if (clearSelection) onSelectionChange(null);
        setSelectionError(result.reason);
        onDescriptorState?.(typeId, result.reason);
      }
    } catch {
      if (request !== selectionRequest.current) return;
      if (clearSelection) onSelectionChange(null);
      setSelectionError('unavailable');
      onDescriptorState?.(typeId, 'unavailable');
    } finally {
      if (request === selectionRequest.current) {
        setSelectionPending(false);
        onPendingChange(false);
      }
    }
  }

  useEffect(() => {
    if (!refreshToken || !selectedRef.current) return;
    void readDescriptor(selectedRef.current.id, false);
  }, [refreshToken]);

  const { types: results, next, history } = page;
  const continued = history.at(-1) !== null;
  return (
    <div className="min-w-0 space-y-3">
      {!!offered?.length && (
        <div className="min-w-0 space-y-2">
          <p className="text-sm font-medium">{m.related_work_offered_types({}, options)}</p>
          <ul className="min-w-0 space-y-2">
            {offered.map((type) => (
              <li key={type.id} className="min-w-0">
                <Button
                  type="button"
                  variant="outline"
                  disabled={disabled || selectionPending}
                  onClick={() => void readDescriptor(type.id, false)}
                >
                  <span lang={type.labelLanguage ?? locale}>{type.label || type.id}</span>
                </Button>
                <code className="mt-1 block break-all text-xs text-muted-foreground">{type.id}</code>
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
      <div className="grid min-w-0 gap-3 sm:grid-cols-[minmax(0,1fr)_auto_auto] sm:items-end">
        <div className="min-w-0 space-y-2">
          <FieldLabel htmlFor="create-type-query">{m.catalogue_create_type_search({}, options)}</FieldLabel>
          <Input
            id="create-type-query"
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
              if (event.key === 'Enter') {
                event.preventDefault();
                runSearch();
              }
            }}
          />
        </div>
        <div className="min-w-0 space-y-2">
          <FieldLabel htmlFor="create-type-search-mode">{m.catalogue_create_type_search_mode({}, options)}</FieldLabel>
          <Select
            value={mode}
            disabled={disabled}
            onValueChange={(nextSelectValue) => {
              setMode((nextSelectValue ?? '') as 'prefix' | 'id');
              invalidateSearch();
            }}
          >
            <SelectTrigger id="create-type-search-mode">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectGroup>
                <SelectItem value="prefix">{m.catalogue_create_type_prefix({}, options)}</SelectItem>
                <SelectItem value="id">{m.catalogue_create_type_exact_id({}, options)}</SelectItem>
              </SelectGroup>
            </SelectContent>
          </Select>
        </div>
        <Button type="button" variant="outline" disabled={disabled} onClick={runSearch}>
          {m.catalogue_create_type_search_action({}, options)}
        </Button>
      </div>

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
              type="button"
              variant="outline"
              disabled={disabled || selectionPending}
              onClick={() => void readDescriptor(retryTypeId, false)}
            >
              {m.catalogue_create_retry({}, options)}
            </Button>
          )}
        </div>
      )}

      {searchState !== 'idle' && (
        <section
          aria-label={m.catalogue_create_type_results({}, options)}
          aria-busy={searchState === 'loading'}
          ref={resultsRegion}
          tabIndex={-1}
          className="min-w-0 space-y-3 scroll-mt-4"
        >
          {searchState === 'loading' && <p role="status">{m.catalogue_create_type_searching({}, options)}</p>}
          {searchState === 'failed' && (
            <div role="alert" className="space-y-2">
              <p>{m.catalogue_create_type_search_failed({}, options)}</p>
              <Button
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
              <Button type="button" variant="outline" disabled={disabled} onClick={runSearch}>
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
              {results.map((result) => (
                <li key={result.id} className="min-w-0 space-y-1 py-3">
                  <p lang={result.labelLanguage ?? locale} className="font-medium wrap-anywhere">
                    {result.label || m.catalogue_creation_type_unlabelled({}, options)}
                  </p>
                  <code className="break-all text-xs">{result.id}</code>
                  {result.description && (
                    <DefinitionMeaning
                      text={result.description}
                      language={result.descriptionLanguage}
                      locale={locale}
                    />
                  )}
                  <Button
                    type="button"
                    variant="ghost"
                    disabled={disabled || selectionPending}
                    aria-label={`${m.catalogue_create_type_select({}, options)} ${result.label || result.id}`}
                    onClick={() => void readDescriptor(result.id, false)}
                  >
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
  );
}

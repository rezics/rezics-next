import { isBookCount } from '../../subject/book-count-properties';
import { useEffect, useId, useLayoutEffect, useRef, useState, type MouseEvent as ReactMouseEvent } from 'react';
import { useRouter } from '@tanstack/react-router';
import { activeFilterClass } from '@rezics/ui/filter-panel';
import { NativeCheckbox } from '@rezics/ui/native-checkbox';
import { shortenIdentifier } from '@rezics/ui/short-identifier';
import { Button, buttonVariants } from '@rezics/ui/shadcn/button';
import { Field, FieldLabel, FieldLegend, FieldSet } from '@rezics/ui/shadcn/field';
import { Input } from '@rezics/ui/shadcn/input';
import { Label } from '@rezics/ui/shadcn/label';
import { Select, SelectContent, SelectGroup, SelectItem, SelectTrigger, SelectValue } from '@rezics/ui/shadcn/select';
import { cn } from '@rezics/ui/utils';
import { XIcon } from 'lucide-react';
import { m } from '../../paraglide/messages.js';
import { assetValueLabel } from '../../features/catalogue/asset-codes';
import { localizedLabel } from '../results';
import { useRetryWait } from '@rezics/ui/hooks/use-retry-wait';
import { FacetContinuationLedger, MAX_CACHED_FACET_PROPERTIES } from './facet-continuation';
import { refinementHref, type RefinementConditions, type RefinementData, type RefinementProperty } from './model';
import { PropertyPicker } from './property-picker';
import { quantityUnitChangeNeedsConfirmation, searchQuantityUnitText } from '../condition-quantity';
import {
  createRangeDraftState,
  getRangeDraft,
  rangeFromDraft,
  updateRangeDraft,
  type RangeDraft,
  type RangeDraftState,
} from './range-draft';
import { preparationDelay, SearchProgress } from '../search-window/progress';
import { facetPreparing, type FacetPage, type FacetState, type RequestedFacet } from './request';
import { RESOURCE_LANGUAGE_PROPERTY } from '../language-refinement';
import { languageDisplayName } from '../language-display-name';
import { bookKeywords } from '../book-criteria-model';

export type { RefinementData } from './model';

/** Every recovery, including an automatic preparation check, must pass the original deadline. */
function admitFacetRead(state: FacetState | undefined, recovery: boolean, now = Date.now()): boolean {
  if (!state || state.status === 'ready') return true;
  if (state.status === 'refused' || state.status === 'withheld') return false;
  if (state.status === 'restart') return recovery;
  if (state.retryAt !== undefined && state.retryAt > now) return false;
  return recovery;
}

type Load = (facets: RequestedFacet[], signal: AbortSignal) => Promise<FacetState>;
type BoundFocus = {
  id: number;
  source: HTMLElement;
  property: string;
  action: 'more' | 'load';
  identity: string;
  settled: boolean;
};

function isUsableControl(element: HTMLElement | null | undefined): element is HTMLElement {
  if (!element?.isConnected) return false;
  if ((element as HTMLButtonElement).disabled) return false;
  if (element.getAttribute('aria-disabled') === 'true') return false;
  return !element.closest('fieldset')?.disabled;
}

function isDocumentFallback(element: Element | null) {
  return element === null || element === document.body || element === document.documentElement;
}
type RefinementProps = {
  data: RefinementData;
  conditions: RefinementConditions;
  query: string;
  locale: string;
  sort?: 'rating';
  load: Load;
  showSummary?: boolean;
  fixedProperties?: boolean;
  onNavigate?: (href: string) => void;
  hrefForConditions?: ((conditions: RefinementConditions) => string) | undefined;
  rangeDraftKey?: string;
  rangeDraftState?: RangeDraftState;
  onRangeDraftChange?: (property: string, draft: RangeDraft) => void;
  deferNavigation?: boolean;
  perPropertyState?: boolean;
  initialChecking?: boolean;
  onConditionsChange?: (conditions: RefinementConditions) => void;
  onValueSelectionChange?: (
    property: string,
    values: string[],
    firstValue: string | undefined,
    firstLabel: string | undefined,
  ) => void;
  selectedLabels?: Record<string, string>;
  clearActions?: Record<string, string>;
  collectionBook?: boolean;
  collectionTag?:
    | {
        excluded: string | undefined;
        pageTags: FacetPage['facets'][number]['values'] | undefined;
        onExclude(value: string | undefined): void;
      }
    | undefined;
  preserveSelectedWhenUnavailable?: readonly string[];
  resultChoices?: ReadonlyMap<string, readonly string[]> | undefined;
  readingChoices?: boolean;
  readingNames?: ReadonlyMap<string, string>;
  pageExamples?: ReadonlyMap<string, FacetPage['facets'][number]['values']> | undefined;
  selectionLimits?: Record<string, number>;
  onShownChange?: (properties: string[]) => void;
  rangeName?: (property: string, bound: 'from' | 'to') => string;
};

/** Compose existing native fields and checkboxes inside the page's shared desktop/phone Filters surface. */
export function Refinement(props: RefinementProps) {
  const queryIdentity = props.deferNavigation
    ? props.data.key
    : JSON.stringify([props.data.key, refinementHref(props.locale, props.query, props.conditions, props.sort)]);
  const currentIdentity = useRef(queryIdentity);
  currentIdentity.current = queryIdentity;
  return (
    <RefinementInstance
      key={queryIdentity}
      {...props}
      queryIdentity={queryIdentity}
      isCurrent={() => currentIdentity.current === queryIdentity}
    />
  );
}

function RefinementInstance({
  data,
  conditions,
  query,
  locale,
  sort,
  load,
  showSummary = true,
  fixedProperties = false,
  onNavigate,
  hrefForConditions,
  rangeDraftKey,
  rangeDraftState: suppliedRangeDraftState,
  onRangeDraftChange,
  deferNavigation = false,
  perPropertyState = false,
  initialChecking = false,
  onConditionsChange,
  onValueSelectionChange,
  selectedLabels = {},
  clearActions = {},
  collectionBook = false,
  collectionTag,
  preserveSelectedWhenUnavailable = [],
  resultChoices,
  readingChoices = false,
  readingNames,
  pageExamples,
  selectionLimits = {},
  onShownChange,
  rangeName,
  queryIdentity,
  isCurrent,
}: RefinementProps & { queryIdentity: string; isCurrent: () => boolean }) {
  const id = useId();
  const router = useRouter({ warn: false });
  const navigate =
    onNavigate ??
    ((href: string) => {
      void router?.navigate({ href });
    });
  const initialShown = data.properties.slice(0, MAX_CACHED_FACET_PROPERTIES).map((entry) => entry.property);
  const [shown, setShown] = useState(initialShown);
  const [tagLimit, setTagLimit] = useState(10);
  const shownRef = useRef(initialShown);
  const initialFacetState = data.initial;
  const [pages, setPages] = useState<FacetPage['facets']>(
    data.initial?.status === 'ready'
      ? data.initial.page.facets.filter((facet) => initialShown.includes(facet.property))
      : [],
  );
  const [state, setState] = useState(data.initial);
  const [propertyStates, setPropertyStates] = useState<Record<string, FacetState>>(() => {
    if (initialFacetState?.status !== 'ready') return {};
    return Object.fromEntries(
      initialFacetState.page.facets.map((facet) => [
        facet.property,
        { status: 'ready' as const, page: { ...initialFacetState.page, facets: [facet] } },
      ]),
    );
  });
  const draftKey = rangeDraftKey ?? queryIdentity;
  const [localRangeDraftState, setLocalRangeDraftState] = useState(() => createRangeDraftState(draftKey));
  const rangeDraftState = suppliedRangeDraftState ?? localRangeDraftState;
  const changeRangeDraft =
    onRangeDraftChange ??
    ((property: string, draft: RangeDraft) =>
      setLocalRangeDraftState((previous) => updateRangeDraft(previous, draftKey, property, draft)));
  const [busy, setBusy] = useState(false);
  const active = useRef<AbortController | null>(null);
  const continuations = useRef(new FacetContinuationLedger(queryIdentity));
  continuations.current.retain(shown);
  const lastRead = useRef<{ facets: RequestedFacet[]; more?: string | undefined } | undefined>(undefined);
  const propertyReads = useRef(new Map<string, { facets: RequestedFacet[]; more?: string | undefined }>());
  const boundFocus = useRef<BoundFocus | null>(null);
  const focusSeq = useRef(0);
  const propertyRegions = useRef(new Map<string, HTMLElement>());
  const moreControls = useRef(new Map<string, HTMLElement>());
  const loadControls = useRef(new Map<string, HTMLElement>());
  const statusRegion = useRef<HTMLElement | null>(null);
  const recoveryAction = useRef<HTMLElement | null>(null);
  const collection = conditions.resourceScope?.kind === 'collection';
  const checking = facetPreparing(state, collection);
  const waiting = useRetryWait(!checking && state && state.status !== 'ready' ? state.retryAt : undefined);
  useEffect(
    () => () => {
      active.current?.abort();
      boundFocus.current = null;
    },
    [],
  );
  useEffect(() => onShownChange?.(shown), [onShownChange, shown]);

  function bindFocus(source: HTMLElement, property: string, action: BoundFocus['action']) {
    const id = ++focusSeq.current;
    boundFocus.current = { id, source, property, action, identity: queryIdentity, settled: false };
    return id;
  }

  function settleFocus(id: number | undefined) {
    const bound = boundFocus.current;
    if (id === undefined || !bound || bound.settled || bound.id !== id) return;
    bound.settled = true;
  }

  useLayoutEffect(() => {
    const bound = boundFocus.current;
    if (!bound?.settled) return;
    boundFocus.current = null;
    if (bound.identity !== queryIdentity || !isCurrent()) return;
    const activeElement = document.activeElement;
    if (activeElement !== bound.source && !isDocumentFallback(activeElement)) return;
    if (isDocumentFallback(activeElement) && isUsableControl(bound.source)) return;
    const initiating = (bound.action === 'load' ? loadControls : moreControls).current.get(bound.property);
    if (isUsableControl(initiating)) {
      if (activeElement !== initiating) initiating.focus();
      return;
    }
    if (isUsableControl(recoveryAction.current)) {
      recoveryAction.current.focus();
      return;
    }
    const region = propertyRegions.current.get(bound.property);
    if (isUsableControl(region)) {
      region.focus();
      return;
    }
    statusRegion.current?.focus();
  }, [pages, state, propertyStates, busy, shown, queryIdentity]);
  const href = (next: RefinementConditions) => hrefForConditions?.(next) ?? refinementHref(locale, query, next, sort);
  const changeConditions = (next: RefinementConditions) => {
    if (onConditionsChange) onConditionsChange(next);
    else navigate(href(next));
  };
  const label = (labels: Record<string, string>) => localizedLabel(labels, locale).text;
  const options = { locale: locale as never };
  const unitMessages = {
    missing: () => m.search_quantity_unit_missing({}, options),
    unitless: () => m.search_quantity_unitless_count({}, options),
    marker: (unit: string) => m.search_quantity_unit_marker({ unit }, options),
    notAdmitted: (unit: string) => m.search_quantity_unit_not_admitted({ unit }, options),
    unavailable: (unit: string) => m.search_quantity_unit_label_unavailable({ unit }, options),
  };
  const facetFields = Object.entries(conditions.facetValues);
  const selected = facetFields.flatMap(([property, values]) =>
    Array.from(new Set(values), (value) => ({ property, value })),
  );
  const failed = !perPropertyState && state && state.status !== 'ready';
  const disabled =
    !perPropertyState &&
    (busy ||
      state?.status === 'unavailable' ||
      state?.status === 'invalid' ||
      state?.status === 'refused' ||
      state?.status === 'withheld' ||
      state?.status === 'restart' ||
      state?.status === 'preparing');

  function propertyState(property: string) {
    return perPropertyState ? propertyStates[property] : state;
  }

  function propertyFailed(property: string) {
    const current = propertyState(property);
    return current !== undefined && current.status !== 'ready';
  }

  async function read(properties: string[], more?: string, focusId?: number, recovery = false) {
    const facets = properties
      .filter((property) =>
        data.properties.some(
          (entry) => entry.property === property && (entry.mode === 'values' || entry.mode === 'types'),
        ),
      )
      .map((property): RequestedFacet => {
        const cursor = more === property ? pages.find((entry) => entry.property === property)?.next : undefined;
        return { property, size: 10, ...(cursor === undefined || cursor === null ? {} : { cursor }) };
      });
    if (!facets.length) {
      settleFocus(focusId);
      return;
    }
    return readRequested(facets, more, focusId, recovery);
  }

  function setFacetState(property: string, next: FacetState) {
    if (perPropertyState) setPropertyStates((current) => ({ ...current, [property]: next }));
    else setState(next);
  }

  function stopContinuation(property: string) {
    setPages((current) => current.map((page) => (page.property === property ? { ...page, next: null } : page)));
    lastRead.current = undefined;
    setFacetState(property, { status: 'restart', code: 'repeated_facet_continuation' });
  }

  async function readRequested(facets: RequestedFacet[], more?: string, focusId?: number, recovery = false) {
    const readProperty = facets[0]?.property;
    const currentState = readProperty ? propertyState(readProperty) : state;
    if (!isCurrent() || !admitFacetRead(currentState, recovery)) {
      if (boundFocus.current?.id === focusId) boundFocus.current = null;
      return;
    }
    const bound = boundFocus.current;
    if (bound && !bound.settled && bound.id !== focusId) boundFocus.current = null;
    const repeatedRequest = facets.find(
      (facet) => facet.cursor !== undefined && continuations.current.has(facet.property, facet.cursor),
    );
    if (repeatedRequest) {
      stopContinuation(repeatedRequest.property);
      settleFocus(focusId);
      return;
    }
    lastRead.current = { facets, more };
    if (perPropertyState)
      for (const facet of facets) propertyReads.current.set(facet.property, { facets: [facet], more });
    active.current?.abort();
    const controller = new AbortController();
    active.current = controller;
    setBusy(true);
    try {
      const result = await load(facets, controller.signal);
      if (controller.signal.aborted || !isCurrent()) return;
      if (result.status === 'ready') {
        const returned = result.page.facets.filter((facet) => shownRef.current.includes(facet.property));
        const repeated = returned.find((facet) => {
          const request = facets.find((entry) => entry.property === facet.property);
          return continuations.current.repeats(facet.property, request?.cursor, facet.next);
        });
        if (repeated) {
          stopContinuation(repeated.property);
          settleFocus(focusId);
          return;
        }
        const next = pages.filter((page) => shownRef.current.includes(page.property));
        for (const facet of returned) {
          const index = next.findIndex((entry) => entry.property === facet.property);
          const previous = index >= 0 ? next[index] : undefined;
          if (
            more === facet.property &&
            previous &&
            facet.values.some((entry) => previous.values.some((old) => old.value === entry.value))
          ) {
            setFacetState(facet.property, { status: 'unavailable', code: 'invalid_facet_response' });
            settleFocus(focusId);
            return;
          }
          if (index >= 0) next[index] = facet;
          else next.push(facet);
        }
        for (const facet of returned) {
          const request = facets.find((entry) => entry.property === facet.property);
          if (request?.cursor !== undefined) continuations.current.consume(facet.property, request.cursor);
        }
        setPages(next);
        lastRead.current = undefined;
        if (perPropertyState)
          setPropertyStates((current) => ({
            ...current,
            ...Object.fromEntries(
              returned.map((facet) => [
                facet.property,
                { status: 'ready' as const, page: { ...result.page, facets: [facet] } },
              ]),
            ),
          }));
        else setState(result);
      } else if (perPropertyState) {
        if (result.status === 'restart') {
          setPages([]);
          setPropertyStates(Object.fromEntries(shownRef.current.map((property) => [property, result])));
          settleFocus(focusId);
          return;
        }
        setPropertyStates((current) => ({
          ...current,
          ...Object.fromEntries(facets.map((facet) => [facet.property, result])),
        }));
      } else {
        if (result.status === 'restart') setPages([]);
        setState(result);
      }
      settleFocus(focusId);
    } catch (error) {
      if (!controller.signal.aborted && isCurrent()) {
        const failure: FacetState = {
          status: 'unavailable',
          code: error instanceof Error ? error.name : 'transport_error',
        };
        if (perPropertyState)
          setPropertyStates((current) => ({
            ...current,
            ...Object.fromEntries(facets.map((facet) => [facet.property, failure])),
          }));
        else setState(failure);
        settleFocus(focusId);
      }
    } finally {
      if (active.current === controller) active.current = null;
      if (!controller.signal.aborted && isCurrent()) setBusy(false);
    }
  }

  function retryProperty(property: string, event?: ReactMouseEvent<HTMLButtonElement>) {
    const current = propertyState(property);
    if (!current || current.status === 'refused' || current.status === 'withheld') return;
    const attempt = current.status === 'restart' ? undefined : propertyReads.current.get(property);
    if (current.status === 'restart') {
      continuations.current.reset(property);
      setPages((currentPages) => currentPages.filter((page) => page.property !== property));
      setPropertyStates((currentStates) => {
        const next = { ...currentStates };
        delete next[property];
        return next;
      });
    }
    const focusId = event && bindFocus(event.currentTarget, property, attempt?.more ? 'more' : 'load');
    void (attempt
      ? readRequested(attempt.facets, attempt.more, focusId, true)
      : read([property], undefined, focusId, true));
  }

  const canCheck = () => isCurrent() && !active.current;
  function retryGroup(source?: HTMLButtonElement) {
    if (!state) return;
    const attempt = lastRead.current;
    const restart = state.status === 'restart';
    const more = restart ? undefined : attempt?.more;
    const requested =
      restart && attempt
        ? attempt.facets.map(({ cursor: _cursor, ...facet }) => facet)
        : (attempt?.facets ?? data.deferred ?? data.failedRequest);
    if (restart) for (const { property } of requested ?? []) continuations.current.reset(property);
    const property = more ?? requested?.[0]?.property ?? shown[0];
    if (!property) return;
    const id = source && bindFocus(source, property, more ? 'more' : 'load');
    void (requested ? readRequested(requested, more, id, true) : read(shown, undefined, id, true));
  }

  // Only suggestions for a missing first page can be edited while the native options wait.
  const waitingForChoices =
    !pages.length &&
    (state?.status === 'preparing' || (state?.status === 'unavailable' && state.code !== 'invalid_facet_response'));
  const suggestions = waitingForChoices ? resultChoices : undefined;
  const browsing = readingChoices && !perPropertyState && !state;
  const deferredChoices = browsing
    ? shown.filter((property) => !pageExamples?.get(property)?.length && !conditions.facetValues[property]?.length)
    : [];
  const browseTarget = browsing && (deferredChoices[0] ?? shown[0]);
  const pageTags =
    waitingForChoices || (state?.status === 'ready' && !pages.some(({ property }) => property === bookKeywords))
      ? collectionTag?.pageTags
      : undefined;
  const picker = !fixedProperties && (
    <PropertyPicker
      properties={data.properties}
      locale={locale}
      onSelect={(property) => {
        const nextShown = [property, ...shownRef.current.filter((entry) => entry !== property)].slice(
          0,
          MAX_CACHED_FACET_PROPERTIES,
        );
        shownRef.current = nextShown;
        setShown(nextShown);
        setPages((current) => current.filter((page) => nextShown.includes(page.property)));
        continuations.current.retain(nextShown);
        if (!pages.some((entry) => entry.property === property)) void read([property]);
      }}
    />
  );
  return (
    <div
      className="min-w-0 space-y-4"
      aria-busy={busy}
      onClick={(event) => {
        const anchor = (event.target as HTMLElement).closest<HTMLAnchorElement>('a[href]');
        if (
          (!onNavigate && !router) ||
          !anchor ||
          event.defaultPrevented ||
          event.button !== 0 ||
          event.metaKey ||
          event.ctrlKey ||
          event.shiftKey ||
          event.altKey
        )
          return;
        event.preventDefault();
        navigate(anchor.getAttribute('href')!);
      }}
    >
      {showSummary &&
        (selected.length > 0 || Object.keys(conditions.ranges ?? {}).length > 0 || conditions.condition) && (
          <>
            <ul className="flex flex-wrap gap-2" aria-label={m.refinement_selected({}, options)}>
              {selected.map(({ property, value }) => {
                const text =
                  assetValueLabel(property, value, locale) ||
                  label(
                    pages.find((entry) => entry.property === property)?.values.find((entry) => entry.value === value)
                      ?.labels ?? {},
                  ) ||
                  value;
                const propertyName =
                  property === 'type'
                    ? m.search_subject_types({}, options)
                    : label(data.properties.find((entry) => entry.property === property)?.labels ?? {}) || property;
                const chip = propertyName ? `${propertyName}: ${text}` : text;
                const values = conditions.facetValues[property]!.filter((entry) => entry !== value);
                return (
                  <li key={JSON.stringify([property, value])} className="min-w-0 max-w-full">
                    <a
                      className={cn(
                        buttonVariants({ variant: 'outline', size: 'sm' }),
                        'ui-touch-target h-auto min-h-8 max-w-full whitespace-normal',
                      )}
                      aria-label={m.refinement_remove({ value: chip }, options)}
                      href={href({ ...conditions, facetValues: { ...conditions.facetValues, [property]: values } })}
                    >
                      <span className="min-w-0 text-start wrap-anywhere">{chip}</span>
                      <XIcon aria-hidden="true" />
                    </a>
                  </li>
                );
              })}
              {Object.entries(conditions.ranges ?? {}).map(([property, range]) => {
                const definition = data.properties.find((entry) => entry.property === property);
                return (
                  <li key={property} className="min-w-0 max-w-full">
                    <a
                      className={cn(
                        buttonVariants({ variant: 'outline', size: 'sm' }),
                        'ui-touch-target h-auto min-h-8 max-w-full whitespace-normal wrap-anywhere',
                      )}
                      aria-label={m.refinement_remove(
                        {
                          value: label(definition?.labels ?? {}) || m.refinement_range({}, options),
                        },
                        options,
                      )}
                      href={href({
                        ...conditions,
                        ranges: Object.fromEntries(
                          Object.entries(conditions.ranges ?? {}).filter(([key]) => key !== property),
                        ),
                      })}
                    >
                      {label(definition?.labels ?? {}) || property}: {range.gte === undefined ? '…' : `≥ ${range.gte}`}{' '}
                      – {range.lte === undefined ? '…' : `≤ ${range.lte}`}{' '}
                      {definition?.datatype === 'quantity' && (
                        <span title={range.unit} data-unit-id={range.unit}>
                          {searchQuantityUnitText(range.unit, definition.units ?? [], locale, unitMessages)}
                        </span>
                      )}
                      <XIcon aria-hidden="true" />
                    </a>
                  </li>
                );
              })}
            </ul>
            <a
              className={buttonVariants({ variant: 'link', size: 'sm' })}
              href={href({
                ...(conditions.type ? { type: conditions.type } : {}),
                ...(conditions.kinds ? { kinds: conditions.kinds } : {}),
                ...(conditions.languages ? { languages: conditions.languages } : {}),
                ...(conditions.filter ? { filter: conditions.filter } : {}),
                facetValues: {},
              })}
            >
              {m.refinement_clear({}, options)}
            </a>
          </>
        )}
      {!resultChoices && picker}
      {failed && !initialChecking && (
        <div
          ref={(node) => {
            statusRegion.current = node;
          }}
          role={state.status === 'preparing' ? 'status' : 'alert'}
          tabIndex={-1}
          className="space-y-2 text-sm text-muted-foreground"
        >
          <p>
            {shown.some((property) => suggestions?.has(property))
              ? m.search_choices_from_results({}, options)
              : state.status === 'refused'
                ? m.refinement_refused({}, options)
                : state.status === 'preparing'
                  ? m.search_reader_facets_not_ready({}, options)
                  : state.status === 'restart'
                    ? m.refinement_restart({}, options)
                    : m.search_reader_facets_unavailable({}, options)}
          </p>
          {waiting && state.status !== 'refused' && state.status !== 'withheld' && (
            <p>{m.search_recovery_wait({}, options)}</p>
          )}
          {checking ? (
            <SearchProgress
              receipt={state}
              locale={locale}
              limit={12}
              delay={preparationDelay}
              retryAt={state.retryAt}
              read={() => retryGroup()}
              suspended={busy}
              canRead={canCheck}
            />
          ) : state.status === 'restart' && !data.deferred ? (
            <a
              ref={(node) => {
                recoveryAction.current = node;
              }}
              href={href(conditions)}
              className={buttonVariants({ variant: 'link', size: 'sm' })}
            >
              {m.search_facet_retry({}, options)}
            </a>
          ) : (
            state.status !== 'refused' &&
            state.status !== 'withheld' && (
              <Button
                ref={(node) => {
                  recoveryAction.current = node;
                }}
                type="button"
                variant="outline"
                size="sm"
                disabled={busy || waiting}
                onClick={(event) => {
                  retryGroup(event.currentTarget);
                }}
              >
                {m.search_facet_retry({}, options)}
              </Button>
            )
          )}
        </div>
      )}
      {readingChoices && !failed && (pageExamples?.size || pages.some((entry) => entry.values.length)) ? (
        <p className="text-xs text-muted-foreground">
          {m.search_book_facet_any({}, options)}{' '}
          {!state && !!pageExamples?.size && m.search_book_facet_examples({}, options)}
        </p>
      ) : null}
      {facetFields
        .flatMap(([property, values]) => values.map((value, occurrence) => ({ property, value, occurrence })))
        .filter(
          ({ property, value }) =>
            !shown.includes(property) ||
            ((!(
              suggestions?.has(property) ||
              (!state && pageExamples?.has(property)) ||
              (property === bookKeywords && pageTags)
            ) ||
              busy) &&
              !perPropertyState &&
              (disabled ||
                !pages.find((entry) => entry.property === property)?.values.some((entry) => entry.value === value))),
        )
        .map(({ property, value, occurrence }) => (
          <input key={JSON.stringify([property, occurrence])} type="hidden" name={`f.${property}`} value={value} />
        ))}
      {shown.map((property) => {
        if (deferredChoices.includes(property)) return null;
        const definition = data.properties.find((entry) => entry.property === property)!;
        const page = pages.find((entry) => entry.property === property);
        const currentState = propertyState(property);
        const selectedValues = [...new Set(conditions.facetValues[property] ?? [])];
        const tag = property === bookKeywords && definition.mode === 'values' ? collectionTag : undefined;
        const excluded = tag?.excluded;
        const fromPage = tag && pageTags;
        const examples = !currentState ? pageExamples?.get(property) : undefined;
        const codes = suggestions?.get(property);
        const suggested = fromPage || codes;
        const visibleValues =
          page?.values ?? fromPage ?? examples ?? codes?.map((value) => ({ value, labels: {} })) ?? [];
        const keepSelectedEditable =
          !!excluded || (preserveSelectedWhenUnavailable.includes(property) && selectedValues.length > 0);
        const missing = (excluded ? [excluded] : selectedValues)
          .filter((value) => !visibleValues.some((entry) => entry.value === value))
          .map((value) => ({ value, labels: {} }));
        const choices = fromPage
          ? fromPage.filter(
              ({ value }, index) => index < tagLimit || value === excluded || selectedValues.includes(value),
            )
          : visibleValues;
        const values = excluded ? [...missing, ...choices] : [...choices, ...missing];
        const identities = tag || readingChoices ? [...visibleValues, ...missing].map((entry) => entry.value) : [];
        const title =
          definition.mode === 'types' ? m.search_subject_types({}, options) : label(definition.labels) || property;
        const compactLoad =
          deferNavigation &&
          definition.mode === 'values' &&
          !definition.help &&
          !page &&
          !fromPage &&
          !examples &&
          !excluded &&
          !selectedValues.length &&
          !failed &&
          !propertyFailed(property);
        const propertyDisabled =
          (busy && !keepSelectedEditable) ||
          (!perPropertyState &&
            !suggested &&
            !keepSelectedEditable &&
            (state?.status === 'refused' ||
              state?.status === 'restart' ||
              (state?.status === 'preparing' && !(collectionBook && isBookCount(property))) ||
              (definition.mode !== 'range' && disabled)));
        return (
          <FieldSet
            key={property}
            ref={(node) => {
              if (node) propertyRegions.current.set(property, node);
              else propertyRegions.current.delete(property);
            }}
            tabIndex={-1}
            className={cn(
              'min-w-0 gap-2 border-t border-border/60',
              deferNavigation ? 'pt-2' : 'pt-4',
              compactLoad && 'flex-row flex-wrap items-center justify-between',
            )}
            disabled={propertyDisabled}
          >
            <FieldLegend
              variant="label"
              className={cn('min-w-0 wrap-anywhere', deferNavigation && 'mb-0', compactLoad && 'float-start')}
            >
              {title}
            </FieldLegend>
            {definition.help && (
              <p
                className={
                  readingChoices && property === RESOURCE_LANGUAGE_PROPERTY
                    ? 'sr-only'
                    : 'text-sm text-muted-foreground wrap-anywhere'
                }
              >
                {definition.help}
              </p>
            )}
            {definition.mode === 'types' && (
              <p className="text-sm text-muted-foreground">{m.search_subject_types_help({}, options)}</p>
            )}
            {definition.mode === 'range' ? (
              <RangeControl
                definition={definition}
                conditions={conditions}
                href={href}
                navigate={navigate}
                locale={locale}
                identity={queryIdentity}
                disabled={propertyDisabled}
                draft={getRangeDraft(rangeDraftState, draftKey, definition.property, {
                  lower: conditions.ranges?.[definition.property]?.gte?.toString() ?? '',
                  upper: conditions.ranges?.[definition.property]?.lte?.toString() ?? '',
                  unit: conditions.ranges?.[definition.property]
                    ? (conditions.ranges[definition.property]?.unit ?? '')
                    : (definition.units[0] ?? ''),
                  invalid: false,
                })}
                onDraftChange={(draft) => changeRangeDraft(definition.property, draft)}
                deferNavigation={deferNavigation}
                {...(rangeName ? { rangeName } : {})}
                {...(onConditionsChange ? { onConditionsChange } : {})}
              />
            ) : definition.mode === 'unsupported' ? (
              <p className="text-sm text-muted-foreground">{m.refinement_unsupported({}, options)}</p>
            ) : (
              <>
                {tag && values.length > 0 && (
                  <p className="text-sm text-muted-foreground">
                    {fromPage
                      ? m.search_collection_page_tags({}, options)
                      : m.search_collection_exact_tags({}, options)}
                  </p>
                )}
                <div className={readingChoices ? 'flex min-w-0 flex-wrap gap-1.5' : 'contents'}>
                  {values.map((entry, index) => {
                    const picked = localizedLabel(entry.labels, locale);
                    const namesake =
                      readingChoices &&
                      definition.datatype === 'wikibase-item' &&
                      values.some(
                        (other) =>
                          other.value !== entry.value && localizedLabel(other.labels, locale).text === picked.text,
                      );
                    const code = tag || namesake ? shortenIdentifier(entry.value, identities) : undefined;
                    const assetLabel = assetValueLabel(property, entry.value, locale);
                    const text =
                      assetLabel ||
                      picked.text.trim() ||
                      (readingChoices && selectedValues.includes(entry.value) && readingNames?.get(entry.value)) ||
                      (readingChoices &&
                        property === RESOURCE_LANGUAGE_PROPERTY &&
                        languageDisplayName(entry.value, locale)) ||
                      (selectedValues[0] === entry.value ? selectedLabels[property] : undefined) ||
                      (readingChoices &&
                        definition.datatype === 'wikibase-item' &&
                        (code
                          ? m.refinement_selected_value({}, options)
                          : shortenIdentifier(entry.value, identities))) ||
                      (currentState?.status === 'preparing' &&
                      definition.datatype === 'wikibase-item' &&
                      selectedValues.length === 1 &&
                      selectedValues[0] === entry.value
                        ? m.search_constraint_identity_value_preparing({}, options)
                        : undefined) ||
                      ((definition.mode === 'values' && definition.datatype === 'string') ||
                      selectedValues.includes(entry.value)
                        ? entry.value
                        : undefined) ||
                      (perPropertyState ? entry.value : m.refinement_selected_value({}, options));
                    const choice = (
                      <Label
                        key={entry.value}
                        htmlFor={`${id}-${property}-${index}`}
                        className={cn(
                          'min-w-0 items-start gap-2',
                          deferNavigation && 'ui-touch-target items-center',
                          readingChoices
                            ? 'min-h-8 max-w-full cursor-pointer rounded-md bg-muted/80 px-2.5 py-1 has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-destination'
                            : deferNavigation && 'w-full',
                          readingChoices && selectedValues.includes(entry.value) && activeFilterClass,
                        )}
                      >
                        <NativeCheckbox
                          id={`${id}-${property}-${index}`}
                          className={
                            readingChoices
                              ? 'checked:border-destination checked:bg-destination checked:after:border-background'
                              : undefined
                          }
                          name={`f.${property}`}
                          value={entry.value}
                          checked={selectedValues.includes(entry.value)}
                          disabled={
                            !!excluded ||
                            (busy && !(keepSelectedEditable && selectedValues.includes(entry.value))) ||
                            (disabled &&
                              !suggested &&
                              !(keepSelectedEditable && selectedValues.includes(entry.value))) ||
                            (perPropertyState && propertyFailed(property) && !selectedValues.includes(entry.value)) ||
                            (!selectedValues.includes(entry.value) &&
                              selectedValues.length >=
                                (fromPage ? 1 : (selectionLimits[property] ?? Number.POSITIVE_INFINITY)))
                          }
                          onChange={(event) => {
                            const nextValues = event.currentTarget.checked
                              ? [...selectedValues, entry.value]
                              : selectedValues.filter((value) => value !== entry.value);
                            // Collection addresses retain the supplied label, without the format display hint.
                            if (onValueSelectionChange)
                              onValueSelectionChange(
                                property,
                                nextValues,
                                nextValues[0],
                                nextValues[0] === entry.value
                                  ? (property !== 'schema:encodingFormat' && assetLabel) ||
                                      picked.text.trim() ||
                                      selectedLabels[property]
                                  : undefined,
                              );
                            if (onConditionsChange) {
                              onConditionsChange({
                                ...conditions,
                                facetValues: { ...conditions.facetValues, [property]: nextValues },
                              });
                              return;
                            }
                            if (!onNavigate && !router) {
                              event.currentTarget.form?.requestSubmit();
                              return;
                            }
                            navigate(
                              href({
                                ...conditions,
                                facetValues: {
                                  ...conditions.facetValues,
                                  [property]: nextValues,
                                },
                              }),
                            );
                          }}
                        />
                        <span
                          className="min-w-0 wrap-anywhere"
                          lang={
                            tag || readingChoices || property === RESOURCE_LANGUAGE_PROPERTY ? picked.lang : undefined
                          }
                        >
                          {code ? picked.text.trim() : text}
                          {code && <bdi className="ms-1 text-xs text-muted-foreground">{code}</bdi>}
                        </span>
                      </Label>
                    );
                    if (!tag) return choice;
                    const active = excluded === entry.value;
                    const name = [picked.text.trim(), code].filter(Boolean).join(' · ');
                    const action = active
                      ? m.refinement_remove({ value: m.search_book_tag_excluded({ tag: name }, options) }, options)
                      : m.search_book_exclude({}, options) + ' · ' + name;
                    const available = !missing.some((other) => other.value === entry.value);
                    return (
                      <div key={entry.value} className="flex min-w-0 flex-wrap items-center gap-x-2">
                        {active ? (
                          <span className="min-w-0 flex-1 text-sm wrap-anywhere">
                            {m.search_book_tag_excluded({ tag: name }, options)}
                          </span>
                        ) : (
                          <div className="min-w-0 flex-1">{choice}</div>
                        )}
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          className="ui-touch-target h-auto max-w-full whitespace-normal wrap-anywhere"
                          aria-label={action}
                          disabled={
                            !active &&
                            (!available ||
                              (disabled && !fromPage) ||
                              !!excluded ||
                              selectedValues.some((value) => value !== entry.value))
                          }
                          onClick={() => {
                            if (!available) propertyRegions.current.get(property)?.focus();
                            tag.onExclude(active ? undefined : entry.value);
                          }}
                        >
                          {active ? <XIcon aria-hidden="true" /> : m.search_book_exclude({}, options)}
                        </Button>
                      </div>
                    );
                  })}
                </div>
                {fromPage && !excluded && !selectedValues.length && choices.length < fromPage.length && (
                  <Button
                    type="button"
                    variant="outline"
                    className="ui-touch-target"
                    onClick={(event) => {
                      const trigger = event.currentTarget;
                      const region = propertyRegions.current.get(property);
                      setTagLimit((limit) => limit + 10);
                      requestAnimationFrame(() => {
                        if (!isCurrent() || !region?.isConnected) return;
                        const active = region.ownerDocument.activeElement;
                        if (active !== trigger && !isDocumentFallback(active)) return;
                        region.ownerDocument.getElementById(`${id}-${property}-${tagLimit}`)?.focus();
                      });
                    }}
                  >
                    {m.refinement_more_values({}, options)}
                  </Button>
                )}
                {clearActions[property] && selectedValues.length > 0 && (
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    disabled={busy && !keepSelectedEditable}
                    onClick={() =>
                      changeConditions({
                        ...conditions,
                        facetValues: { ...conditions.facetValues, [property]: [] },
                      })
                    }
                  >
                    {clearActions[property]}
                  </Button>
                )}
                {page?.values.length === 0 &&
                  !selectedValues.length &&
                  !excluded &&
                  currentState?.status === 'ready' && (
                    <p className="text-sm text-muted-foreground">{m.refinement_no_values({}, options)}</p>
                  )}
                {perPropertyState && propertyFailed(property) && (
                  <PropertyFacetStatus
                    state={currentState as Exclude<FacetState, { status: 'ready' }>}
                    locale={locale}
                    busy={busy}
                    checking={facetPreparing(currentState, collection)}
                    canCheck={canCheck}
                    onRetry={(event) => retryProperty(property, event)}
                    statusRef={(node) => {
                      if (node) statusRegion.current = node;
                    }}
                    retryRef={(node) => {
                      if (node) recoveryAction.current = node;
                    }}
                  />
                )}
                {page?.next && !propertyFailed(property) && (
                  <Button
                    ref={(node) => {
                      if (node) moreControls.current.set(property, node);
                      else moreControls.current.delete(property);
                    }}
                    type="button"
                    variant="outline"
                    size="sm"
                    disabled={busy || (!perPropertyState && disabled)}
                    onClick={(event) => {
                      void read([property], property, bindFocus(event.currentTarget, property, 'more'));
                    }}
                  >
                    {m.refinement_more_values({}, options)}
                  </Button>
                )}
                {!page && !failed && !propertyFailed(property) && !browsing && (
                  <Button
                    ref={(node) => {
                      if (node) loadControls.current.set(property, node);
                      else loadControls.current.delete(property);
                    }}
                    type="button"
                    variant="outline"
                    size="sm"
                    className={cn(
                      'ui-touch-target h-auto min-h-8 max-w-full whitespace-normal wrap-anywhere',
                      readingChoices && 'w-fit',
                    )}
                    disabled={busy}
                    onClick={(event) => {
                      void read(
                        perPropertyState ? [property] : shown,
                        undefined,
                        bindFocus(event.currentTarget, property, 'load'),
                      );
                    }}
                  >
                    {readingChoices ? m.search_book_facet_more({}, options) : m.refinement_load_values({}, options)}
                  </Button>
                )}
              </>
            )}
          </FieldSet>
        );
      })}
      {browseTarget && (
        <div className="flex flex-wrap items-center justify-between gap-2">
          {deferredChoices.length > 0 && (
            <span id={`${id}-browse`} className="text-sm wrap-anywhere">
              {deferredChoices
                .map((key) => label(data.properties.find((field) => field.property === key)!.labels) || key)
                .join(' · ')}
            </span>
          )}
          <Button
            type="button"
            variant="outline"
            size="sm"
            aria-describedby={deferredChoices.length ? `${id}-browse` : undefined}
            className="ui-touch-target h-auto min-h-8 max-w-full whitespace-normal wrap-anywhere"
            disabled={busy}
            onClick={(event) => {
              void read(shown, undefined, bindFocus(event.currentTarget, browseTarget, 'load'));
            }}
          >
            {m.search_book_facet_more({}, options)}
          </Button>
        </div>
      )}
      {resultChoices && picker}
    </div>
  );
}

function RangeControl({
  definition,
  conditions,
  href,
  navigate,
  locale,
  identity,
  disabled,
  draft,
  onDraftChange,
  deferNavigation = false,
  rangeName,
  onConditionsChange,
}: {
  definition: RefinementProperty;
  conditions: RefinementConditions;
  href: (conditions: RefinementConditions) => string;
  navigate: (href: string) => void;
  locale: string;
  identity: string;
  disabled: boolean;
  draft: RangeDraft;
  onDraftChange: (draft: RangeDraft) => void;
  deferNavigation?: boolean;
  rangeName?: (property: string, bound: 'from' | 'to') => string;
  onConditionsChange?: (conditions: RefinementConditions) => void;
}) {
  const id = useId();
  const options = { locale: locale as never };
  const unitMessages = {
    missing: () => m.search_quantity_unit_missing({}, options),
    unitless: () => m.search_quantity_unitless_count({}, options),
    marker: (value: string) => m.search_quantity_unit_marker({ unit: value }, options),
    notAdmitted: (value: string) => m.search_quantity_unit_not_admitted({ unit: value }, options),
    unavailable: (value: string) => m.search_quantity_unit_label_unavailable({ unit: value }, options),
  };
  const range = conditions.ranges?.[definition.property];
  const applied = range !== undefined && !draft.removed;
  const { lower, upper, unit, invalid } = draft;
  const time = definition.datatype === 'time';
  const [pendingUnitChange, setPendingUnitChange] = useState<
    { from: string | undefined; to: string | undefined; identity: string; magnitudes: readonly string[] } | undefined
  >();
  const unitChangeDialog = useRef<HTMLDialogElement>(null);
  const unitChangeId = useId();
  useEffect(() => {
    if (pendingUnitChange?.identity === identity && unitChangeDialog.current && !unitChangeDialog.current.open)
      unitChangeDialog.current.showModal();
  }, [identity, pendingUnitChange]);
  useEffect(() => {
    if (
      pendingUnitChange &&
      (disabled ||
        pendingUnitChange.identity !== identity ||
        (unit || undefined) !== pendingUnitChange.from ||
        JSON.stringify(pendingUnitChange.magnitudes) !== JSON.stringify([lower, upper]))
    )
      setPendingUnitChange(undefined);
  }, [disabled, identity, lower, pendingUnitChange, unit, upper]);
  const unitText = (value: string | undefined) => searchQuantityUnitText(value, definition.units, locale, unitMessages);
  const resolvePendingUnitChange = (confirmed: boolean) => {
    if (!pendingUnitChange) return;
    if (
      confirmed &&
      !disabled &&
      pendingUnitChange.identity === identity &&
      (unit || undefined) === pendingUnitChange.from &&
      JSON.stringify(pendingUnitChange.magnitudes) === JSON.stringify([lower, upper])
    )
      onDraftChange({ ...draft, unit: pendingUnitChange.to ?? '', invalid: false, removed: false });
    setPendingUnitChange(undefined);
  };
  return (
    <div className="space-y-3">
      <div className="grid min-w-0 grid-cols-1 gap-3 sm:grid-cols-2">
        <Field>
          <FieldLabel htmlFor={`${id}-lower`}>{m.refinement_lower({}, options)}</FieldLabel>
          <div className="flex min-w-0 flex-wrap items-center gap-2">
            <Input
              id={`${id}-lower`}
              className="min-w-0 flex-1 basis-24"
              type="number"
              name={rangeName?.(definition.property, 'from')}
              min={time ? -Number.MAX_SAFE_INTEGER : undefined}
              max={time ? Number.MAX_SAFE_INTEGER : undefined}
              step={time ? '1' : 'any'}
              value={lower}
              aria-invalid={invalid || undefined}
              aria-describedby={invalid ? `${id}-error` : undefined}
              onChange={(event) => {
                onDraftChange({ ...draft, lower: event.currentTarget.value, invalid: false, removed: false });
              }}
            />
            {!time && (
              <span
                className="min-w-0 max-w-full wrap-anywhere text-sm text-muted-foreground"
                title={unit || undefined}
                data-unit-id={unit || undefined}
              >
                {unitText(unit || undefined)}
              </span>
            )}
          </div>
        </Field>
        <Field>
          <FieldLabel htmlFor={`${id}-upper`}>{m.refinement_upper({}, options)}</FieldLabel>
          <div className="flex min-w-0 flex-wrap items-center gap-2">
            <Input
              id={`${id}-upper`}
              className="min-w-0 flex-1 basis-24"
              type="number"
              name={rangeName?.(definition.property, 'to')}
              min={time ? -Number.MAX_SAFE_INTEGER : undefined}
              max={time ? Number.MAX_SAFE_INTEGER : undefined}
              step={time ? '1' : 'any'}
              value={upper}
              aria-invalid={invalid || undefined}
              aria-describedby={invalid ? `${id}-error` : undefined}
              onChange={(event) => {
                onDraftChange({ ...draft, upper: event.currentTarget.value, invalid: false, removed: false });
              }}
            />
            {!time && (
              <span
                className="min-w-0 max-w-full wrap-anywhere text-sm text-muted-foreground"
                title={unit || undefined}
                data-unit-id={unit || undefined}
              >
                {unitText(unit || undefined)}
              </span>
            )}
          </div>
        </Field>
      </div>
      {!time && (
        <Field>
          <FieldLabel htmlFor={`${id}-unit`}>{m.refinement_unit({}, options)}</FieldLabel>
          <Select
            value={unit === '' ? null : unit}
            onValueChange={(nextSelectValue) => {
              const next = (nextSelectValue ?? '') || undefined;
              if (quantityUnitChangeNeedsConfirmation(unit || undefined, next, [lower, upper]))
                setPendingUnitChange({ from: unit || undefined, to: next, identity, magnitudes: [lower, upper] });
              else onDraftChange({ ...draft, unit: next ?? '', invalid: false, removed: false });
            }}
          >
            <SelectTrigger id={`${id}-unit`} className="min-w-0 w-full">
              <SelectValue>{unitText(unit || undefined)}</SelectValue>
            </SelectTrigger>
            <SelectContent>
              <SelectGroup>
                <SelectItem value={null}>{unitText(undefined)}</SelectItem>
                {unit && !definition.units.includes(unit) && (
                  <SelectItem value={unit} title={unit}>
                    {unitText(unit)}
                  </SelectItem>
                )}
                {definition.units.map((value) => (
                  <SelectItem key={value} value={value} title={value}>
                    {unitText(value)}
                  </SelectItem>
                ))}
              </SelectGroup>
            </SelectContent>
          </Select>
        </Field>
      )}
      {!time && <p className="text-sm text-muted-foreground">{m.search_quantity_range_help({}, options)}</p>}
      {!time && ((applied && !unit) || (Boolean(unit) && !definition.units.includes(unit))) && (
        <p role="alert" className="text-sm text-destructive">
          {unitText(unit || undefined)}
        </p>
      )}
      {time && <p className="text-sm text-muted-foreground">{m.refinement_year_hint({}, options)}</p>}
      {invalid && (
        <p id={`${id}-error`} role="alert" tabIndex={-1} data-search-range-error className="text-sm text-destructive">
          {m.refinement_invalid_range({}, options)}
        </p>
      )}
      <div className="flex flex-wrap gap-2">
        {deferNavigation && !draft.removed && (applied || lower !== '' || upper !== '' || invalid) && (
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => {
              onDraftChange({ lower: '', upper: '', unit, invalid: false, removed: true });
              onConditionsChange?.({
                ...conditions,
                ranges: Object.fromEntries(
                  Object.entries(conditions.ranges ?? {}).filter(([property]) => property !== definition.property),
                ),
              });
            }}
          >
            {m.refinement_range_remove_action({}, options)}
          </Button>
        )}
        {applied && !deferNavigation && (
          <a
            className={buttonVariants({ variant: 'outline', size: 'sm' })}
            href={href({
              ...conditions,
              ranges: Object.fromEntries(
                Object.entries(conditions.ranges ?? {}).filter(([property]) => property !== definition.property),
              ),
            })}
          >
            {m.refinement_range_remove_action({}, options)}
          </a>
        )}
        {!deferNavigation && (
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={!time && (!unit || !definition.units.includes(unit))}
            onClick={() => {
              const nextRange = rangeFromDraft(draft, definition);
              if (!nextRange) {
                onDraftChange({ ...draft, invalid: true });
                return;
              }
              onDraftChange({ ...draft, invalid: false });
              navigate(
                href({
                  ...conditions,
                  ranges: {
                    ...conditions.ranges,
                    [definition.property]: nextRange,
                  },
                }),
              );
            }}
          >
            {m.search_apply({}, options)}
          </Button>
        )}
      </div>
      {pendingUnitChange?.identity === identity && (
        <dialog
          ref={unitChangeDialog}
          role="alertdialog"
          aria-modal="true"
          aria-labelledby={`${unitChangeId}-title`}
          aria-describedby={`${unitChangeId}-description`}
          className="max-w-lg rounded-xl bg-popover p-4 text-popover-foreground ring-1 ring-foreground/10 backdrop:bg-black/50"
          onCancel={(event) => {
            event.preventDefault();
            resolvePendingUnitChange(false);
          }}
        >
          <h2 id={`${unitChangeId}-title`} className="font-semibold">
            {m.search_quantity_unit_change_title({}, options)}
          </h2>
          <p id={`${unitChangeId}-description`} className="mt-2 text-sm text-muted-foreground">
            {m.search_quantity_unit_change_message(
              { from: unitText(pendingUnitChange.from), to: unitText(pendingUnitChange.to) },
              options,
            )}
          </p>
          <p className="mt-2 text-xs text-muted-foreground">
            <code title={pendingUnitChange.from}>{pendingUnitChange.from ?? ''}</code>
            {' → '}
            <code title={pendingUnitChange.to}>{pendingUnitChange.to ?? ''}</code>
          </p>
          <div className="mt-4 flex justify-end gap-2">
            <Button type="button" variant="outline" autoFocus onClick={() => resolvePendingUnitChange(false)}>
              {m.search_quantity_unit_change_cancel({}, options)}
            </Button>
            <Button type="button" onClick={() => resolvePendingUnitChange(true)}>
              {m.search_quantity_unit_change_confirm({}, options)}
            </Button>
          </div>
        </dialog>
      )}
    </div>
  );
}

function PropertyFacetStatus({
  state,
  locale,
  busy,
  onRetry,
  canCheck,
  checking,
  statusRef,
  retryRef,
}: {
  state: Exclude<FacetState, { status: 'ready' }>;
  locale: string;
  busy: boolean;
  onRetry: (event?: ReactMouseEvent<HTMLButtonElement>) => void;
  canCheck: () => boolean;
  checking: boolean;
  statusRef: (node: HTMLElement | null) => void;
  retryRef: (node: HTMLButtonElement | null) => void;
}) {
  const options = { locale: locale as never };
  const waiting = useRetryWait(checking ? undefined : state.retryAt);
  return (
    <div
      ref={statusRef}
      role={state.status === 'preparing' ? 'status' : 'alert'}
      className="space-y-2 text-sm text-muted-foreground"
    >
      <p>
        {state.status === 'refused'
          ? m.refinement_refused({}, options)
          : state.status === 'preparing'
            ? m.search_reader_facets_not_ready({}, options)
            : state.status === 'restart'
              ? m.refinement_restart({}, options)
              : m.search_reader_facets_unavailable({}, options)}
      </p>
      {waiting && state.status !== 'refused' && state.status !== 'withheld' && (
        <p>{m.search_recovery_wait({}, options)}</p>
      )}
      {checking ? (
        <SearchProgress
          receipt={state}
          locale={locale}
          limit={12}
          delay={preparationDelay}
          retryAt={state.retryAt}
          read={onRetry}
          suspended={busy}
          canRead={canCheck}
        />
      ) : (
        state.status !== 'refused' &&
        state.status !== 'withheld' && (
          <Button ref={retryRef} type="button" variant="outline" size="sm" disabled={busy || waiting} onClick={onRetry}>
            {m.search_facet_retry({}, options)}
          </Button>
        )
      )}
    </div>
  );
}

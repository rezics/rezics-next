import { isBookCount } from '../../subject/book-count-properties';
import { bookCharacterBandLabel } from '../../subject/book-character-choices';
import type { DiscoveryFilterDocument } from '@rezics/filter';
import { ClientOnly } from '@tanstack/react-router';
import { NativeDisclosureSummary } from '@rezics/ui/native-disclosure';
import { ResponsiveDialog } from '@rezics/ui/responsive-dialog';
import { ChevronDown, Ellipsis, RefreshCw } from 'lucide-react';
import { isConditionEntityIdentifier } from '../condition-entity';
import { ResourceIdentifier } from '../../resource-identifier';
import { ResourceDetails } from '../../resource-details';
import { useMemo, useRef, useState } from 'react';
import type { Labels } from '../../subject/public-labels';
import { bookConditions, bookCriteriaType, isBookCountRange } from '../book-criteria-model';
import { countRangeLabel, tagLabels, useBookTagLabels } from '../book-criteria';
import { conditionConceptSuggestionFilter } from '../condition-targets';
import { searchRequiresCurrentReader } from '../scoped-search-lifetime';
import { conditionPresetCatalogue } from '../condition-preset-model';
import { ConditionPresetName, ConditionPresetInspection } from '../condition-preset';
import { requestLanguages } from '../../kernel/languages';
import {
  appliedFilterExpression,
  PredicateDescription,
  rangeDescription,
  type PredicatePresentation,
} from './predicate';
import type { ReactNode, Ref } from 'react';
import { Button, buttonVariants } from '@rezics/ui/shadcn/button';
import { cn } from '@rezics/ui/utils';
import { m } from '../../paraglide/messages.js';
import { locales } from '../../paraglide/runtime.js';
import type { SearchPageData } from '../search-query-contract';
import type { SearchLoaderDeps } from '../search-params';
import { languageDisplayName } from '../language-display-name';
import { localizedLabel } from '../results';
import { searchSortLabel } from '../sort';
import { resultFreshness } from './observation';
import { removeSearchResourceScope } from '../advanced-scope';
import { searchQuantityUnitText } from '../condition-quantity';

const refreshClass =
  'ui-touch-target flex h-auto min-h-10 max-w-full items-center gap-2 rounded-md px-2 text-start font-medium whitespace-normal wrap-anywhere hover:bg-muted';

type CriteriaProps = {
  state: SearchLoaderDeps;
  data: Pick<
    SearchPageData,
    | 'conditionMetadata'
    | 'hitTypes'
    | 'typeLabels'
    | 'typeChoices'
    | 'selectedFacetLabels'
    | 'refinementApplicability'
    | 'discovery'
  >;
  locale: string;
  bookTagNames?: Labels | undefined;
  technicalDetails?: ReactNode;
};

/** Result context always consumes the executed state, independently of the editable form. */
export function SearchCoverage({
  state,
  data,
  observation,
  locale,
  refreshHref,
  onRefresh,
  refreshRef,
  onFocus,
  actions,
  analysis,
  savedSearch,
  bookTagNames,
  technicalDetails,
}: CriteriaProps & {
  savedSearch?: boolean;
  observation: { as_of: string; freshness?: unknown } | undefined;
  refreshHref?: string;
  onRefresh?: (() => void) | undefined;
  refreshRef?: Ref<HTMLButtonElement> | undefined;
  onFocus?: ((button: HTMLButtonElement) => void) | undefined;
  actions?: (dismiss: (then: () => void) => void) => ReactNode;
  analysis?: ReactNode;
}) {
  const options = { locale: locales.find((value) => value === locale) ?? 'en' };
  const freshness = observation && resultFreshness(observation.freshness, observation.as_of);
  const indexStatus = freshness && (
    <p role="status" className="w-full">
      {freshness.state === 'current'
        ? m.search_context_current({}, options)
        : freshness.state === 'catching-up'
          ? m.search_context_catching_up({}, options)
          : m.search_context_unavailable({}, options)}
    </p>
  );
  const showStatus = freshness?.state === 'catching-up';
  return (
    <SearchOptions locale={locale} observed={!!observation} status={showStatus && indexStatus}>
      {(dismiss, open) => (
        <div data-search-criteria className="min-w-0 space-y-3 text-sm wrap-anywhere">
          <div className="grid min-w-0 items-center gap-1 text-foreground empty:hidden sm:grid-cols-2 *:h-auto *:min-h-10 *:justify-start *:gap-2 *:rounded-md *:border-transparent *:bg-transparent *:px-2 *:text-start *:whitespace-normal *:hover:bg-muted [&>.contents>button]:justify-start [&>.contents>button]:gap-2 [&>.contents>button]:rounded-md">
            {actions?.(dismiss)}
            {onRefresh && !state.cursor ? (
              <Button
                type="button"
                variant="ghost"
                className={refreshClass}
                ref={refreshRef}
                onClick={(event) => {
                  onFocus?.(event.currentTarget);
                  dismiss();
                  onRefresh();
                }}
              >
                <RefreshCw aria-hidden className="size-4" />
                {m.search_context_refresh({}, options)}
              </Button>
            ) : refreshHref ? (
              <a href={refreshHref} className={cn(buttonVariants({ variant: 'ghost' }), refreshClass)}>
                <RefreshCw aria-hidden className="size-4" />
                {m.search_context_refresh({}, options)}
              </a>
            ) : null}
          </div>
          {analysis}
          {!showStatus && indexStatus && <div className="text-muted-foreground">{indexStatus}</div>}
          {!observation ? (
            technicalDetails
          ) : savedSearch ? (
            open && <SavedSearchCriteria state={state} data={data} locale={locale} />
          ) : (
            <SearchCriteria
              state={state}
              data={data}
              locale={locale}
              bookTagNames={bookTagNames}
              technicalDetails={technicalDetails}
            />
          )}
        </div>
      )}
    </SearchOptions>
  );
}

/** A failed or pending result still offers editing and navigation, without asserting coverage. */
function SearchOptions({
  locale,
  observed,
  status,
  children,
}: {
  locale: string;
  observed: boolean;
  status?: ReactNode;
  children(dismiss: (then?: () => void) => void, open: boolean): ReactNode;
}) {
  const options = { locale: locales.find((value) => value === locale) ?? 'en' };
  const trigger = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  // On refresh the retry owner restores focus to results. Other actions return to this trigger first.
  const nextAction = useRef<(() => void) | null | undefined>(null);
  function dismiss(then?: () => void) {
    nextAction.current = then;
    setOpen(false);
  }
  function onSettled(shown: boolean) {
    if (shown || !nextAction.current) return;
    const run = nextAction.current;
    nextAction.current = null;
    // Wait for the outgoing dialog to release focus before opening the search editor.
    requestAnimationFrame(() => {
      const opener = trigger.current;
      if (!opener?.isConnected || opener.getAttribute('aria-expanded') !== 'false') return;
      const active = opener.ownerDocument.activeElement;
      if (active !== opener && active !== opener.ownerDocument.body) return;
      opener.focus({ preventScroll: true });
      run();
    });
  }
  const contents = children(dismiss, open);
  const shortLabel = ['zh-Hans', 'zh-Hant', 'ja', 'ko'].includes(locale);
  const title = m.search_context_about({}, options);
  return (
    <div
      data-search-options=""
      data-search-coverage={observed ? '' : undefined}
      className="min-w-0 max-w-full shrink-0 text-sm text-muted-foreground [overflow-wrap:anywhere]"
    >
      {status}
      <ClientOnly
        fallback={
          <details className="relative">
            <NativeDisclosureSummary>{title}</NativeDisclosureSummary>
            <div className="absolute end-0 z-20 max-h-[60dvh] w-96 max-w-[80vw] overflow-auto rounded-xl bg-popover p-3 shadow-lg">
              {contents}
            </div>
          </details>
        }
      >
        <Button
          type="button"
          ref={trigger}
          variant="ghost"
          size="sm"
          className="ui-touch-target -me-1 h-auto min-h-9 max-w-full gap-1 rounded-md px-1.5 text-[0.8125rem] whitespace-nowrap sm:gap-1.5 sm:px-2 sm:text-sm"
          aria-label={title}
          title={title}
          aria-haspopup="dialog"
          aria-expanded={open}
          onClick={() => {
            nextAction.current = null;
            setOpen(true);
          }}
        >
          <span className={!shortLabel ? '@max-[24rem]/toolbar:sr-only' : undefined}>{title}</span>
          <ChevronDown
            aria-hidden
            className={cn('size-3.5!', shortLabel ? '@max-[20rem]/toolbar:hidden' : '@max-[24rem]/toolbar:hidden')}
          />
          {!shortLabel && <Ellipsis aria-hidden className="hidden size-4 @max-[24rem]/toolbar:block" />}
        </Button>
        <ResponsiveDialog
          title={title}
          description={null}
          closeLabel={m.post_sections_close({}, options)}
          className="sm:max-w-lg"
          finalFocus={() => nextAction.current !== undefined && (trigger.current ?? false)}
          open={open}
          onOpenChange={setOpen}
          onOpenChangeComplete={onSettled}
        >
          {contents}
        </ResponsiveDialog>
      </ClientOnly>
    </div>
  );
}

// Mount only while the ready Feed explanation is open. Reopening must not reuse withdrawn names.
function SavedSearchCriteria({ state, data, locale }: CriteriaProps) {
  const book = bookCriteriaType(state) === 'schema:Book' && !searchRequiresCurrentReader(state);
  const statement = (
    data.refinementApplicability ?? (data.discovery?.status === 'ready' ? data.discovery.page.applicability : undefined)
  )?.statement;
  const names = useBookTagLabels(
    bookConditions(book ? state.condition : undefined).tags,
    book &&
      !!data.conditionMetadata?.digest &&
      (statement === 'all' || statement === 'partial') &&
      !!conditionConceptSuggestionFilter(data.conditionMetadata),
  );
  return <SearchCriteria state={state} data={data} locale={locale} bookTagNames={names} />;
}

/** Keep the editable Feed name separate from the executed Search explanation. */
export function SearchCriteria({
  state,
  data,
  locale,
  bookTagNames,
  technicalDetails,
  confirmation,
}: CriteriaProps & { confirmation?: boolean }) {
  const options = { locale: locales.find((value) => value === locale) ?? 'en' };
  const book = bookTagNames && !searchRequiresCurrentReader(state) && bookCriteriaType(state);
  const { tags, bands, bandClause } = bookConditions(book === 'schema:Book' ? state.condition : undefined, {
    lengths: true,
  });
  const tagLabel = bookTagNames && tagLabels(tags, bookTagNames, options);
  const clauseLabels = new Map<DiscoveryFilterDocument, string>();
  if (tagLabel) for (const tag of tags) clauseLabels.set(tag.clause, tagLabel(tag));
  if (bands && bandClause) {
    const choices = new Intl.ListFormat(options.locale, { type: 'disjunction' });
    clauseLabels.set(
      bandClause,
      m.search_book_characters({}, options) +
        ' ' +
        choices.format(bands.map((band) => bookCharacterBandLabel(band, options.locale))),
    );
  }
  const unitMessages = {
    missing: () => m.search_quantity_unit_missing({}, options),
    unitless: () => m.search_quantity_unitless_count({}, options),
    marker: (unit: string) => m.search_quantity_unit_marker({ unit }, options),
    notAdmitted: (unit: string) => m.search_quantity_unit_not_admitted({ unit }, options),
    unavailable: (unit: string) => m.search_quantity_unit_label_unavailable({ unit }, options),
  };
  const scope = state.resourceScope;
  const localized = (labels: Record<string, string> | undefined, id: string, peers?: readonly string[]) => {
    const label = localizedLabel(labels ?? {}, locale);
    return label.text.trim() ? (
      <span lang={label.lang}>{label.text}</span>
    ) : (
      <ResourceIdentifier value={id} locale={locale} peers={peers} />
    );
  };
  const propertyName = (id: string) =>
    id === 'type' ? m.search_subject_types({}, options) : localized(data.conditionMetadata?.properties[id]?.labels, id);
  const unitText = (property: string, unit: string | undefined) => {
    const definition = data.conditionMetadata?.properties[property];
    return definition?.datatype === 'quantity'
      ? searchQuantityUnitText(unit, definition.units ?? [], locale, unitMessages)
      : unit;
  };
  const catalogueType = (id: string) => {
    const labels = data.conditionMetadata?.types[id]?.labels ?? (state.type === id ? data.typeLabels : undefined);
    return localized(labels, id);
  };
  const discoveryType = (id: string) => {
    const labels = data.hitTypes[id] ?? data.typeChoices.find((choice) => choice.id === id)?.labels;
    return localized(labels, id, state.kinds);
  };
  const value = (propertyId: string, id: string) => {
    if (propertyId === 'type' && data.conditionMetadata?.types[id]) return catalogueType(id);
    const label = data.selectedFacetLabels[propertyId]?.[id];
    return label?.text.trim() ? (
      <span lang={label.lang}>{label.text}</span>
    ) : isConditionEntityIdentifier(id) ? (
      <ResourceIdentifier value={id} locale={locale} peers={state.facets[propertyId]} />
    ) : (
      <span>{id}</span>
    );
  };
  const presentation: PredicatePresentation = {
    clauseLabels,
    property: propertyName,
    catalogueType,
    discoveryType,
    value,
    conceptScheme: (id) => <span>{id}</span>,
  };
  const reference = (id: string) => <ResourceIdentifier value={id} locale={locale} full />;
  const technicalValue = (id: string) =>
    isConditionEntityIdentifier(id) ? reference(id) : <code className="break-all">{id}</code>;
  const technicalPresentation: PredicatePresentation = {
    property: reference,
    catalogueType: reference,
    discoveryType: reference,
    value: (_propertyId, id) => technicalValue(id),
    conceptScheme: reference,
  };
  const invalidPredicateInput =
    state.invalidInput?.key === 'filter' ||
    state.invalidInput?.key === 'condition' ||
    state.invalidInput?.key.startsWith('r.') === true;
  const presets = useMemo(
    () => (data.conditionMetadata ? conditionPresetCatalogue(data.conditionMetadata, locale) : undefined),
    [data.conditionMetadata, locale],
  );
  const saved = (id: string) => (
    <div key={JSON.stringify([id, locale, data.conditionMetadata?.digest, state])}>
      {m.condition_saved_filter_reference({}, options)}:{' '}
      {presets ? (
        <>
          <ConditionPresetName id={id} catalogue={presets} />
          <ConditionPresetInspection key={id} id={id} catalogue={presets} locale={locale} />
        </>
      ) : (
        m.condition_saved_filter_unavailable_reference({ id }, options)
      )}
    </div>
  );
  const languages = state.languages ?? requestLanguages(locale);
  const remainingFilter = invalidPredicateInput ? undefined : removeSearchResourceScope(state.filter);
  const resourcePredicate = remainingFilter ? appliedFilterExpression(remainingFilter) : undefined;
  const unsupportedFilter = Boolean(remainingFilter && !resourcePredicate);
  const invalidPredicate = invalidPredicateInput || unsupportedFilter;
  const scopeText = scope
    ? scope.kind === 'realm'
      ? m.realm_resource_label({}, options)
      : m.library_following_kind_collection({}, options)
    : state.invalidInput || unsupportedFilter
      ? m.search_context_scope_unavailable({}, options)
      : state.filter || state.condition
        ? m.search_context_scope_filtered({}, options)
        : m.header_search_global({}, options);
  const technicalLanguages = languages.join(', ');
  const preferences = (
    <p>
      {m.search_context_languages(
        {
          languages: languages.length
            ? languages.map((tag) => languageDisplayName(tag, locale)).join(', ')
            : m.search_context_default_languages({}, options),
        },
        options,
      )}
    </p>
  );
  return (
    <>
      {state.query && (
        <p className={confirmation ? 'font-medium' : undefined}>
          {m.search_context_query({ query: state.query }, options)}
        </p>
      )}
      {!confirmation && (
        <p>
          {m.search_context_scope({ scope: scopeText }, options)}
          {scope && (
            <>
              {' '}
              <ResourceIdentifier value={scope.id} locale={locale} label={scopeText} />
            </>
          )}
        </p>
      )}
      {!confirmation && preferences}
      {state.type && !confirmation && (
        <p>
          {m.search_context_catalogue_type({}, options)} {catalogueType(state.type)}
        </p>
      )}
      {!!state.kinds?.length && (
        <p>
          {m.search_context_exact_type({}, options)}{' '}
          {state.kinds.map((id, index) => (
            <span key={id}>
              {index ? ', ' : ''}
              {discoveryType(id)}
            </span>
          ))}
        </p>
      )}
      <ul className="min-w-0 break-words empty:hidden">
        {Object.entries(state.facets).map(([propertyId, values]) => (
          <li key={propertyId}>
            {propertyName(propertyId)}:{' '}
            {values.map((item, index) => (
              <span key={index}>
                {index ? ', ' : ''}
                {value(propertyId, item)}
              </span>
            ))}
          </li>
        ))}
        {Object.entries(state.ranges ?? {}).map(([propertyId, range]) => (
          <li key={propertyId}>
            {book && isBookCount(propertyId) && isBookCountRange(range) ? (
              countRangeLabel(propertyId, range, options, false).text
            ) : (
              <>
                {propertyName(propertyId)}: {rangeDescription(range, locale, (unit) => unitText(propertyId, unit))}
              </>
            )}
          </li>
        ))}
      </ul>
      {state.condition && (
        <PredicateDescription
          value={state.condition}
          locale={locale}
          presentation={presentation}
          unitText={unitText}
          saved={saved}
        />
      )}
      {resourcePredicate && (
        <PredicateDescription
          value={resourcePredicate}
          locale={locale}
          presentation={presentation}
          unitText={unitText}
          saved={saved}
        />
      )}
      {state.sort === 'rating' && !state.ratingPopulation && <p>{m.rating_public_ordering({}, options)}</p>}
      {state.sort === 'rating' && state.ratingPopulation && (
        <p>
          {m.search_population_label({}, options)} ·{' '}
          <ResourceIdentifier value={state.ratingPopulation} locale={locale} />{' '}
          {m.search_population_order_help({}, options)}
        </p>
      )}
      {invalidPredicate && <p>{m.search_context_predicate_unavailable({}, options)}</p>}
      {!confirmation && state.cursor && <p>{m.search_context_refresh_help({}, options)}</p>}
      <div className={confirmation ? 'flex items-start gap-2 pt-1 text-muted-foreground' : 'contents'}>
        {confirmation && (
          <div className="min-w-0 flex-1">
            <p>
              {state.type && <>{catalogueType(state.type)} · </>}
              {m.search_sort_label({}, options)} · {searchSortLabel(state.sort ?? 'relevance', options, state)}
            </p>
            {preferences}
          </div>
        )}
        {technicalDetails || (
          <ResourceDetails label={m.search_context_technical_details({}, options)} locale={locale}>
            <div className="mt-2 min-w-0 space-y-2 [overflow-wrap:anywhere]">
              {state.type && (
                <p>
                  {m.search_context_catalogue_type({}, options)} {reference(state.type)}
                </p>
              )}
              {!!state.kinds?.length && (
                <p>
                  {m.search_context_exact_type({}, options)}{' '}
                  {state.kinds.map((id) => (
                    <span key={id} className="me-1">
                      {reference(id)}
                    </span>
                  ))}
                </p>
              )}
              <p>
                {m.search_context_languages(
                  { languages: technicalLanguages || m.search_context_default_languages({}, options) },
                  options,
                )}
              </p>
              <ul className="min-w-0 space-y-1 empty:hidden">
                {Object.entries(state.facets).map(([propertyId, values]) => (
                  <li key={propertyId}>
                    {reference(propertyId)}:{' '}
                    {values.map((id) => (
                      <span key={id} className="me-1">
                        {technicalValue(id)}
                      </span>
                    ))}
                  </li>
                ))}
                {Object.entries(state.ranges ?? {}).map(([propertyId, range]) => (
                  <li key={propertyId}>
                    {reference(propertyId)}: <code className="break-all">{JSON.stringify(range)}</code>
                  </li>
                ))}
              </ul>
              {state.condition && (
                <PredicateDescription value={state.condition} locale={locale} presentation={technicalPresentation} />
              )}
              {resourcePredicate && (
                <PredicateDescription value={resourcePredicate} locale={locale} presentation={technicalPresentation} />
              )}
            </div>
          </ResourceDetails>
        )}
      </div>
    </>
  );
}

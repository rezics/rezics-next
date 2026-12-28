import { NativeDisclosureSummary } from '@rezics/ui/native-disclosure';
import type { SearchLoaderDeps } from './search-params';
import { discoverySearchHref, searchFormFields } from './search-params';
import { useEffect, useId, useState } from 'react';
import { RealmPicker, nativeRealms, type RealmChoice } from '../community/realm-picker';
import { m } from '../paraglide/messages.js';
import { Button } from '@rezics/ui/shadcn/button';
import { Field, FieldLabel } from '@rezics/ui/shadcn/field';
import { GetChoiceField } from './get-choice-field';
import { RatingPopulationControl } from './rating-population-control';
import {
  RATING_POPULATION_FIELD,
  type RealmRatingPopulationOption,
  type RealmRatingReadiness,
} from './rating-population';
import { changeRatingOrder } from './rating-order-state';
import { collectionBlocksApply } from './search-scope-restart';

/** Reuse the public GET representation; changing order starts a fresh hit traversal. */
export function searchSortHref(
  locale: string,
  state: SearchLoaderDeps & { ratingPopulation?: string | undefined },
  sort: 'relevance' | 'rating' | 'distance',
  ratingPopulation?: string | null,
): string {
  const next = changeRatingOrder(state, sort, ratingPopulation);
  return discoverySearchHref(locale, { ...state, ...next, ratingPopulation: next.ratingPopulation });
}

function RatingOrderHelp({
  id,
  locale,
  ratingPopulation,
}: {
  id: string;
  locale: string;
  ratingPopulation?: string | undefined;
}) {
  const options = { locale: locale as never };
  return (
    <>
      <p id={id} className="mt-2 max-w-prose px-2">
        {m.search_population_help({}, options)}
      </p>
      {!ratingPopulation && (
        <p className="mt-1 max-w-prose px-2 text-muted-foreground">{m.rating_public_ordering({}, options)}</p>
      )}
    </>
  );
}

/** Native GET owns application and recovery, including when JavaScript is available.
 * The form holds a pending pair until deliberate submission; no field change navigates.
 * Replacing the executed observation remounts its controls, permanently retiring old edits.
 */
export function SearchSort({
  sort,
  locale,
  query,
  type,
  facets,
  state,
  ratingPopulations,
  ratingPopulation,
  ratingReadiness,
  viewer,
  confirmed,
  disabled = false,
  formAction,
  hrefForState,
  onNavigate,
  onApply,
}: {
  sort: 'relevance' | 'rating' | 'distance';
  locale: string;
  query: string;
  type?: string | undefined;
  facets: Record<string, string[]>;
  state?: SearchLoaderDeps | undefined;
  /** Authorized choices supplied by the native Search owner; never inferred from resource membership. */
  ratingPopulations?: readonly RealmRatingPopulationOption[] | undefined;
  /** The committed canonical population query value, independent of state.filter. */
  ratingPopulation?: string | undefined;
  /** The authentic native Search outcome for the committed Realm rating basis. */
  ratingReadiness?: RealmRatingReadiness | undefined;
  viewer?: string | null | undefined;
  confirmed?: boolean | undefined;
  disabled?: boolean;
  formAction?: string | undefined;
  hrefForState?: ((state: SearchLoaderDeps) => string) | undefined;
  onApply?: () => void;
  onNavigate?: ((href: string) => void) | undefined;
}) {
  const sortId = useId();
  const [picking, setPicking] = useState(false);
  const [order, setOrder] = useState<string>(sort);
  const [choice, setChoice] = useState<RealmChoice | null | undefined>();
  const [resolved, setResolved] = useState<RealmChoice>();
  const picker =
    viewer !== undefined &&
    !ratingPopulations &&
    !ratingReadiness &&
    state?.resourceScope?.kind !== 'realm' &&
    !state?.geo;
  useEffect(() => {
    if (!picker || !confirmed || !ratingPopulation) return;
    const abort = new AbortController();
    void nativeRealms.find(viewer, { realmId: ratingPopulation }, abort.signal).then(
      (realm) => {
        if (!abort.signal.aborted && realm?.realmId === ratingPopulation) setResolved({ ...realm, viewer });
      },
      () => undefined,
    );
    return () => abort.abort();
  }, [picker, confirmed, ratingPopulation, viewer]);
  const original =
    ratingPopulation && picker
      ? confirmed && resolved?.viewer === viewer && resolved.realmId === ratingPopulation
        ? resolved
        : { viewer, realmId: ratingPopulation, title: '', address: null }
      : null;
  const population = choice === undefined ? original : choice;
  const selecting = picker && picking;
  const showPicker = picker && (order === 'rating' || !!population || picking);
  const stacked = showPicker || !!ratingPopulation;
  const populationHelpId = useId();
  const messageLocale = { locale: locale as never };
  const action = new URL(formAction ?? `/${locale}/search`, 'https://rezics.invalid');
  const blocked =
    collectionBlocksApply(state ?? {}) ||
    action.searchParams.getAll('filter').some((filter) => collectionBlocksApply({ filter }));
  const conflictId = blocked ? `${sortId}-collection` : undefined;
  const firstPage = {
    ...state,
    query,
    type,
    facets,
    cursor: undefined,
    sort: sort === 'relevance' ? undefined : sort,
    ratingPopulation,
  };
  return (
    <form
      data-search-order-form
      key={JSON.stringify([
        locale,
        state,
        query,
        type,
        facets,
        sort,
        ratingPopulation,
        ratingPopulations,
        ratingReadiness,
        disabled,
      ])}
      method="get"
      action={action.pathname}
      onSubmit={(event) => {
        if (disabled || blocked || selecting) {
          event.preventDefault();
          return;
        }
        if (!hrefForState || !onNavigate) return;
        event.preventDefault();
        const params = new FormData(event.currentTarget);
        const population = params.get(RATING_POPULATION_FIELD);
        const selected = params.get('sort');
        const next = changeRatingOrder(
          firstPage,
          selected === 'rating' || selected === 'distance' ? selected : 'relevance',
          typeof population === 'string' ? population || null : undefined,
        );
        onApply?.();
        onNavigate(hrefForState({ ...firstPage, ...next, ratingPopulation: next.ratingPopulation }));
      }}
      className={`grid w-full min-w-0 grid-cols-2 items-start gap-2 sm:grid-cols-[auto_minmax(0,24rem)_auto] sm:justify-end ${stacked ? 'max-sm:[&>div]:col-span-2' : ''}`}
    >
      {[...action.searchParams].map(([name, value], occurrence) => (
        <input key={JSON.stringify([name, occurrence])} type="hidden" name={name} value={value} />
      ))}
      <Field orientation="vertical" className="min-w-0 gap-1">
        <FieldLabel htmlFor={sortId} className="text-sm text-muted-foreground">
          {m.search_sort_label({}, messageLocale)}
        </FieldLabel>
        <GetChoiceField
          id={sortId}
          {...(conflictId && { 'aria-describedby': conflictId })}
          name={disabled ? undefined : 'sort'}
          disabled={disabled}
          onValueChange={setOrder}
          defaultValue={sort === 'relevance' ? '' : sort}
          items={[
            {
              value: '',
              label: (!query && state?.resourceScope?.kind === 'collection'
                ? m.release_search_sort_name
                : m.search_sort_relevance)({}, messageLocale),
            },
            ...((!state?.geo && state?.resourceScope?.kind !== 'realm') || sort === 'rating'
              ? [{ value: 'rating', label: m.search_sort_rating({}, messageLocale) }]
              : []),
            ...(state?.geo?.window.kind === 'radius' || sort === 'distance'
              ? [{ value: 'distance', label: m.search_sort_distance({}, messageLocale) }]
              : []),
          ]}
        />
      </Field>
      {picker ? (
        <div className="min-w-0 max-sm:col-span-2">
          <input type="hidden" name={RATING_POPULATION_FIELD} value={population?.realmId ?? ''} />
          {showPicker && (
            <RealmPicker
              viewer={viewer}
              label={m.search_population_label({}, messageLocale)}
              emptyLabel={m.search_population_global({}, messageLocale)}
              value={population}
              disabled={disabled}
              onEditingChange={setPicking}
              onValueChange={setChoice}
            />
          )}
        </div>
      ) : (
        !state?.geo && (
          <RatingPopulationControl
            locale={locale}
            helpId={conflictId ? `${populationHelpId} ${conflictId}` : populationHelpId}
            populations={ratingPopulations}
            selectedPopulationId={ratingPopulation}
            readiness={ratingReadiness}
            restartHref={hrefForState?.(firstPage) ?? searchSortHref(locale, firstPage, sort, ratingPopulation)}
            disabled={disabled}
          />
        )
      )}
      {disabled && sort !== 'relevance' && <input type="hidden" name="sort" value={sort} />}
      {state &&
        searchFormFields({
          syntax: state.syntax,
          kinds: state.kinds,
          language: state.languages,
          filter: state.filter,
          geo: state.geo ? JSON.stringify(state.geo) : undefined,
          resourceScope: state.resourceScope,
          condition: state.condition ? JSON.stringify(state.condition) : undefined,
          ...Object.fromEntries(
            Object.entries(state.ranges ?? {}).map(([property, range]) => [`r.${property}`, JSON.stringify(range)]),
          ),
        }).map(([name, value], occurrence) => (
          <input key={JSON.stringify([name, occurrence])} type="hidden" name={name} value={value} />
        ))}
      {query && <input type="hidden" name="q" value={query} />}
      {type && <input type="hidden" name="type" value={type} />}
      {Object.entries(facets).flatMap(([property, values]) =>
        values.map((value, occurrence) => (
          <input key={JSON.stringify([property, occurrence])} type="hidden" name={`f.${property}`} value={value} />
        )),
      )}
      <Button
        type="submit"
        variant="outline"
        disabled={disabled || blocked || selecting}
        aria-describedby={conflictId}
        className={`col-start-2 justify-self-end sm:col-start-3 sm:row-start-1 sm:mt-6 ${stacked ? 'row-start-3' : 'row-start-2'}`}
      >
        {m.search_sort_submit_button({}, messageLocale)}
      </Button>
      {order === 'rating' && (picker ? population : ratingPopulation) && (
        <p className="col-span-full max-w-prose text-sm text-muted-foreground">
          {m.search_population_order_help({}, messageLocale)}
        </p>
      )}
      {!state?.geo && (
        <details className="col-span-full min-w-0 self-center text-sm text-muted-foreground">
          <NativeDisclosureSummary className="cursor-pointer content-center rounded-sm px-1 hover:bg-muted focus-visible:outline-2 focus-visible:outline-ring">
            {m.search_reader_rating_help_title({}, messageLocale)}
          </NativeDisclosureSummary>
          <RatingOrderHelp
            id={populationHelpId}
            locale={locale}
            ratingPopulation={picker ? population?.realmId : ratingPopulation}
          />
        </details>
      )}
      {blocked && (
        <p id={conflictId} className="col-span-full max-w-prose text-sm text-muted-foreground">
          {m.search_collection_apply_blocked({}, messageLocale)}
        </p>
      )}
    </form>
  );
}

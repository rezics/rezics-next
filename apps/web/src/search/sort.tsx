import { useHydrated } from '@tanstack/react-router';
import { NativeDisclosureSummary } from '@rezics/ui/native-disclosure';
import { ResponsiveDialog } from '@rezics/ui/responsive-dialog';
import { Button } from '@rezics/ui/shadcn/button';
import { SortOption, SortSelector } from '@rezics/ui/sort-selector';
import { ToolbarButton } from '@rezics/ui/toolbar';
import { cn } from '@rezics/ui/utils';
import { ChevronRight } from 'lucide-react';
import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { RealmPicker, nativeRealms, type RealmChoice } from '../community/realm-picker';
import { m } from '../paraglide/messages.js';
import type { Locale } from '../paraglide/runtime.js';
import { changeRatingOrder, type RatingOrder } from './rating-order-state';
import {
  RATING_POPULATION_FIELD,
  supportedRealmRatingPopulations,
  type RealmRatingPopulationOption,
  type RealmRatingReadiness,
} from './rating-population';
import { RatingPopulationControl } from './rating-population-control';
import { discoverySearchHref, discoverySearchParams, type SearchLoaderDeps } from './search-params';
import { collectionBlocksApply, mixedKinds } from './search-scope-restart';

export function searchSortLabel(sort: RatingOrder, options: { locale: Locale }, state?: SearchLoaderDeps) {
  if (sort === 'rating' && state?.ratingPopulation)
    return `${m.search_sort_rating({}, options)} · ${m.realm_resource_label({}, options)}`;
  return {
    relevance:
      !state?.query && state?.resourceScope?.kind === 'collection'
        ? m.release_search_sort_name
        : m.search_sort_relevance,
    rating: m.search_sort_rating,
    distance: m.search_sort_distance,
  }[sort]({}, options);
}

type SearchSortProps = {
  sort: RatingOrder;
  locale: string;
  query: string;
  type?: string | undefined;
  facets: Record<string, string[]>;
  state?: SearchLoaderDeps | undefined;
  /** Authorized choices supplied by the native Search owner, independent of resource membership. */
  ratingPopulations?: readonly RealmRatingPopulationOption[] | undefined;
  ratingPopulation?: string | undefined;
  ratingReadiness?: RealmRatingReadiness | undefined;
  viewer?: string | null | undefined;
  confirmed?: boolean | undefined;
  disabled?: boolean;
  className?: string | undefined;
  formAction?: string | undefined;
  hrefForState?: ((state: SearchLoaderDeps) => string) | undefined;
  onNavigate?: ((href: string) => void) | undefined;
};

/** A different order or population starts a fresh traversal. The current link keeps its window. */
export function searchSortHref(
  locale: string,
  state: SearchLoaderDeps,
  sort: RatingOrder,
  ratingPopulation?: string | null,
  hrefForState = (next: SearchLoaderDeps) => discoverySearchHref(locale, next),
): string {
  const next = changeRatingOrder(state, sort, ratingPopulation);
  return hrefForState({ ...state, ...next, ratingPopulation: next.ratingPopulation });
}

type RatingFormProps = Pick<
  SearchSortProps,
  'locale' | 'viewer' | 'confirmed' | 'ratingPopulations' | 'ratingReadiness'
> & {
  state: SearchLoaderDeps;
  action: URL;
  restartHref: string;
  initialPopulation?: string | undefined;
  apply?: ((population: string | null) => void) | undefined;
};

/** Only the rating basis needs a draft. The directory's own confirmation does not run the search. */
function RatingForm({
  state,
  locale,
  action,
  restartHref,
  viewer,
  confirmed,
  ratingPopulations,
  ratingReadiness,
  initialPopulation,
  apply,
}: RatingFormProps) {
  const options = { locale: locale as Locale };
  const help = useId();
  const [picking, setPicking] = useState(false);
  const [choice, setChoice] = useState<RealmChoice | null | undefined>(initialPopulation === '' ? null : undefined);
  const [resolved, setResolved] = useState<RealmChoice>();
  const selected = state.ratingPopulation;
  const [listed, setListed] = useState(initialPopulation ?? selected ?? '');
  useEffect(() => {
    if (viewer === undefined || !confirmed || !selected) return;
    const abort = new AbortController();
    void nativeRealms.find(viewer, { realmId: selected }, abort.signal).then(
      (realm) => {
        if (!abort.signal.aborted && realm?.realmId === selected) setResolved({ ...realm, viewer });
      },
      () => undefined,
    );
    return () => abort.abort();
  }, [viewer, confirmed, selected]);
  const original =
    selected && viewer !== undefined
      ? confirmed && resolved?.viewer === viewer && resolved.realmId === selected
        ? resolved
        : { viewer, realmId: selected, title: '', address: null }
      : null;
  const population = choice === undefined ? original : choice;
  const realm = viewer === undefined ? listed : population?.realmId;
  const fields = discoverySearchParams({ ...state, cursor: undefined, sort: 'rating', ratingPopulation: undefined });
  return (
    <form
      data-search-order-form
      method="get"
      action={action.pathname}
      onSubmit={(event) => {
        if (!apply && !picking) return;
        event.preventDefault();
        if (picking) return;
        const value = new FormData(event.currentTarget).get(RATING_POPULATION_FIELD);
        if (typeof value === 'string') apply?.(value || null);
      }}
      className="grid min-w-0 gap-3 text-sm"
    >
      {[...action.searchParams, ...fields].map(([name, value], index) => (
        <input key={index} type="hidden" name={name} value={value} />
      ))}
      {viewer !== undefined ? (
        <>
          <input type="hidden" name={RATING_POPULATION_FIELD} value={population?.realmId ?? ''} />
          <RealmPicker
            viewer={viewer}
            label={m.search_population_label({}, options)}
            emptyLabel={m.search_population_global({}, options)}
            value={population}
            onEditingChange={setPicking}
            onValueChange={setChoice}
          />
        </>
      ) : (
        <RatingPopulationControl
          locale={locale}
          helpId={help}
          populations={ratingPopulations}
          selectedPopulationId={selected}
          initialPopulation={initialPopulation}
          onValueChange={setListed}
          readiness={ratingReadiness}
          restartHref={restartHref}
        />
      )}
      {realm && <p className="text-muted-foreground">{m.search_population_order_help({}, options)}</p>}
      <details className="min-w-0 text-muted-foreground">
        <NativeDisclosureSummary>{m.search_reader_rating_help_title({}, options)}</NativeDisclosureSummary>
        <p id={help} className="mt-2">
          {m.search_population_help({}, options)}
        </p>
        {!realm && <p className="mt-1">{m.rating_public_ordering({}, options)}</p>}
      </details>
      <Button type="submit" disabled={picking} className="ui-touch-target justify-self-end">
        {m.search_sort_submit_button({}, options)}
      </Button>
    </form>
  );
}

/** Retire a pending population and any privately resolved label with its executed observation. */
export function SearchSort(props: SearchSortProps) {
  const { state, query, type, facets, sort, locale, viewer, ratingPopulations, ratingPopulation, ratingReadiness } =
    props;
  const executed = {
    ...state,
    query,
    type,
    facets,
    cursor: state?.cursor,
    sort: sort === 'relevance' ? undefined : sort,
    ratingPopulation: ratingPopulation ?? state?.ratingPopulation,
  };
  return (
    <OrderChoices
      dialogOwner={JSON.stringify({
        locale,
        executed,
        viewer,
        ratingPopulations,
        ratingReadiness,
        confirmed: props.confirmed,
        disabled: props.disabled,
      })}
      {...props}
      state={executed}
    />
  );
}

function OrderChoices({
  dialogOwner,
  state,
  sort,
  locale,
  viewer,
  confirmed,
  ratingPopulations,
  ratingReadiness,
  disabled,
  className,
  formAction,
  hrefForState,
  onNavigate,
}: SearchSortProps & { state: SearchLoaderDeps; dialogOwner: string }) {
  const hydrated = useHydrated();
  const trigger = useRef<HTMLButtonElement>(null);
  const fallback = useRef<HTMLDetailsElement>(null);
  // Navigation closes the menu. Only the population editor belongs to a particular observation.
  const [dialog, setDialog] = useState<{ owner: string; initialPopulation?: string }>();
  if (dialog && dialog.owner !== dialogOwner) setDialog(undefined);
  const setOpen = (open: boolean) => setDialog(open ? { owner: dialogOwner } : undefined);
  const warning = useId();
  const options = { locale: locale as Locale };
  const label = m.search_sort_label({}, options);
  const current = searchSortLabel(sort, options, state);
  const action = new URL(formAction ?? `/${locale}/search`, 'https://rezics.invalid');
  const blocked =
    collectionBlocksApply(state) ||
    action.searchParams.getAll('filter').some((filter) => collectionBlocksApply({ filter }));
  const rating = !state.geo && state.resourceScope?.kind !== 'realm';
  const mixed = mixedKinds(state);
  const choices: RatingOrder[] = ['relevance'];
  if (rating && !(state.ratingPopulation && mixed)) choices.push('rating');
  if (state.geo?.window.kind === 'radius') choices.push('distance');
  const picker = viewer !== undefined && !ratingPopulations && !ratingReadiness;
  const hasPopulation = !!state.ratingPopulation || supportedRealmRatingPopulations(ratingPopulations).length > 0;
  const canChoose = rating && !mixed && (picker || hasPopulation);
  // Pick up a browser edit made in the native GET fallback before scripts arrived.
  useLayoutEffect(() => {
    const field = fallback.current?.querySelector<HTMLSelectElement>(`select[name="${RATING_POPULATION_FIELD}"]`);
    if (!field || field.value === (state.ratingPopulation ?? '')) return;
    setDialog({ owner: dialogOwner, initialPopulation: field.value });
  }, [state.ratingPopulation, dialogOwner]);

  if (choices.length === 1 && sort === 'relevance' && !blocked) return null;
  const button = (
    <ToolbarButton
      ref={trigger}
      data-slot="sort-selector"
      data-search-order={sort}
      label={current}
      aria-label={`${label} ${current}`}
      aria-describedby={blocked ? warning : undefined}
      disabled={!!disabled || blocked}
      disclosure
      className={cn('ui-touch-target h-auto max-w-full gap-1 px-1 whitespace-normal', className)}
    />
  );
  if (disabled || blocked)
    return (
      <>
        {button}
        {blocked && (
          <span id={warning} className="sr-only">
            {m.search_collection_apply_blocked({}, options)}
          </span>
        )}
      </>
    );

  // Embedded catalogues retain their own path and shelf parameters independently of the Search cursor.
  const hrefFor =
    hrefForState ??
    ((next: SearchLoaderDeps) => {
      const params = new URLSearchParams([...action.searchParams, ...discoverySearchParams(next)]);
      return `${action.pathname}${params.size ? `?${params}` : ''}`;
    });
  const href = (order: RatingOrder) => searchSortHref(locale, state, order, undefined, hrefFor);
  const form = canChoose && (
    <RatingForm
      key={dialogOwner}
      state={state}
      locale={locale}
      action={action}
      restartHref={hrefFor({ ...state, cursor: undefined })}
      initialPopulation={dialog?.initialPopulation}
      viewer={hydrated && picker ? viewer : undefined}
      confirmed={confirmed}
      ratingPopulations={ratingPopulations}
      ratingReadiness={ratingReadiness}
      apply={
        onNavigate &&
        ((population) => {
          setOpen(false);
          onNavigate(searchSortHref(locale, { ...state, cursor: undefined }, 'rating', population, hrefFor));
        })
      }
    />
  );
  if (!hydrated)
    return (
      <details ref={fallback} className={cn('relative', className)}>
        <NativeDisclosureSummary aria-label={`${label} ${current}`}>{current}</NativeDisclosureSummary>
        <div className="absolute end-0 z-20 grid max-h-[60dvh] w-max max-w-[80vw] gap-2 overflow-auto rounded-xl bg-popover p-3 shadow-lg">
          {choices.map((order) => (
            <a
              key={order}
              href={href(order)}
              aria-current={sort === order ? 'page' : undefined}
              className="ui-touch-target"
            >
              {searchSortLabel(order, options, state)}
            </a>
          ))}
          {hasPopulation && form}
        </div>
      </details>
    );

  return (
    <>
      <SortSelector label={label} current={current} trigger={button} navigationAddress={href(sort)} closeOnNavigation>
        {choices.map((order) => (
          <SortOption
            key={order}
            selected={sort === order}
            link={
              <a
                href={href(order)}
                onClick={(event) => {
                  if (
                    event.defaultPrevented ||
                    event.button !== 0 ||
                    event.metaKey ||
                    event.ctrlKey ||
                    event.altKey ||
                    event.shiftKey
                  )
                    return;
                  if (!onNavigate) return;
                  event.preventDefault();
                  if (sort !== order) {
                    // A route selection dismisses the menu without returning focus. This control stays in place.
                    trigger.current?.focus({ preventScroll: true });
                    onNavigate(event.currentTarget.getAttribute('href')!);
                  }
                }}
              />
            }
          >
            {searchSortLabel(order, options, state)}
          </SortOption>
        ))}
        {canChoose && (
          <SortOption selected={false} onSelect={() => setOpen(true)}>
            {m.search_population_label({}, options)} <ChevronRight aria-hidden className="inline size-4" />
          </SortOption>
        )}
      </SortSelector>
      {canChoose && (
        <ResponsiveDialog
          open={dialog?.owner === dialogOwner}
          onOpenChange={setOpen}
          title={m.search_sort_rating({}, options)}
          description={null}
          closeLabel={m.post_sections_close({}, options)}
          className="sm:max-w-sm"
          finalFocus={() => trigger.current ?? false}
        >
          {form}
        </ResponsiveDialog>
      )}
    </>
  );
}

import { useEffect, useId, useRef, useState, type FormEvent } from 'react';
import { useRouter, useRouterState } from '@tanstack/react-router';
import { getLocale } from '../paraglide/runtime.js';
import { m } from '../paraglide/messages.js';
import type { CollectionFilterParams } from './collection-filter-params';
import type { FilterDocument } from '@rezics/filter';
import { collectionFilterAddress } from './collection-filter-params';
import { CollectionFilterAddressState } from './collection-filter-address-state';
import {
  collectionFacetRequest,
  loadCollectionFacetValues,
  type CollectionFacetLoader,
} from './collection-facet-values';
import { requestLanguages } from '../kernel/languages';
import { Exposure } from '../kernel/exposure';
import { SaveQueryLink } from './save-query';
import { admitSavedQuerySelection, hasSavedQueryInput } from './saved-query-editor/selection';
import { ResponsiveDialog } from '@rezics/ui/responsive-dialog';
import { EmptyState } from '@rezics/ui/empty-state';
import { Button, buttonVariants } from '@rezics/ui/shadcn/button';
import { SlidersHorizontalIcon, XIcon } from 'lucide-react';
import { Refinement, type RefinementData } from '../search/refinement/refinement';
import { ResultEmptyState } from '../search/result-empty-state';
import { MAX_CACHED_FACET_PROPERTIES } from '../search/refinement/facet-continuation';
import {
  createRangeDraftState,
  getRangeDraft,
  updateRangeDraft,
  type RangeDraftState,
} from '../search/refinement/range-draft';
import type { RefinementConditions, RefinementProperty } from '../search/refinement/model';

export type CollectionFilterProperty = {
  id: string;
  label: string;
  datatype: string;
  mode?: RefinementProperty['mode'];
  labels?: Record<string, string>;
  units?: readonly string[];
  unit?: string;
  targets?: readonly string[];
};

type CollectionFilterEpisode = Readonly<{
  identity: string;
  sourceEpoch: number;
  sequence: number;
}>;

/** Shared rendered outcomes for filtered empty, unsupported, and preparing reads. */
export function CollectionFilterFeedback({
  id,
  filter,
  ignored = [],
  status,
  filterType,
  empty,
  emptyWindow = false,
  unavailable = false,
  emptyLabel,
  addressRejected = false,
  clearHref,
}: {
  id: string;
  filter?: FilterDocument | undefined;
  ignored?: string[] | undefined;
  status?: 'unsupported' | 'preparing' | 'failed' | undefined;
  filterType?: string | undefined;
  empty: boolean;
  emptyWindow?: boolean | undefined;
  unavailable?: boolean | undefined;
  emptyLabel: string;
  addressRejected?: boolean;
  clearHref?: string;
}) {
  const locale = getLocale();
  const router = useRouter({ warn: false });
  const malformed = status === 'failed' && ignored.length > 0;
  const rejected = addressRejected || malformed;
  const feedback = rejected
    ? m.collection_filter_address_rejected()
    : status === 'unsupported'
      ? m.collection_filter_unsupported()
      : status === 'failed'
        ? m.collection_filter_failed()
        : status === 'preparing'
          ? `${m.collection_filter_preparing()} ${m.collection_filter_retry_later()}`
          : undefined;
  const emptyTitle =
    empty && !unavailable && !status && !rejected && ignored.length === 0
      ? emptyWindow
        ? m.library_dynamic_page_reader_empty()
        : filter
          ? m.collection_filter_no_match()
          : emptyLabel
      : undefined;
  const canClear = rejected || (!unavailable && (status === 'failed' || status === 'unsupported'));
  const canClearEmpty = emptyTitle !== undefined && filter !== undefined && !emptyWindow;
  const context = new URLSearchParams(router?.state.location.searchStr);
  context.delete('cursor');
  const clearFilter =
    canClear || canClearEmpty ? (
      <a
        className={buttonVariants({ variant: 'outline' })}
        href={
          clearHref ??
          collectionFilterAddress(locale, id, {}, {}, {}, ignored.includes('type') ? undefined : filterType, context)
        }
      >
        {m.collection_filter_clear()}
      </a>
    ) : null;

  return (
    <>
      {ignored.length > 0 && !malformed ? (
        <p role="status">{m.collection_filter_ignored({ filter: ignored.join(', ') })}</p>
      ) : null}
      {feedback ? (
        <EmptyState title={feedback} density="compact" role={rejected ? 'alert' : 'status'} actions={clearFilter} />
      ) : emptyTitle ? (
        <ResultEmptyState locale={locale} headingLevel={2} title={emptyTitle} actions={clearFilter} />
      ) : null}
    </>
  );
}

/** Shared filter form for curated and dynamic Collection pages. */
export function CollectionFilters({
  id,
  type,
  properties,
  params,
  filterReleaseKey,
  viewerKey = 'anonymous',
  inspectType = false,
  navigateReading,
  facetLoader,
}: {
  id: string;
  type: string | undefined;
  properties: CollectionFilterProperty[];
  params: CollectionFilterParams;
  filterReleaseKey?: string;
  viewerKey?: string;
  inspectType?: boolean;
  navigateReading?: ((href: string) => void) | undefined;
  facetLoader?: CollectionFacetLoader;
}) {
  const locale = getLocale();
  const search = useRouterState({ select: (state) => (state.resolvedLocation ?? state.location).searchStr });
  const saveQueryInput = {
    ...(params.document ? { document: params.document } : {}),
    ...(type ? { type } : {}),
    search,
    invalid: Boolean(params.issues?.length || params.ignored.length),
  };
  const showSaveQuery = hasSavedQueryInput(saveQueryInput);
  const saveQuerySelection = admitSavedQuerySelection(saveQueryInput);
  const activeProperties =
    params.document && !params.ignored.length && !params.issues?.length
      ? properties.filter((property) => params.selected[property.id]?.length || params.ranges[property.id])
      : [];
  // The shared dialog initially renders one bounded set. Keep applied ranges editable alongside selected values.
  const applied = new Set(activeProperties.map(({ id }) => id));
  const ordered = [...activeProperties, ...properties.filter(({ id }) => !applied.has(id))];
  const refinementProperties = ordered.map((property): RefinementProperty => ({
    property: property.id,
    labels: property.labels ?? { [locale]: property.label },
    mode:
      property.mode ??
      (property.datatype === 'quantity' || property.datatype === 'time'
        ? 'range'
        : property.datatype === 'wikibase-item' || property.datatype === 'string'
          ? 'values'
          : 'unsupported'),
    datatype: property.datatype,
    units: (property.units ?? (property.unit ? [property.unit] : [])).slice(0, 1),
  }));
  const initialShown = refinementProperties.slice(0, MAX_CACHED_FACET_PROPERTIES).map((property) => property.property);
  const identity = JSON.stringify({
    id,
    type,
    release: filterReleaseKey ?? JSON.stringify(refinementProperties),
    locale,
    viewer: viewerKey,
    filter: params.document ?? null,
    selected: params.selected,
    ranges: params.ranges,
    source: search,
  });
  const sourceIdentity = useRef(identity);
  const sourceEpoch = useRef(0);
  if (sourceIdentity.current !== identity) {
    sourceIdentity.current = identity;
    sourceEpoch.current += 1;
  }
  const [episode, setEpisode] = useState<CollectionFilterEpisode | null>(null);
  const episodeRef = useRef(episode);
  episodeRef.current = episode;
  const focusEpisode = useRef<CollectionFilterEpisode | null>(null);
  const closingEpisode = useRef<CollectionFilterEpisode | null>(null);
  const completedEpisode = useRef<number | null>(null);
  const episodeSequence = useRef(0);
  const open =
    episode !== null &&
    episode.identity === identity &&
    episode.sourceEpoch === sourceEpoch.current &&
    episodeRef.current?.sequence === episode.sequence;
  const activeEpisode = open ? episode : null;
  const [shown, setShown] = useState(initialShown);
  const [draftConditions, setDraftConditions] = useState(() => collectionConditions(params, refinementProperties));
  const [draftLabels, setDraftLabels] = useState(params.selectedLabels);
  const [rangeDraftState, setRangeDraftState] = useState<RangeDraftState>(() => createRangeDraftState(identity));
  const trigger = useRef<HTMLButtonElement>(null);
  const surfaceId = useId();
  const clearAddress = collectionFilterAddress(locale, id, {}, {}, {}, type, new URLSearchParams(search));
  useEffect(() => {
    setDraftConditions(collectionConditions(params, refinementProperties));
    setDraftLabels(params.selectedLabels);
    setRangeDraftState(createRangeDraftState(identity));
    setShown(initialShown);
  }, [identity]);

  function isCurrentEpisode(task: CollectionFilterEpisode | null): task is CollectionFilterEpisode {
    return Boolean(
      task &&
      sourceIdentity.current === task.identity &&
      sourceEpoch.current === task.sourceEpoch &&
      episodeRef.current?.sequence === task.sequence,
    );
  }

  function canRestoreFocus(task: CollectionFilterEpisode | null) {
    return Boolean(
      task &&
      sourceIdentity.current === task.identity &&
      sourceEpoch.current === task.sourceEpoch &&
      closingEpisode.current?.sequence === task.sequence,
    );
  }

  function beginEpisode() {
    const task: CollectionFilterEpisode = {
      identity,
      sourceEpoch: sourceEpoch.current,
      sequence: ++episodeSequence.current,
    };
    focusEpisode.current = task;
    episodeRef.current = task;
    closingEpisode.current = null;
    completedEpisode.current = null;
    setDraftConditions(collectionConditions(params, refinementProperties));
    setDraftLabels(params.selectedLabels);
    setRangeDraftState(createRangeDraftState(identity));
    setShown(initialShown);
    setEpisode(task);
  }

  function retireEpisode(task: CollectionFilterEpisode) {
    if (!isCurrentEpisode(task)) return;
    closingEpisode.current = task;
    episodeRef.current = null;
    setEpisode(null);
  }

  function changeOpen(next: boolean) {
    if (next) {
      beginEpisode();
      return;
    }
    const task = activeEpisode;
    if (task) retireEpisode(task);
  }

  function submit(event: FormEvent<HTMLFormElement>, task: CollectionFilterEpisode | null) {
    event.preventDefault();
    if (!isCurrentEpisode(task) || completedEpisode.current === task.sequence) return;
    const form = new FormData(event.currentTarget);
    const selected: Record<string, string[]> = {};
    const labels: Record<string, string> = {};
    const ranges: CollectionFilterParams['ranges'] = {};
    form.forEach((value, key) => {
      if (key.startsWith('f.') && String(value)) (selected[key.slice(2)] ??= []).push(String(value));
      if (key.startsWith('l.') && String(value)) labels[key.slice(2)] = String(value);
    });
    for (const property of properties.filter(
      (item) => refinementProperties.find((entry) => entry.property === item.id)?.mode === 'range',
    )) {
      const from = String(form.get(`range.from.${property.id}`) ?? '').trim();
      const to = String(form.get(`range.to.${property.id}`) ?? '').trim();
      const lower = from ? Number(from) : undefined;
      const upper = to ? Number(to) : undefined;
      const time = property.datatype === 'time';
      const invalid =
        (lower !== undefined && (!Number.isFinite(lower) || (time && !Number.isSafeInteger(lower)))) ||
        (upper !== undefined && (!Number.isFinite(upper) || (time && !Number.isSafeInteger(upper)))) ||
        (lower !== undefined && upper !== undefined && lower > upper);
      if (invalid) {
        const current = getRangeDraft(rangeDraftState, identity, property.id, rangeDraft(property, params));
        setRangeDraftState((previous) =>
          updateRangeDraft(previous, identity, property.id, { ...current, invalid: true }),
        );
        return;
      }
      if (from || to)
        ranges[property.id] = {
          ...(lower === undefined ? {} : { from: lower }),
          ...(upper === undefined ? {} : { to: upper }),
        };
    }
    completedEpisode.current = task.sequence;
    retireEpisode(task);
    const href = collectionFilterAddress(locale, id, selected, ranges, labels, type, new URLSearchParams(search));
    if (navigateReading) navigateReading(href);
    else window.location.assign(href);
  }

  const form = activeEpisode ? (
    <form
      onSubmit={(event) => submit(event, activeEpisode)}
      method="get"
      action={`/${locale}/collections/${encodeURIComponent(id)}`}
      className="min-w-0"
    >
      <>
        {type ? <input type="hidden" name="type" value={type} /> : null}
        {Object.entries(draftLabels).map(([property, label]) =>
          label && draftConditions.facetValues[property]?.length ? (
            <input key={property} type="hidden" name={`l.${property}`} value={label} />
          ) : null,
        )}
        <Refinement
          key={identity}
          data={{ key: identity, properties: refinementProperties } satisfies RefinementData}
          conditions={draftConditions}
          query=""
          locale={locale}
          showSummary={false}
          deferNavigation
          perPropertyState
          onConditionsChange={(conditions) => {
            if (isCurrentEpisode(activeEpisode)) setDraftConditions(conditions);
          }}
          onValueSelectionChange={(property, values, firstValue, firstLabel) => {
            if (!isCurrentEpisode(activeEpisode)) return;
            setDraftLabels((previous) => {
              const next = { ...previous };
              if (!values.length) delete next[property];
              else if (firstLabel) next[property] = firstLabel;
              else if (firstValue !== params.selected[property]?.[0]) delete next[property];
              return next;
            });
          }}
          selectedLabels={draftLabels}
          onShownChange={(properties) => {
            if (isCurrentEpisode(activeEpisode)) setShown(properties);
          }}
          rangeName={(property, bound) => `range.${bound}.${property}`}
          rangeDraftKey={identity}
          rangeDraftState={rangeDraftState}
          onRangeDraftChange={(property, draft) => {
            if (isCurrentEpisode(activeEpisode))
              setRangeDraftState((previous) => updateRangeDraft(previous, identity, property, draft));
          }}
          load={async (facets, signal) => {
            const task = activeEpisode;
            if (!isCurrentEpisode(task) || signal.aborted) {
              const retired = new Error('The Collection filter episode has ended.');
              retired.name = 'AbortError';
              throw retired;
            }
            const request = collectionFacetRequest(
              {
                resource: { kind: 'collection', id },
                ...(type ? { type } : {}),
                locale,
                release: filterReleaseKey ?? 'unavailable',
                ...(params.document ? { filter: params.document } : {}),
                languages: requestLanguages(locale),
              },
              facets,
            );
            const result = await (facetLoader ?? loadCollectionFacetValues)(request, signal);
            if (!isCurrentEpisode(task) || signal.aborted) {
              const retired = new Error('The Collection filter episode has ended.');
              retired.name = 'AbortError';
              throw retired;
            }
            return result;
          }}
        />
        {properties
          .filter(
            (property) =>
              !shown.includes(property.id) &&
              refinementProperties.find((entry) => entry.property === property.id)?.mode === 'range',
          )
          .map((property) => {
            const draft = getRangeDraft(rangeDraftState, identity, property.id, rangeDraft(property, params));
            return (
              <span key={property.id} hidden>
                <input type="hidden" name={`range.from.${property.id}`} value={draft.lower} />
                <input type="hidden" name={`range.to.${property.id}`} value={draft.upper} />
              </span>
            );
          })}
        <div className="sticky bottom-0 flex flex-wrap items-center gap-2 bg-popover py-3">
          <Button type="submit">{m.collection_filter_apply()}</Button>
          <a
            className={buttonVariants({ variant: 'outline' })}
            href={clearAddress}
            onClick={(event) => {
              if (
                !navigateReading ||
                event.defaultPrevented ||
                event.button !== 0 ||
                event.altKey ||
                event.metaKey ||
                event.shiftKey ||
                event.ctrlKey
              )
                return;
              event.preventDefault();
              if (!isCurrentEpisode(activeEpisode)) return;
              retireEpisode(activeEpisode);
              navigateReading(clearAddress);
            }}
          >
            {m.collection_filter_clear()}
          </a>
        </div>
      </>
    </form>
  ) : null;
  return (
    <section className="min-w-0 max-w-full space-y-2">
      <div className="flex min-w-0 flex-wrap items-center gap-2">
        {properties.length ? (
          <>
            <Button
              ref={trigger}
              type="button"
              aria-label={m.collection_filters()}
              aria-haspopup="dialog"
              aria-expanded={open}
              aria-controls={open ? surfaceId : undefined}
              variant="outline"
              className="h-auto min-h-9 max-w-full flex-wrap whitespace-normal"
              onClick={() => changeOpen(true)}
            >
              <SlidersHorizontalIcon aria-hidden="true" />
              <span className="hidden sm:inline">{m.collection_filters()}</span>
              {activeProperties.length ? (
                <span className="font-semibold tabular-nums">{activeProperties.length}</span>
              ) : null}
            </Button>
            <ResponsiveDialog
              id={surfaceId}
              open={open}
              onOpenChange={changeOpen}
              title={m.collection_filters()}
              description={m.collection_filter_review_description()}
              closeLabel={m.library_collection_cancel()}
              className="sm:max-w-lg"
              finalFocus={() => {
                const task = focusEpisode.current;
                return canRestoreFocus(task) && trigger.current?.isConnected ? trigger.current : false;
              }}
            >
              {form}
            </ResponsiveDialog>
          </>
        ) : null}
        {activeProperties.slice(0, 3).map((property) => {
          const { [property.id]: _values, ...remainingValues } = params.selected;
          const { [property.id]: _range, ...remainingRanges } = params.ranges;
          const href = collectionFilterAddress(
            locale,
            id,
            remainingValues,
            remainingRanges,
            params.selectedLabels,
            type,
            new URLSearchParams(search),
          );
          return (
            <a
              key={property.id}
              href={href}
              data-collection-remove-filter={property.id}
              aria-label={m.rw_collections_remove_filter({ property: property.label })}
              className={buttonVariants({
                variant: 'secondary',
                size: 'sm',
                className: 'h-auto min-h-9 min-w-0 max-w-full py-1 whitespace-normal [overflow-wrap:anywhere]',
              })}
              onClick={(event) => {
                if (
                  !navigateReading ||
                  event.defaultPrevented ||
                  event.button !== 0 ||
                  event.altKey ||
                  event.metaKey ||
                  event.shiftKey ||
                  event.ctrlKey
                )
                  return;
                event.preventDefault();
                navigateReading(href);
              }}
            >
              {property.label}
              <XIcon aria-hidden="true" />
            </a>
          );
        })}
        {showSaveQuery ? (
          <Exposure operation="collection.create">
            <SaveQueryLink id={id} selection={saveQuerySelection} />
          </Exposure>
        ) : null}
      </div>
      <CollectionFilterAddressState id={id} type={type} params={params} search={search} inspectType={inspectType} />
    </section>
  );
}

function collectionConditions(params: CollectionFilterParams, properties: RefinementProperty[]): RefinementConditions {
  const byProperty = new Map(properties.map((property) => [property.property, property]));
  const ranges = Object.fromEntries(
    Object.entries(params.ranges).map(([property, range]) => {
      const definition = byProperty.get(property);
      return [
        property,
        {
          ...(range.from === undefined ? {} : { gte: range.from }),
          ...(range.to === undefined ? {} : { lte: range.to }),
          ...(definition?.datatype === 'quantity' && definition.units[0] ? { unit: definition.units[0] } : {}),
        },
      ];
    }),
  );
  return { facetValues: structuredClone(params.selected), ranges };
}

function rangeDraft(property: CollectionFilterProperty, params: CollectionFilterParams) {
  return {
    lower: params.ranges[property.id]?.from?.toString() ?? '',
    upper: params.ranges[property.id]?.to?.toString() ?? '',
    unit: property.units?.[0] ?? property.unit ?? '',
    invalid: false,
  };
}

import { identityPeers, shortenIdentifier } from '@rezics/ui/short-identifier';
import { Skeleton } from '@rezics/ui/shadcn/skeleton';
import { ListRow } from '@rezics/ui/list-row';
import { NativeDisclosure } from '@rezics/ui/native-disclosure';
import { BellIcon, MapPinIcon, NavigationIcon } from 'lucide-react';
import { Button, buttonVariants } from '@rezics/ui/shadcn/button';
import { Link } from '@tanstack/react-router';
import { Fragment, useEffect, useLayoutEffect, type RefObject, useId, useRef, useState } from 'react';
import { m } from '../../paraglide/messages.js';
import type { getLocale } from '../../paraglide/runtime.js';
import type { Nearby, NearbyAction } from './nearby';
import { PointEvidence } from './point-evidence';
import {
  externalGeoHref,
  pointForDirections,
  subjectMap,
  type GeoDetails,
  type GeoLayer,
  type GeoPage,
  type GeoReaderPort,
  type GeoRow,
  type GeoQuery,
} from './model';

type Locale = ReturnType<typeof getLocale>;

export function AreaSubscriptionLink({
  area,
  locale,
  describedBy,
  linkRef,
}: {
  area: string;
  locale: Locale;
  describedBy: string;
  linkRef?: RefObject<HTMLAnchorElement | null>;
}) {
  return (
    <Link
      ref={linkRef}
      to="/geography/subscriptions"
      search={{ area }}
      preload={false}
      aria-describedby={describedBy}
      className="inline-flex ui-control max-w-full scroll-my-24 items-center gap-2 font-medium underline underline-offset-4"
    >
      <BellIcon className="size-4 shrink-0" aria-hidden="true" />
      {m.rw_geography_follow({}, { locale })}
    </Link>
  );
}

export function layerLabel(layer: GeoLayer, locale: Locale) {
  const labels = {
    all: m.geography_all_layers,
    cities: m.geography_cities,
    areas: m.geography_areas,
    places: m.geography_places,
    events: m.geography_events,
    other: m.geography_other,
  };
  return labels[layer]({}, { locale });
}

type ResultListProps = {
  headingId: string;
  selectionTarget: RefObject<HTMLButtonElement | null>;
  applied: GeoQuery['search'] | undefined;
  bounded: boolean;
  replacing: boolean;
  locale: Locale;
  page: GeoPage | undefined;
  unavailable: boolean;
  busy: boolean;
  nearby: Nearby | false;
  restart: boolean;
  onNearbyPage: (action: NearbyAction) => void;
  selected: GeoRow | undefined;
  selectionMissing: boolean;
  zone: string | undefined;
  cursors: readonly string[];
  port: GeoReaderPort;
  onDenied: () => void;
  onDefault: () => void;
  onSelect: (placementId: string) => void;
  onArea?: ((subjectId: string, peers?: readonly string[]) => void) | undefined;
  onPage: (cursors: readonly string[]) => void;
};

export function GeoResultList({
  headingId,
  selectionTarget,
  applied,
  bounded,
  replacing,
  locale,
  page,
  unavailable,
  busy,
  nearby,
  restart,
  onNearbyPage,
  selected,
  selectionMissing,
  zone,
  cursors,
  port,
  onDenied,
  onDefault,
  onSelect,
  onArea,
  onPage,
}: ResultListProps) {
  const localized = { locale };

  const heading = useRef<HTMLHeadingElement>(null);
  const rowPrefix = useId();
  const namesakes = identityPeers(
    page?.items ?? [],
    (row) => row.subjectId,
    (row) => [row.label, row.kind, row.distanceMeters === undefined ? null : Math.round(row.distanceMeters / 100)],
  );
  const scrollRegion = useRef<HTMLDivElement>(null);
  const center = nearby && nearby.kind === 'map' ? nearby : undefined;
  const radius = nearby && (nearby.kind === 'map' ? nearby.window.radiusMeters / 1000 : nearby.radius);
  const partial = !!page?.next || (nearby && nearby.kind === 'device' && nearby.partial);
  useLayoutEffect(() => {
    if (center && heading.current === document.activeElement) {
      scrollRegion.current?.scrollTo({ top: 0 });
      heading.current?.scrollIntoView({ block: 'start' });
    }
  }, [page, center]);
  function changePage(trail: readonly string[]) {
    heading.current?.focus();
    scrollRegion.current?.scrollTo({ top: 0 });
    onPage(trail);
  }
  const fallback =
    busy || (!page && !unavailable)
      ? m.geography_loading_results({}, localized)
      : unavailable
        ? center && restart
          ? m.geography_near_stale({}, localized)
          : m.geography_results_failed({}, localized)
        : nearby && (partial || (center && center.number > 1))
          ? m.geography_near_empty({}, localized)
          : nearby || bounded || applied?.area
            ? m.geography_no_results({}, localized)
            : m.search_no_results({}, localized);
  const unfiltered = !bounded && !applied?.q && !applied?.layer && !cursors.length;
  return (
    <section aria-labelledby={headingId} className="min-w-0">
      <div className="flex min-h-10 flex-wrap items-center justify-between gap-2 border-b pb-2">
        <h2 id={headingId} className="scroll-mt-24 text-lg font-semibold tracking-tight" tabIndex={-1} ref={heading}>
          {m.geography_results({}, localized)}
        </h2>
        {!nearby && !!page?.items.length && !busy && (
          <span role="status" className="text-xs text-muted-foreground tabular-nums">
            {m.geography_result_count({ count: page.items.length }, localized)}
          </span>
        )}
        {nearby && (
          <Button
            className="ui-control-sm"
            type="button"
            size="sm"
            variant="ghost"
            onClick={() => {
              heading.current?.focus();
              onDefault();
            }}
            disabled={busy}
          >
            {m.geography_leave_nearby({}, localized)}
          </Button>
        )}
      </div>
      {nearby && !busy && (
        <div className="space-y-2 pt-2">
          <p role="status" className="text-sm text-muted-foreground tabular-nums">
            {center ? m.geography_near_origin({}, localized) : m.geography_nearby({}, localized)}
            {' · '}
            {m.geography_kilometers({ distance: String(radius) }, localized)}
            {center && (partial || center.number > 1) && (
              <> · {m.geography_near_page({ number: center.number }, localized)}</>
            )}
            {page && <> · {m.geography_result_count({ count: page.items.length }, localized)}</>}
            {partial && (
              <span className="block">
                {center ? m.geography_near_more({}, localized) : m.geography_near_device_limit({}, localized)}
              </span>
            )}
          </p>
          {center && !unavailable && (partial || center.number > 1) && (
            <div className="flex flex-wrap items-center gap-2">
              {center.number > 1 && (center.previous.length === 0 || center.number > 2) && (
                <Button className="ui-control" type="button" variant="ghost" onClick={() => onNearbyPage('first')}>
                  {m.av_first_page({}, localized)}
                </Button>
              )}
              {!!center.previous.length && (
                <Button className="ui-control" type="button" variant="outline" onClick={() => onNearbyPage('previous')}>
                  {m.geography_previous({}, localized)}
                </Button>
              )}
              {page?.next && (
                <Button
                  className="ui-control ms-auto"
                  type="button"
                  variant="outline"
                  onClick={() => onNearbyPage('next')}
                >
                  {m.geography_next({}, localized)}
                </Button>
              )}
            </div>
          )}
        </div>
      )}
      {busy && page && (
        <p role="status" className="py-2 text-sm text-muted-foreground">
          {[m.rw_geography_updating({}, localized), applied?.q, applied?.layer && layerLabel(applied.layer, locale)]
            .filter(Boolean)
            .join(' · ')}
        </p>
      )}
      {selectionMissing && (
        <p role="status" className="py-2 text-sm text-muted-foreground">
          {m.rwgeoarea_missing({}, localized)}
        </p>
      )}
      <div
        ref={scrollRegion}
        data-scroll-restoration-id="geography-results"
        className="px-1 @4xl:max-h-[clamp(21rem,54dvh,41rem)] @4xl:overflow-y-auto @4xl:pe-3"
        aria-busy={busy}
      >
        {page?.items.length ? (
          <ul className="divide-y" inert={replacing}>
            {page.items.map((row) => (
              <ListRow className="min-w-0 py-1" key={row.id}>
                <button
                  type="button"
                  ref={row.id === selected?.id ? selectionTarget : undefined}
                  aria-pressed={row.id === selected?.id}
                  onClick={() => onSelect(row.id)}
                  className="grid w-full min-w-0 scroll-mt-24 scroll-mb-[min(48dvh,24rem)] @4xl:scroll-mb-24 grid-cols-[auto_minmax(0,1fr)] items-start gap-x-3 gap-y-1 rounded-lg px-2 py-3 text-start focus-visible:outline-2 focus-visible:outline-ring aria-pressed:bg-muted"
                >
                  <MapPinIcon
                    className="row-span-3 mt-1 size-4 text-muted-foreground"
                    aria-hidden="true"
                    fill={row.id === selected?.id ? 'currentColor' : 'none'}
                  />
                  <span id={rowPrefix + row.id} className="text-base font-semibold leading-snug wrap-anywhere">
                    {row.label}
                    {namesakes.has(row.subjectId) && (
                      <bdi dir="ltr" className="ms-1 font-mono text-xs font-normal text-muted-foreground">
                        {shortenIdentifier(row.subjectId, namesakes.get(row.subjectId))}
                      </bdi>
                    )}
                  </span>
                  <span className="text-sm text-muted-foreground">
                    {layerLabel(row.kind, locale)}
                    {row.distanceMeters !== undefined && (
                      <Fragment>
                        {' '}
                        ·{' '}
                        {m.geography_kilometers(
                          {
                            distance: (row.distanceMeters / 1_000).toLocaleString(locale, { maximumFractionDigits: 1 }),
                          },
                          localized,
                        )}
                      </Fragment>
                    )}
                  </span>
                </button>
                {row.id === selected?.id && (
                  <GeographyDetails
                    key={row.id}
                    currentScope={unfiltered ? applied : undefined}
                    rowLabel={rowPrefix + row.id}
                    peers={namesakes.get(row.subjectId)}
                    offerSubscriptions={!zone && !nearby && !applied?.area}
                    {...{ row, port, locale, zone, nearby, onArea, onDenied }}
                  />
                )}
              </ListRow>
            ))}
          </ul>
        ) : (
          <div className="flex flex-wrap items-center gap-2 py-6 text-sm text-muted-foreground">
            {!(busy && page) && <span role="status">{fallback}</span>}
            {!page && !unavailable && (
              <div className="w-full space-y-3" aria-hidden="true">
                <Skeleton className="h-5 w-3/4 motion-reduce:animate-none" />
                <Skeleton className="h-4 w-1/3 motion-reduce:animate-none" />
              </div>
            )}
            {unavailable && center && !busy && (
              <>
                {!restart && (
                  <Button className="ui-control" type="button" variant="outline" onClick={() => onNearbyPage('retry')}>
                    {m.geography_retry({}, localized)}
                  </Button>
                )}
                {!restart && !!center.previous.length && (
                  <Button className="ui-control" type="button" variant="ghost" onClick={() => onNearbyPage('previous')}>
                    {m.geography_previous({}, localized)}
                  </Button>
                )}
                {(restart || center.number > 2) && (
                  <Button className="ui-control" type="button" variant="outline" onClick={() => onNearbyPage('first')}>
                    {m.av_first_page({}, localized)}
                  </Button>
                )}
              </>
            )}
            {unavailable && !nearby && !busy && (
              <Button className="ui-control" type="button" variant="ghost" onClick={onDefault}>
                {m.geography_retry({}, localized)}
              </Button>
            )}
          </div>
        )}
      </div>
      {!nearby && (cursors.length > 0 || page?.next) && (
        <div className="mt-3 flex flex-wrap justify-between gap-2">
          {cursors.length > 0 && (
            <Button
              className="ui-control"
              type="button"
              variant="outline"
              disabled={busy}
              onClick={() => changePage(unavailable ? [] : cursors.slice(0, -1))}
            >
              {unavailable ? m.av_first_page({}, localized) : m.geography_previous({}, localized)}
            </Button>
          )}
          {page?.next && (
            <Button
              type="button"
              variant="outline"
              className="ui-control ms-auto"
              disabled={busy}
              onClick={() => {
                const next = page.next;
                if (!next) return;
                changePage([...cursors, next]);
              }}
            >
              {m.geography_next({}, localized)}
            </Button>
          )}
        </div>
      )}
    </section>
  );
}

function GeographyDetails({
  currentScope,
  rowLabel,
  peers: rowPeers,
  offerSubscriptions,
  row,
  port,
  locale,
  zone,
  nearby,
  onArea,
  onDenied,
}: Pick<ResultListProps, 'port' | 'locale' | 'zone' | 'nearby' | 'onArea' | 'onDenied'> & {
  row: GeoRow;
  currentScope: ResultListProps['applied'];
  rowLabel: string;
  peers: readonly string[] | undefined;
  offerSubscriptions: boolean;
}) {
  const localized = { locale };
  const areaPrefix = useId();
  const [retry, setRetry] = useState(0);
  const [details, setDetails] = useState<GeoDetails | null>();
  useEffect(() => {
    const controller = new AbortController();
    void port.details(row, controller.signal, zone).then(
      (reply) => {
        if (controller.signal.aborted) return;
        if (reply.state === 'denied') onDenied();
        else setDetails(reply.state === 'ready' ? reply.data : null);
      },
      () => {
        if (!controller.signal.aborted) setDetails(null);
      },
    );
    return () => controller.abort();
  }, [onDenied, port, row, zone, retry]);

  const namesakes = identityPeers(
    details?.areas ?? [],
    (area) => area.subjectId,
    (area) => [area.label],
  );
  const isArea = row.kind === 'cities' || row.kind === 'areas';
  const point = pointForDirections(row.geometry);
  const directions = point ? new URL('https://www.openstreetmap.org/directions') : undefined;
  if (directions && point) directions.searchParams.set('to', `${point[1]},${point[0]}`);
  return (
    <div role="group" aria-labelledby={rowLabel} className="space-y-3 px-2 py-3 text-sm wrap-anywhere">
      {details?.address?.length ? (
        <address className="break-words not-italic" aria-label={m.geography_review_address({}, localized)}>
          {details.address.join(', ')}
        </address>
      ) : null}
      <div className="flex flex-wrap items-center gap-2">
        {zone ? (
          <a
            className={buttonVariants({ size: 'sm', className: 'ui-control-sm' })}
            href={`/${locale}/zones/${zone}/subjects/${row.subjectId}`}
          >
            {m.geography_open_subject({}, localized)}
          </a>
        ) : (
          <Link
            className={buttonVariants({ size: 'sm', className: 'ui-control-sm' })}
            to="/subjects/$id"
            params={{ id: row.subjectId }}
            preload={false}
          >
            {m.geography_open_subject({}, localized)}
          </Link>
        )}
        {directions && (
          <a
            className={buttonVariants({
              variant: 'outline',
              size: 'sm',
              className: 'ui-control-sm',
            })}
            href={directions.href}
            rel="noreferrer"
          >
            <NavigationIcon aria-hidden="true" />
            {m.geography_directions({}, localized)}
          </a>
        )}
        {onArea && currentScope?.area !== row.subjectId && isArea && (
          <Button
            type="button"
            variant="link"
            size="sm"
            className="ui-control-sm px-0"
            onClick={() => onArea(row.subjectId, rowPeers)}
          >
            {m.geography_view_area({}, localized)}
          </Button>
        )}
        {offerSubscriptions && isArea && (
          <AreaSubscriptionLink area={row.subjectId} locale={locale} describedBy={rowLabel} />
        )}
      </div>
      {details === undefined && (
        <p role="status" className="text-muted-foreground">
          {m.access_loading({}, localized)}
        </p>
      )}
      {details === null && (
        <div className="flex flex-wrap items-center gap-2">
          <p role="status" className="text-muted-foreground">
            {m.geography_details_failed({}, localized)}
          </p>
          <Button
            className="ui-control-sm"
            type="button"
            variant="outline"
            size="sm"
            onClick={() => {
              setDetails(undefined);
              setRetry((n) => n + 1);
            }}
          >
            {m.geography_retry({}, localized)}
          </Button>
        </div>
      )}
      {details && (
        <NativeDisclosure label={m.rwgeoarea_sources({ place: row.label }, localized)}>
          {point && (
            <div className="mb-2 space-y-1">
              <p className="text-muted-foreground">{m.geography_review_geometry({}, localized)}</p>
              <PointEvidence coordinates={point} accuracyMeters={row.accuracyMeters} locale={locale} />
            </div>
          )}
          {details.sources.length ? (
            <ul className="space-y-1">
              {details.sources.map((source) => {
                const href = externalGeoHref(source.href);
                return (
                  <li key={source.label}>
                    {href ? (
                      <a
                        className="inline-block ui-control max-w-full content-center underline underline-offset-4 scroll-my-24"
                        href={href}
                        rel="noreferrer"
                      >
                        {source.label}
                      </a>
                    ) : (
                      source.label
                    )}
                    {source.citation && <p className="text-muted-foreground">{source.citation}</p>}
                  </li>
                );
              })}
            </ul>
          ) : (
            <p className="text-muted-foreground">{m.geography_source_unavailable({}, localized)}</p>
          )}
        </NativeDisclosure>
      )}
      {currentScope?.subject !== row.subjectId && (
        <Link
          className="inline-flex ui-control items-center font-medium underline underline-offset-4 scroll-my-24"
          to="/geography"
          search={nearby ? { subject: row.subjectId } : subjectMap(row, zone)}
          preload={false}
        >
          {m.geography_open_map_link({}, localized)}
        </Link>
      )}
      {details?.areas.length ? (
        <div className="space-y-1">
          <p className="font-medium">{m.geography_areas({}, localized)}</p>
          <ul className="space-y-1">
            {details.areas.map((area) => {
              const peers = namesakes.get(area.subjectId);
              const name = (
                <>
                  <bdi>{area.label}</bdi>
                  {peers && (
                    <bdi dir="ltr" className="ms-1 font-mono text-xs font-normal text-muted-foreground">
                      {shortenIdentifier(area.subjectId, peers)}
                    </bdi>
                  )}
                  {peers && area.description && (
                    <span className="line-clamp-2 font-normal text-muted-foreground">{area.description}</span>
                  )}
                </>
              );
              return (
                <li className="flex min-w-0 flex-wrap items-center gap-x-3" key={area.subjectId}>
                  <span className="min-w-0 max-w-full" id={areaPrefix + area.subjectId}>
                    {onArea && currentScope?.area !== area.subjectId ? (
                      <Button
                        size="sm"
                        type="button"
                        variant="outline"
                        className="ui-control-sm h-auto max-w-full rounded-xl py-1.5 text-start whitespace-normal wrap-anywhere scroll-my-24"
                        onClick={() => onArea(area.subjectId, peers)}
                      >
                        <span className="min-w-0">{name}</span>
                      </Button>
                    ) : (
                      name
                    )}
                  </span>
                  {offerSubscriptions && !isArea && (
                    <AreaSubscriptionLink
                      area={area.subjectId}
                      locale={locale}
                      describedBy={areaPrefix + area.subjectId}
                    />
                  )}
                </li>
              );
            })}
          </ul>
        </div>
      ) : null}
    </div>
  );
}

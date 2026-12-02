import { Button } from '@rezics/ui/shadcn/button';
import { Link } from '@tanstack/react-router';
import { Fragment, useEffect, useId, useRef, useState } from 'react';
import { m } from '../../paraglide/messages.js';
import type { getLocale } from '../../paraglide/runtime.js';
import {
  externalGeoHref,
  pointForDirections,
  type GeoDetails,
  type GeoLayer,
  type GeoPage,
  type GeoReaderPort,
  type GeoRow,
} from './model';

type Locale = ReturnType<typeof getLocale>;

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
  locale: Locale;
  page: GeoPage | undefined;
  unavailable: boolean;
  busy: boolean;
  nearby: boolean;
  selected: GeoRow | undefined;
  zone: string | undefined;
  cursors: readonly string[];
  port: GeoReaderPort;
  onDenied: () => void;
  onDefault: () => void;
  onSelect: (placementId: string) => void;
  onArea?: ((subjectId: string) => void) | undefined;
  onPage: (cursors: readonly string[]) => void;
};

export function GeoResultList({
  locale,
  page,
  unavailable,
  busy,
  nearby,
  selected,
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
  const headingId = useId();
  const heading = useRef<HTMLHeadingElement>(null);
  const fallback = unavailable
    ? m.geography_results_failed({}, localized)
    : page
      ? m.geography_no_results({}, localized)
      : m.geography_loading_results({}, localized);
  return (
    <section aria-labelledby={headingId} className="min-w-0">
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
        <h2 id={headingId} className="text-lg font-semibold" tabIndex={-1} ref={heading}>
          {m.geography_results({}, localized)}
        </h2>
        {nearby && (
          <Button type="button" size="sm" variant="ghost" onClick={onDefault} disabled={busy}>
            {m.geography_leave_nearby({}, localized)}
          </Button>
        )}
      </div>
      <div className="sr-only" role="status">
        {busy
          ? m.geography_loading_results({}, localized)
          : page
            ? m.geography_result_count({ count: page.items.length }, localized)
            : fallback}
      </div>
      <div
        data-scroll-restoration-id="geography-results"
        className="lg:max-h-[30rem] lg:overflow-y-auto"
        aria-busy={busy}
      >
        {page?.items.length ? (
          <ul className="divide-y rounded-lg border">
            {page.items.map((row) => (
              <li className="min-w-0 px-3 py-2" key={row.id}>
                <button
                  type="button"
                  aria-pressed={row.id === selected?.id}
                  onClick={() => onSelect(row.id)}
                  className="w-full rounded-md px-2 py-2 text-start hover:bg-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring aria-pressed:bg-muted"
                >
                  <span className="block break-words font-medium">{row.label}</span>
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
                  {row.description && (
                    <span className="block break-words text-sm text-muted-foreground">{row.description}</span>
                  )}
                </button>
                {row.id === selected?.id && (
                  <GeographyDetails key={row.id} {...{ row, port, locale, zone, onArea, onDenied }} />
                )}
              </li>
            ))}
          </ul>
        ) : (
          <div className="rounded-lg border p-4 text-sm text-muted-foreground">
            {fallback}
            {unavailable && (
              <Button type="button" variant="ghost" onClick={onDefault}>
                {m.geography_retry({}, localized)}
              </Button>
            )}
          </div>
        )}
      </div>
      {(cursors.length > 0 || page?.next) && (
        <div className="mt-3 flex flex-wrap justify-between gap-2">
          <Button
            type="button"
            variant="outline"
            disabled={busy || cursors.length === 0}
            onClick={() => {
              heading.current?.focus();
              onPage(cursors.slice(0, -1));
            }}
          >
            {m.geography_previous({}, localized)}
          </Button>
          {page?.next && (
            <Button
              type="button"
              variant="outline"
              disabled={busy}
              onClick={() => {
                const next = page.next;
                if (!next) return;
                heading.current?.focus();
                onPage([...cursors, next]);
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
  row,
  port,
  locale,
  zone,
  onArea,
  onDenied,
}: Pick<ResultListProps, 'port' | 'locale' | 'zone' | 'onArea' | 'onDenied'> & { row: GeoRow }) {
  const localized = { locale };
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
  }, [onDenied, port, row, zone]);

  const point = pointForDirections(row.geometry);
  const directions = point ? new URL('https://www.openstreetmap.org/directions') : undefined;
  if (directions && point) directions.searchParams.set('to', `${point[1]},${point[0]}`);
  return (
    <div className="space-y-2 px-2 pb-2 pt-1 text-sm">
      <div className="flex flex-wrap gap-x-3 gap-y-2">
        {zone ? (
          <a className="underline underline-offset-4" href={`/${locale}/zones/${zone}/subjects/${row.subjectId}`}>
            {m.geography_open_subject({}, localized)}
          </a>
        ) : (
          <Link
            className="underline underline-offset-4"
            to="/subjects/$id"
            params={{ id: row.subjectId }}
            preload={false}
          >
            {m.geography_open_subject({}, localized)}
          </Link>
        )}
        {directions && (
          <a className="underline underline-offset-4" href={directions.href} rel="noreferrer">
            {m.geography_directions({}, localized)}
          </a>
        )}
        {onArea && (row.kind === 'cities' || row.kind === 'areas') && (
          <button type="button" className="underline underline-offset-4" onClick={() => onArea(row.subjectId)}>
            {m.geography_view_area({}, localized)}
          </button>
        )}
        <Link
          className="underline underline-offset-4"
          to="/geography"
          search={{ subject: row.subjectId, ...(zone ? { zone } : {}) }}
          preload={false}
        >
          {m.geography_open_map_link({}, localized)}
        </Link>
      </div>
      {details === null && <p className="text-muted-foreground">{m.geography_details_failed({}, localized)}</p>}
      {details?.address?.length ? (
        <div>
          <p className="font-medium">{m.geography_review_address({}, localized)}</p>
          <address className="break-words not-italic">{details.address.join(', ')}</address>
        </div>
      ) : null}
      {details?.areas.length ? (
        <div className="space-y-1">
          <p className="font-medium">{m.geography_areas({}, localized)}</p>
          <ul className="flex flex-wrap gap-2">
            {details.areas.map((area) => (
              <li key={area.subjectId}>
                {onArea ? (
                  <Button size="sm" type="button" variant="outline" onClick={() => onArea(area.subjectId)}>
                    {area.label}
                  </Button>
                ) : (
                  area.label
                )}
              </li>
            ))}
          </ul>
        </div>
      ) : null}
      {details?.sources.length ? (
        <div className="space-y-1">
          <p className="font-medium">{m.geography_sources({}, localized)}</p>
          <ul className="space-y-1">
            {details.sources.map((source) => {
              const href = externalGeoHref(source.href);
              return (
                <li key={`${source.label}:${href ?? ''}`}>
                  {href ? (
                    <a className="underline underline-offset-4" href={href} rel="noreferrer">
                      {source.label}
                    </a>
                  ) : (
                    source.label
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

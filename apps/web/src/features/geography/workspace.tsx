import type { GeoCluster } from '@rezics/geo-contract';
import { Button } from '@rezics/ui/shadcn/button';
import { NativeSelect, NativeSelectOption } from '@rezics/ui/shadcn/native-select';
import { Link } from '@tanstack/react-router';
import { lazy, Suspense, useCallback, useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { m } from '../../paraglide/messages.js';
import { getLocale } from '../../paraglide/runtime.js';
import type { GeoBasemapViewport } from '../../geo/geo-basemap';
import type { GeoMapCamera, GeoMapViewport } from './map-canvas';
import { GeoResultList, layerLabel } from './results';
import {
  cameraForGeometry,
  defaultGeoCamera,
  encodeGeoBox,
  geoAddress,
  geoLayers,
  geoSearch,
  queryForSearch,
  type GeoLayer,
  type GeoPage,
  type GeoPoint,
  type GeoQuery,
  type GeoReaderPort,
  type GeoSearch,
} from './model';

import { useScopedGeoClusters } from './use-scoped-geo-clusters';

const MapCanvas = lazy(() => import('./map-canvas'));
const radii = [1, 5, 25, 50] as const;
type Radius = (typeof radii)[number];
type Visit = { key: string; nearby: boolean; cursors: readonly string[] };
type Result = Visit & ({ state: 'ready'; page: GeoPage } | { state: 'unavailable' });
type Basemap = Awaited<ReturnType<GeoReaderPort['basemap']>>;
const unstyledMap: Basemap = { version: 8, sources: {}, layers: [] };

function sameBasemap(current: Basemap | undefined, next: Basemap) {
  const active = current?.sources.basemap;
  const proposed = next.sources.basemap;
  if (active?.type === 'vector' && proposed?.type === 'vector' && active.url && proposed.url)
    return active.url === proposed.url;
  return JSON.stringify(current) === JSON.stringify(next);
}

function basemapViewport(view: GeoMapViewport): GeoBasemapViewport {
  const { longitude, latitude, zoom } = view.camera;
  const { west, south, east, north } = view.bounds;
  return { center: [longitude, latitude], zoom, bounds: [west, south, east, north] };
}

export type GeographyWorkspaceProps = {
  search: GeoSearch;
  onSearch: (search: GeoSearch, replace?: boolean) => void;
  port: GeoReaderPort;
  onDenied: () => void;
  locale?: ReturnType<typeof getLocale>;
  canReview?: boolean;
  fixedScope?: boolean;
};

function cameraForSearch({ lon, lat, z }: GeoSearch): GeoMapCamera {
  return lon === undefined || lat === undefined || z === undefined
    ? defaultGeoCamera
    : { longitude: lon, latitude: lat, zoom: z };
}

const fieldClass =
  'h-9 rounded-md border border-input bg-background px-3 text-sm outline-offset-2 focus-visible:outline-2 focus-visible:outline-ring';

export function GeographyWorkspace({
  search,
  onSearch,
  port,
  onDenied,
  locale = getLocale(),
  canReview = false,
  fixedScope = false,
}: GeographyWorkspaceProps) {
  const titleId = useId();
  const { q, subject, area, zone, layer, bounds, cursor, searchVisit } = search;
  const query = useMemo(
    () => queryForSearch({ q, subject, area, zone, layer, bounds, cursor, ...(searchVisit ? { searchVisit } : {}) }),
    [q, subject, area, zone, layer, bounds, cursor, searchVisit],
  );
  const queryKey = JSON.stringify(query);
  const [result, setResult] = useState<Result>();
  const visible = result?.key === queryKey ? result : undefined;
  const page = visible?.state === 'ready' ? visible.page : undefined;
  const selected =
    page?.items.find((row) => row.id === search.selected) ??
    page?.items.find((row) => row.subjectId === (subject ?? area));
  const [busy, setBusy] = useState(false);
  const [locationError, setLocationError] = useState(false);
  const [radius, setRadius] = useState<Radius>(5);
  const [viewport, setViewport] = useState<GeoMapViewport>();
  const [temporaryCamera, setTemporaryCamera] = useState<{ key: string; camera: GeoMapCamera }>();
  const [basemap, setBasemap] = useState<Basemap>();
  const [basemapUnavailable, setBasemapUnavailable] = useState(false);
  const [basemapRetry, setBasemapRetry] = useState(0);
  const [clipboard, setClipboard] = useState<'copied' | 'failed'>();
  const activeSearch = useRef<AbortController | undefined>(undefined);
  const cursorTrail = useRef<readonly string[]>([]);
  const activeGeolocation = useRef<object | undefined>(undefined);
  const localized = { locale };
  const clusterQuery = useMemo(
    () =>
      !subject && !zone && (searchVisit || q || area || (layer && layer !== 'all'))
        ? queryForSearch({ q, area, layer, bounds, ...(searchVisit ? { searchVisit } : {}) })
        : undefined,
    [area, bounds, layer, q, searchVisit, subject, zone],
  );
  const clusterPort = port.clusters;
  const canShowClusters = !busy && page !== undefined && !visible?.nearby;
  const loadClusters = useMemo(
    () =>
      canShowClusters && clusterQuery && clusterPort
        ? (criteria: Parameters<typeof clusterPort>[1], signal: AbortSignal) =>
            clusterPort(clusterQuery, criteria, signal)
        : undefined,
    [canShowClusters, clusterPort, clusterQuery],
  );
  const {
    clusters,
    onViewportChange: settleClusters,
    onViewportMoving: retireClusters,
  } = useScopedGeoClusters({
    scopeKey: clusterQuery ? JSON.stringify(clusterQuery) : undefined,
    load: loadClusters,
    onDenied,
  });
  const mapFeatures = useMemo(
    () => page?.items.map(({ id, geometry, label }) => ({ id, geometry, label })) ?? [],
    [page],
  );
  const focusedCamera = useMemo(
    () =>
      (subject || area || searchVisit) && page?.items.length
        ? cameraForGeometry(page.items.map(({ geometry }) => geometry))
        : undefined,
    [subject, area, searchVisit, page],
  );
  const styleCenter = basemap?.center;
  const initialCamera = focusedCamera
    ? focusedCamera
    : styleCenter
      ? { longitude: styleCenter[0] ?? 0, latitude: styleCenter[1] ?? 24, zoom: basemap?.zoom ?? 1 }
      : defaultGeoCamera;
  const defaultCamera = search.lon === undefined ? initialCamera : cameraForSearch(search);
  const camera = temporaryCamera?.key === queryKey ? temporaryCamera.camera : defaultCamera;
  const mapLocale = useMemo(
    () => ({
      'NavigationControl.ZoomIn': m.geography_zoom_in({}, { locale }),
      'NavigationControl.ZoomOut': m.geography_zoom_out({}, { locale }),
      'AttributionControl.ToggleAttribution': m.geography_attribution({}, { locale }),
    }),
    [locale],
  );

  const load = useCallback(
    async (request: GeoQuery, visit: Visit) => {
      activeSearch.current?.abort();
      const controller = new AbortController();
      activeSearch.current = controller;
      setBusy(true);
      setLocationError(false);
      if (visit.nearby) setTemporaryCamera(undefined);
      try {
        const answer = await port.query(request, controller.signal);
        if (controller.signal.aborted) return;
        if (answer.state === 'denied') {
          setResult(undefined);
          onDenied();
        } else if (answer.state === 'ready') {
          // Nearby does not retain the device center or a cursor bound to it.
          const page = visit.nearby ? { items: answer.data.items, next: null } : answer.data;
          setResult({ ...visit, state: 'ready', page });
          if (visit.nearby && page.items.length) {
            const camera = cameraForGeometry(page.items.map(({ geometry }) => geometry));
            setTemporaryCamera({ key: visit.key, camera });
          }
        } else {
          setResult({ ...visit, state: 'unavailable' });
        }
      } catch {
        if (!controller.signal.aborted) setResult({ ...visit, state: 'unavailable' });
      } finally {
        if (!controller.signal.aborted) setBusy(false);
      }
    },
    [onDenied, port],
  );

  const defaultVisit = useCallback(() => {
    setTemporaryCamera(undefined);
    const trail = cursor && cursorTrail.current.at(-1) === cursor ? cursorTrail.current : cursor ? [cursor] : [];
    void load(query, { key: queryKey, nearby: false, cursors: trail });
  }, [cursor, load, query, queryKey]);

  useLayoutEffect(() => {
    if (searchVisit) activeGeolocation.current = undefined;
  }, [searchVisit]);

  useEffect(() => {
    defaultVisit();
    return () => {
      activeSearch.current?.abort();
      activeGeolocation.current = undefined;
    };
  }, [defaultVisit]);

  useEffect(() => {
    const controller = new AbortController();
    const timer = setTimeout(
      () => {
        void port.basemap(controller.signal, viewport ? basemapViewport(viewport) : undefined).then(
          (style) => {
            if (controller.signal.aborted) return;
            setBasemap((current) => (sameBasemap(current, style) ? current : style));
            setBasemapUnavailable(false);
          },
          () => {
            if (controller.signal.aborted) return;
            setBasemap(unstyledMap);
            setBasemapUnavailable(true);
          },
        );
      },
      viewport ? 160 : 0,
    );
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [basemapRetry, port, viewport]);

  function leaveSearchVisit() {
    activeGeolocation.current = undefined;
    cursorTrail.current = [];
    setClipboard(undefined);
    onSearch(geoSearch({ lon: search.lon, lat: search.lat, z: search.z }));
  }

  function changeFilters(next: GeoSearch) {
    if (searchVisit) return;
    activeGeolocation.current = undefined;
    setTemporaryCamera(undefined);
    setClipboard(undefined);
    const filter = geoSearch({ ...search, ...next, selected: undefined, cursor: undefined });
    if (JSON.stringify(queryForSearch(filter)) === queryKey) defaultVisit();
    onSearch(filter);
  }

  function goToViewport(next: GeoMapViewport) {
    settleClusters(next);
    setViewport((current) =>
      current && JSON.stringify(basemapViewport(current)) === JSON.stringify(basemapViewport(next)) ? current : next,
    );
    if (next.source !== 'user' || visible?.nearby) return;
    const { longitude, latitude, zoom } = next.camera;
    const lat = Math.max(-85, Math.min(85, latitude));
    onSearch(
      geoSearch({
        ...search,
        lon: Number(longitude.toFixed(6)),
        lat: Number(lat.toFixed(6)),
        z: Number(zoom.toFixed(3)),
      }),
      true,
    );
  }

  function selectCluster(cluster: GeoCluster) {
    const [lon, latitude] = cluster.center;
    const lat = Math.max(-85, Math.min(85, latitude));
    const z = Math.min(22, Math.floor(camera.zoom) + 2);
    onSearch(geoSearch({ ...search, lon, lat, z }), true);
  }

  function selectPlacement(id: string) {
    onSearch(geoSearch({ ...search, selected: id }), true);
  }

  function searchNearby(center: GeoPoint) {
    if (searchVisit) return;
    const request: GeoQuery = {
      search: { q, layer },
      window: { kind: 'radius', center, radiusMeters: radius * 1_000 },
    };
    void load(request, { key: queryKey, nearby: true, cursors: [] });
  }

  function requestDeviceLocation() {
    if (searchVisit) return;
    const geolocation = navigator.geolocation;
    setLocationError(false);
    if (!geolocation) {
      setLocationError(true);
      return;
    }
    const gesture = {};
    activeGeolocation.current = gesture;
    setBusy(true);
    const failed = () => {
      if (activeGeolocation.current !== gesture) return;
      activeGeolocation.current = undefined;
      setBusy(false);
      setLocationError(true);
    };
    try {
      geolocation.getCurrentPosition(
        ({ coords }) => {
          if (activeGeolocation.current !== gesture) return;
          activeGeolocation.current = undefined;
          searchNearby([coords.longitude, coords.latitude]);
        },
        failed,
        { maximumAge: 0, timeout: 10_000, enableHighAccuracy: false },
      );
    } catch {
      failed();
    }
  }

  async function copyMapLink() {
    try {
      await navigator.clipboard.writeText(
        new URL(geoAddress({ ...search, cursor: undefined }, locale), window.location.origin).href,
      );
      setClipboard('copied');
    } catch {
      setClipboard('failed');
    }
  }

  return (
    <section aria-labelledby={titleId} className="mx-auto w-full max-w-7xl px-4 py-6 sm:px-6 lg:py-8">
      <header className="mb-5 flex flex-wrap items-baseline justify-between gap-x-5 gap-y-3">
        <h1 id={titleId} className="text-2xl font-semibold tracking-tight sm:text-3xl">
          {m.geography_title({}, localized)}
        </h1>
        <div className="flex flex-wrap gap-3 text-sm [&_a]:underline [&_a]:underline-offset-4">
          {canReview && (
            <Link to="/geography/review" preload={false} search={{ subject: selected?.subjectId ?? subject ?? area }}>
              {m.geography_adoptable({}, localized)}
            </Link>
          )}
          <Link to="/geography/subscriptions" search={{ area }} preload={false}>
            {m.geo_subscription_heading({}, localized)}
          </Link>
        </div>
      </header>
      {searchVisit ? (
        <div className="mb-4 flex flex-wrap items-center gap-x-3 gap-y-2">
          <p className="text-sm text-muted-foreground">{m.guide_search_results({}, localized)}</p>
          <Button type="button" variant="outline" onClick={leaveSearchVisit}>
            {m.geography_clear({}, localized)}
          </Button>
        </div>
      ) : (
        <div className="mb-4 flex flex-wrap items-end gap-3">
          <form
            key={q ?? ''}
            className="flex min-w-0 flex-1 flex-wrap items-end gap-2"
            onSubmit={(event) => {
              event.preventDefault();
              const text = new FormData(event.currentTarget).get('query');
              if (typeof text === 'string') changeFilters({ q: text });
            }}
          >
            <label className="grid min-w-36 flex-1 gap-1.5 text-sm font-medium">
              {m.geography_search_label({}, localized)}
              <input type="search" name="query" defaultValue={q ?? ''} maxLength={120} className={fieldClass} />
            </label>
            <Button type="submit" variant="outline">
              {m.geography_search({}, localized)}
            </Button>
          </form>
          <label className="grid gap-1.5 text-sm font-medium">
            {m.geography_layers({}, localized)}
            <NativeSelect
              value={layer ?? 'all'}
              onChange={(event) => changeFilters({ layer: event.currentTarget.value as GeoLayer })}
            >
              {geoLayers.map((kind) => (
                <NativeSelectOption value={kind} key={kind}>
                  {layerLabel(kind, locale)}
                </NativeSelectOption>
              ))}
            </NativeSelect>
          </label>
          {((!fixedScope && (subject || area || bounds)) || q || layer) && (
            <Button
              type="button"
              variant="ghost"
              onClick={() =>
                changeFilters({
                  subject: fixedScope ? subject : undefined,
                  area: undefined,
                  q: undefined,
                  layer: undefined,
                  bounds: undefined,
                })
              }
            >
              {m.geography_clear({}, localized)}
            </Button>
          )}
        </div>
      )}
      <div className="grid min-w-0 gap-5 lg:grid-cols-[minmax(0,1.55fr)_minmax(0,1fr)]">
        <div className="min-w-0">
          <div className="h-[clamp(19rem,48dvh,34rem)] overflow-hidden rounded-xl border bg-muted lg:h-[34rem]">
            {basemap ? (
              <Suspense
                fallback={
                  <p className="p-4 text-sm" role="status">
                    {m.geography_loading_map({}, localized)}
                  </p>
                }
              >
                <MapCanvas
                  style={basemap}
                  camera={camera}
                  features={mapFeatures}
                  clusters={clusters}
                  onClusterSelect={selectCluster}
                  clusterLabel={(count) => m.geography_cluster_results({ count }, localized)}
                  onViewportMoving={retireClusters}
                  selectedId={selected?.id}
                  onSelect={selectPlacement}
                  onViewportChange={goToViewport}
                  onAccessDenied={onDenied}
                  label={m.geography_map({}, localized)}
                  unavailableLabel={m.geography_map_unavailable({}, localized)}
                  loadingLabel={m.geography_loading_map({}, localized)}
                  className="h-full"
                  locale={mapLocale}
                />
              </Suspense>
            ) : (
              <p className="p-4 text-sm" role="status">
                {m.geography_loading_map({}, localized)}
              </p>
            )}
          </div>
          {clusters?.length ? (
            <p className="mt-2 text-sm text-muted-foreground">{m.geography_cluster_scope({}, localized)}</p>
          ) : null}
          {basemapUnavailable && (
            <div className="mt-2 flex flex-wrap items-center gap-2 text-sm text-muted-foreground" role="status">
              <p>{m.geography_basemap_unavailable({}, localized)}</p>
              <Button type="button" variant="ghost" size="sm" onClick={() => setBasemapRetry((attempt) => attempt + 1)}>
                {m.geography_retry({}, localized)}
              </Button>
            </div>
          )}
          <div className="mt-3 flex flex-wrap items-center gap-2">
            {!searchVisit && (
              <Button
                type="button"
                variant="outline"
                disabled={!viewport || busy || fixedScope}
                onClick={() => {
                  if (!viewport) return;
                  const { west, south, east, north } = viewport.bounds;
                  changeFilters({
                    bounds: encodeGeoBox([west, south, east, north]),
                    subject: undefined,
                    area: undefined,
                  });
                }}
              >
                {m.geography_search_area({}, localized)}
              </Button>
            )}
            <Button type="button" variant="ghost" onClick={copyMapLink} disabled={visible?.nearby}>
              {m.geography_copy_link({}, localized)}
            </Button>
            {clipboard && (
              <span role="status" className="text-sm text-muted-foreground">
                {clipboard === 'copied'
                  ? m.geography_link_copied({}, localized)
                  : m.geography_link_failed({}, localized)}
              </span>
            )}
          </div>
          {!fixedScope && !searchVisit && (
            <fieldset className="mt-3 flex flex-wrap items-end gap-2 rounded-lg border px-3 pb-3 pt-1">
              <legend className="px-1 text-sm font-medium">{m.geography_nearby({}, localized)}</legend>
              <label className="grid gap-1 text-xs font-medium">
                {m.geography_radius({}, localized)}
                <NativeSelect
                  value={radius}
                  onChange={(event) => setRadius(Number(event.currentTarget.value) as Radius)}
                >
                  {radii.map((distance) => (
                    <NativeSelectOption value={distance} key={distance}>
                      {m.geography_kilometers({ distance }, localized)}
                    </NativeSelectOption>
                  ))}
                </NativeSelect>
              </label>
              <Button type="button" variant="outline" onClick={requestDeviceLocation} disabled={busy}>
                {m.geography_device_location({}, localized)}
              </Button>
              {viewport && (
                <Button
                  type="button"
                  variant="ghost"
                  disabled={busy}
                  onClick={() => searchNearby([viewport.camera.longitude, viewport.camera.latitude])}
                >
                  {m.geography_near_map_center({}, localized)}
                </Button>
              )}
              {locationError && (
                <p className="basis-full text-sm text-destructive" role="status">
                  {m.geography_location_failed({}, localized)}
                </p>
              )}
            </fieldset>
          )}
        </div>
        <GeoResultList
          locale={locale}
          page={page}
          unavailable={visible?.state === 'unavailable'}
          cursors={visible?.cursors ?? []}
          busy={busy}
          nearby={visible?.nearby ?? false}
          selected={selected}
          port={port}
          zone={zone}
          onDenied={onDenied}
          onDefault={() => {
            if (visible?.state === 'unavailable' && cursor) onSearch({ ...search, cursor: undefined }, true);
            else defaultVisit();
          }}
          onSelect={selectPlacement}
          onArea={
            searchVisit
              ? undefined
              : (id) =>
                  changeFilters({
                    area: id,
                    subject: undefined,
                    bounds: undefined,
                    q: undefined,
                    layer: undefined,
                    lon: undefined,
                    lat: undefined,
                    z: undefined,
                  })
          }
          onPage={(next) => {
            cursorTrail.current = next;
            onSearch(geoSearch({ ...search, cursor: next.at(-1), selected: undefined }));
          }}
        />
      </div>
    </section>
  );
}

import { identifierPreview } from '@rezics/ui/short-identifier';
import { ResourceIdentifier } from '../../resource-identifier';
import type { GeoCluster } from '@rezics/geo-contract';
import { Menu, type MenuEntry } from '@rezics/ui/menu';
import { useLoadingFeedback } from '@rezics/ui/loading-feedback';
import { NativeDisclosure } from '@rezics/ui/native-disclosure';
import { Input } from '@rezics/ui/shadcn/input';
import { Button } from '@rezics/ui/shadcn/button';
import {
  BellIcon,
  ClipboardCheckIcon,
  EllipsisIcon,
  LocateFixedIcon,
  MapPinnedIcon,
  MessageSquareTextIcon,
  SearchIcon,
  LinkIcon,
} from 'lucide-react';
import { GeoChoice } from '../../geo/controls';
import { PageHeading } from '../../shell/page-heading';
import { useRegisterHeaderSearchPreset } from '../../search/header-search/preset';
import {
  lazy,
  Suspense,
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type RefObject,
} from 'react';
import { m } from '../../paraglide/messages.js';
import { getLocale } from '../../paraglide/runtime.js';
import type { GeoBasemapViewport } from '../../geo/geo-basemap';
import type { GeoMapCamera, GeoMapViewport } from './map-canvas';
import { AreaSubscriptionLink, GeoResultList, layerLabel } from './results';
import { nearbyPage, radii, smallerRadius, type Nearby } from './nearby';
import { readGeoSearchVisit } from './search-handoff';
import {
  cameraForGeometry,
  changeGeoFilters,
  defaultGeoCamera,
  encodeGeoBox,
  geoAddress,
  geoLayers,
  geoQueryLimit,
  geoSearch,
  queryForSearch,
  subjectMap,
  withoutGeoCursor,
  type GeoFilterChange,
  type GeoLayer,
  type GeoPage,
  type GeoPoint,
  type GeoQuery,
  type GeoReaderPort,
  type GeoSearch,
} from './model';

import { useScopedGeoClusters } from './use-scoped-geo-clusters';

const MapCanvas = lazy(() => import('./map-canvas'));
type Radius = (typeof radii)[number];
type Visit = { key: string; scope: string; applied: GeoQuery; nearby: Nearby | false; cursors: readonly string[] };
type Result = Visit & ({ state: 'ready'; page: GeoPage } | { state: 'unavailable'; restart?: boolean });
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

function areaLabel(page: GeoPage, area: string) {
  return page.items.find((row) => row.subjectId === area && (row.kind === 'cities' || row.kind === 'areas'))?.label;
}

function AreaFollow({
  area,
  preview,
  page,
  port,
  locale,
  onDenied,
  linkRef,
}: Pick<GeographyWorkspaceProps, 'port' | 'onDenied'> & {
  area: string;
  preview: ReturnType<typeof identifierPreview> | undefined;
  page: GeoPage;
  locale: ReturnType<typeof getLocale>;
  linkRef: RefObject<HTMLAnchorElement | null>;
}) {
  const kindId = useId();
  const nameId = useId();
  const label = areaLabel(page, area);
  const [resolved, setResolved] = useState<string>();

  // An area query can return only its members. Resolve the area itself without adding it to the page or pins.
  useEffect(() => {
    if (label) {
      setResolved(undefined);
      return;
    }
    const controller = new AbortController();
    const { signal } = controller;
    void port.query(queryForSearch({ subject: area }), signal).then(
      (reply) => {
        if (signal.aborted) return;
        if (reply.state === 'denied') onDenied();
        else setResolved(reply.state === 'ready' ? areaLabel(reply.data, area) : undefined);
      },
      () => {
        if (!signal.aborted) setResolved(undefined);
      },
    );
    return () => controller.abort();
  }, [area, label, onDenied, port]);

  return (
    <div className="flex min-w-0 flex-wrap items-center gap-x-4 gap-y-1 border-b pb-2 text-sm">
      <div className="min-w-0 flex-1 basis-48 wrap-anywhere">
        <span id={kindId} className="text-muted-foreground">
          {m.geo_subscription_fixed_area({}, { locale })}
        </span>{' '}
        <bdi id={nameId} className="font-semibold">
          {label ?? resolved}{' '}
          {((!label && !resolved) || preview?.value === area) && (
            <ResourceIdentifier value={area} preview={preview} label={m.geo_subscription_fixed_area({}, { locale })} />
          )}
        </bdi>
      </div>
      <AreaSubscriptionLink area={area} locale={locale} linkRef={linkRef} describedBy={kindId + ' ' + nameId} />
    </div>
  );
}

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
  const resultsId = useId();
  const locationNoticeId = useId();
  const selectionTarget = useRef<HTMLButtonElement>(null);
  const arrivalSelection = useRef<string | undefined>(undefined);
  const focusSelection = useRef<string | undefined>(undefined);
  const followTarget = useRef<HTMLAnchorElement>(null);
  const [areaPreview, setAreaPreview] = useState<ReturnType<typeof identifierPreview>>();
  const openingArea = useRef<string | undefined>(undefined);
  const { q, subject, area, zone, layer, bounds, cursor, searchVisit } = search;
  const sourceQuery = useMemo(() => (searchVisit ? readGeoSearchVisit(searchVisit)?.query : undefined), [searchVisit]);
  const [draft, setDraft] = useState(q ?? '');
  useLayoutEffect(() => setDraft(q ?? ''), [q]);
  // Camera and selection changes must not restart a read or replace a nearby search.
  const firstPage = useMemo(
    () => queryForSearch(geoSearch({ q, subject, area, zone, layer, bounds, searchVisit })),
    [q, subject, area, zone, layer, bounds, searchVisit],
  );
  const query = useMemo(() => (cursor ? { ...firstPage, cursor } : firstPage), [firstPage, cursor]);
  const queryKey = JSON.stringify(query);
  const [result, setResult] = useState<Result>();
  const scope = JSON.stringify([locale, subject, area, zone, searchVisit]);
  // Preserve the last ordinary page only inside the same disclosure scope.
  const visible =
    result?.scope === scope && (result.key === queryKey || (result.state === 'ready' && !result.nearby))
      ? result
      : undefined;
  const replacing = !!visible && visible.key !== queryKey;
  const page = visible?.state === 'ready' ? visible.page : undefined;
  const nearby = visible?.nearby ?? false;
  const selected = nearby
    ? page?.items.find((row) => row.id === nearby.selection)
    : search.selected
      ? page?.items.find((row) => row.id === search.selected)
      : page?.items.find((row) => row.subjectId === (subject ?? area));
  const activeArea = !fixedScope && !visible?.nearby ? visible?.applied.search.area : undefined;
  const [busy, setBusy] = useState(false);
  useLoadingFeedback((busy || replacing) && !!page);
  const [locationError, setLocationError] = useState(false);
  const [radius, setRadius] = useState<Radius>(5);
  const [viewport, setViewport] = useState<GeoMapViewport>();
  const [temporaryCamera, setTemporaryCamera] = useState<{ key: string; camera: GeoMapCamera }>();
  const [basemap, setBasemap] = useState<Basemap>();
  const [basemapUnavailable, setBasemapUnavailable] = useState(false);
  const [basemapRetry, setBasemapRetry] = useState(0);
  const [clipboard, setClipboard] = useState<'copied' | 'failed'>();
  useEffect(() => setClipboard(undefined), [search.selected, search.lon, search.lat, search.z, queryKey]);
  const activeSearch = useRef<AbortController | undefined>(undefined);
  const cursorTrail = useRef<readonly string[]>([]);
  const activeGeolocation = useRef<object | undefined>(undefined);
  const localized = { locale };
  const clusterQuery =
    !subject && !zone && (searchVisit || q || area || (layer && layer !== 'all')) ? firstPage : undefined;
  const clusterPort = port.clusters;
  const canShowClusters = !busy && !replacing && page !== undefined && !visible?.nearby;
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
  const frameSearch = !zone && !bounds && !!visible?.applied.search.q;
  const focusedCamera = useMemo(
    () =>
      (subject || area || searchVisit || frameSearch) && page?.items.length
        ? cameraForGeometry(page.items.map(({ geometry }) => geometry))
        : undefined,
    [subject, area, searchVisit, frameSearch, page],
  );
  const styleCenter = basemap?.center;
  const initialCamera = focusedCamera
    ? focusedCamera
    : styleCenter
      ? { longitude: styleCenter[0] ?? 0, latitude: styleCenter[1] ?? 24, zoom: basemap?.zoom ?? 1 }
      : defaultGeoCamera;
  const pageCamera = replacing && viewport ? viewport.camera : initialCamera;
  const defaultCamera = search.lon === undefined ? pageCamera : cameraForSearch(search);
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

      try {
        const answer = await port.query(request, controller.signal);
        if (controller.signal.aborted) return;
        if (answer.state === 'denied') {
          setResult(undefined);
          onDenied();
        } else if (answer.state === 'ready') {
          const page = answer.data;
          if (visit.nearby && visit.nearby.kind === 'device') {
            // Only the fact that more results exist may outlive this one-shot query.
            setResult({
              ...visit,
              nearby: { ...visit.nearby, partial: !!page.next },
              state: 'ready',
              page: { items: page.items, next: null },
            });
          } else if (
            visit.nearby &&
            page.next &&
            (page.next === request.cursor || visit.nearby.previous.some((step) => step.cursor === page.next))
          ) {
            setResult({ ...visit, state: 'unavailable', restart: true });
            return;
          } else {
            setResult({ ...visit, state: 'ready', page });
          }
          if (visit.nearby && page.items.length) {
            const camera = cameraForGeometry(page.items.map(({ geometry }) => geometry));
            setTemporaryCamera({ key: visit.key, camera });
          }
        } else {
          setResult({ ...visit, state: 'unavailable', restart: !!answer.restart });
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
    void load(query, { key: queryKey, scope, applied: query, nearby: false, cursors: trail });
  }, [cursor, load, query, queryKey, scope]);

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

  const changeFilters = useCallback(
    (next: GeoFilterChange) => {
      const filter = changeGeoFilters(search, next, fixedScope);
      if (!filter) return;
      openingArea.current = next !== 'clear' && 'area' in next ? next.area : undefined;
      activeGeolocation.current = undefined;
      setTemporaryCamera(undefined);
      setClipboard(undefined);
      if (next === 'clear' || 'q' in next || 'area' in next) setDraft(filter.q ?? '');
      if (JSON.stringify(queryForSearch(filter)) === queryKey) defaultVisit();
      onSearch(filter);
    },
    [search, fixedScope, defaultVisit, onSearch, queryKey],
  );

  const inHeader = useRegisterHeaderSearchPreset(
    useMemo(() => {
      if (searchVisit) return null;
      const label = m.geography_search_label({}, { locale });
      return {
        list: {
          label,
          scopeLabel: (subject ? m.home_card_kind_subject : m.geography_map)({}, { locale }),
          placeholder: m.geography_search({}, { locale }),
          // Moving the camera or choosing a pin leaves the result query unchanged.
          draftKey: queryKey,
          conditions: subject
            ? []
            : geoLayers
                .filter((item) => item !== 'all')
                .map((item) => ({
                  id: item,
                  label: layerLabel(item, locale),
                  active: layer === item,
                  onSelect: (text: string) => changeFilters({ q: text, layer: item === layer ? 'all' : item }),
                })),
          query: q ?? '',
          maxLength: geoQueryLimit,
          onSubmit: (text: string) => changeFilters({ q: text }),
        },
      };
    }, [changeFilters, locale, q, searchVisit, queryKey, layer, subject]),
  );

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

  function selectFromMap(id: string) {
    if (busy || replacing) return;
    if (selected?.id === id) selectionTarget.current?.focus();
    else {
      focusSelection.current = id;
      selectPlacement(id);
    }
  }

  useLayoutEffect(() => {
    if (!area || openingArea.current !== area || !visible || replacing) return;
    openingArea.current = undefined;
    const link = followTarget.current;
    if (link && link.ownerDocument.activeElement === link.ownerDocument.body) link.focus();
  }, [area, replacing, visible]);

  // The shell parks focus on main while an incoming address waits for its admitted page.
  useLayoutEffect(() => {
    if (visible && !replacing && !visible.nearby) return;
    arrivalSelection.current = visible?.nearby ? undefined : search.selected;
    if (!search.selected) return;
    const controller = new AbortController();
    const cancel = () => {
      arrivalSelection.current = undefined;
    };
    for (const event of ['keydown', 'pointerdown', 'wheel']) {
      document.addEventListener(event, cancel, { capture: true, passive: true, signal: controller.signal });
    }
    return () => controller.abort();
  }, [replacing, search.selected, visible]);

  useLayoutEffect(() => {
    const target = selectionTarget.current;
    if (!visible || replacing) return;
    const arrival = arrivalSelection.current;
    arrivalSelection.current = undefined;
    if (!target || !selected) return;
    const document = target.ownerDocument;
    const active = document.activeElement;
    const returning =
      arrival === selected.id &&
      search.selected === arrival &&
      !visible.nearby &&
      (active === document.body ||
        active?.id === resultsId ||
        (active?.id === 'main-content' && active.contains(target)));
    const resumed = visible.nearby && visible.nearby.kind === 'map' && active?.id === resultsId;
    if (selected.id !== focusSelection.current && !returning && !resumed) return;
    focusSelection.current = undefined;
    target.focus({ preventScroll: true });
    // Give the newly opened actions room above phone navigation, after route scroll restoration.
    const frame = requestAnimationFrame(() => {
      if (document.activeElement === target) target.scrollIntoView({ block: 'nearest' });
    });
    return () => cancelAnimationFrame(frame);
  }, [replacing, resultsId, search.selected, selected, visible]);

  function selectPlacement(id: string) {
    if (busy || replacing) return;
    if (visible?.nearby && visible.state === 'ready')
      setResult({ ...visible, nearby: { ...visible.nearby, selection: id } });
    else onSearch(geoSearch({ ...search, selected: id }), true);
  }

  function readCenter(position: Extract<Nearby, { kind: 'map' }>) {
    const { search, window, cursor } = position;
    document.getElementById(resultsId)?.focus();
    void load(
      { search, window, ...(cursor ? { cursor } : {}) },
      { key: queryKey, scope, applied: query, nearby: position, cursors: [] },
    );
  }

  function searchNearby(center: GeoPoint, origin: 'map' | 'device') {
    if (searchVisit || fixedScope) return;
    setClipboard(undefined);
    const search = geoSearch({ q, layer });
    const window = { kind: 'radius' as const, center, radiusMeters: radius * 1_000 };
    if (origin === 'map') {
      readCenter({ kind: 'map', window, search, number: 1, previous: [] });
    } else {
      void load(
        { search, window },
        { key: queryKey, scope, applied: query, nearby: { kind: 'device', radius, partial: false }, cursors: [] },
      );
    }
  }

  function requestDeviceLocation() {
    if (searchVisit || fixedScope) return;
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
          searchNearby([coords.longitude, coords.latitude], 'device');
        },
        failed,
        { maximumAge: 0, timeout: 10_000, enableHighAccuracy: false },
      );
    } catch {
      failed();
    }
  }

  // A later page cannot be reconstructed without the original viewer's cursor.
  const sharedLocation = cursor && selected && !visible?.nearby ? subjectMap(selected, zone) : undefined;
  const copyLabel = (sharedLocation ? m.geography_copy_location : m.geography_copy_link)({}, localized);

  async function copyMapLink() {
    try {
      await navigator.clipboard.writeText(
        new URL(geoAddress(sharedLocation ?? withoutGeoCursor(search), locale), window.location.origin).href,
      );
      setClipboard('copied');
    } catch {
      setClipboard('failed');
    }
  }

  const target = selected?.subjectId ?? (search.selected || visible?.nearby ? undefined : (subject ?? area));
  const tools: MenuEntry[] = [
    {
      type: 'link',
      label: m.geo_subscription_heading({}, localized),
      href: `/${locale}/geography/subscriptions`,
      icon: <BellIcon />,
    },
    {
      type: 'link',
      label: m.geo_annotations_title({}, localized),
      href: `/${locale}/geo/annotations`,
      icon: <MessageSquareTextIcon />,
    },
  ];
  if (canReview)
    tools.push(
      { type: 'separator' },
      {
        type: 'link',
        label: m.geography_adoptable({}, localized),
        href: `/${locale}/geography/review${target ? '?subject=' + target : ''}`,
        icon: <ClipboardCheckIcon />,
      },
    );

  return (
    <section
      aria-labelledby={titleId}
      className="@container mx-auto w-full min-w-0 max-w-7xl space-y-4 pb-8 wrap-anywhere"
    >
      <header className="flex flex-wrap items-center gap-2">
        <PageHeading className="me-auto" id={titleId}>
          {m.geography_title({}, localized)}
        </PageHeading>
        <div className="flex min-w-0 items-center gap-2">
          {!searchVisit && (
            <div className="w-32 min-w-0 @xl:w-48">
              <GeoChoice<GeoLayer>
                compact
                label={m.geography_layers({}, localized)}
                options={geoLayers}
                value={layer ?? 'all'}
                describe={(kind) => layerLabel(kind, locale)}
                onChange={(layer) => changeFilters({ layer })}
              />
            </div>
          )}
          <Menu
            entries={tools}
            title={m.rw_geography_tools({}, localized)}
            backLabel={m.library_menu_back({}, localized)}
            trigger={
              <Button
                className="ui-touch-target"
                type="button"
                variant="outline"
                size="icon-lg"
                aria-label={m.rw_geography_tools({}, localized)}
              >
                <EllipsisIcon aria-hidden="true" />
              </Button>
            }
          />
        </div>
      </header>
      {searchVisit ? (
        <div className="flex flex-wrap items-center gap-3">
          <p className="min-w-0 text-sm font-medium wrap-anywhere">
            {m.guide_search_results({}, localized)}
            {sourceQuery && (
              <span className="font-normal">
                {' '}
                · <bdi>{sourceQuery}</bdi>
              </span>
            )}
          </p>
          <Button className="ui-control" type="button" variant="outline" onClick={leaveSearchVisit}>
            {m.geography_clear({}, localized)}
          </Button>
        </div>
      ) : (
        <div className="flex flex-wrap items-center gap-2 empty:hidden">
          {!inHeader && (
            <form
              className="flex min-w-0 flex-[2_1_22rem] items-center gap-2"
              onSubmit={(event) => {
                event.preventDefault();
                const text = new FormData(event.currentTarget).get('query');
                if (typeof text === 'string') changeFilters({ q: text });
              }}
            >
              <Input
                type="search"
                name="query"
                value={draft}
                onChange={(event) => setDraft(event.currentTarget.value)}
                maxLength={geoQueryLimit}
                aria-label={m.geography_search_label({}, localized)}
                placeholder={m.geography_search_label({}, localized)}
                className="min-w-0 flex-1"
              />
              <Button className="ui-control-lg" type="submit" size="lg" aria-label={m.geography_search({}, localized)}>
                <SearchIcon aria-hidden="true" />
                <span className="hidden @lg:inline">{m.geography_search({}, localized)}</span>
              </Button>
            </form>
          )}
          {((!fixedScope && (subject || area || bounds)) || (!inHeader && (q || layer))) && (
            <Button type="button" variant="ghost" className="ui-control" onClick={() => changeFilters('clear')}>
              {m.geography_clear({}, localized)}
            </Button>
          )}
        </div>
      )}
      {activeArea && page && (
        <AreaFollow
          key={scope}
          area={activeArea}
          preview={areaPreview}
          page={page}
          port={port}
          locale={locale}
          onDenied={onDenied}
          linkRef={followTarget}
        />
      )}
      <a className="sr-only focus:not-sr-only focus:underline" href={'#' + resultsId}>
        {m.geography_results({}, localized)}
      </a>
      <div className="grid min-w-0 items-start gap-4 @4xl:grid-cols-[minmax(0,1.6fr)_minmax(18rem,1fr)] @4xl:gap-6">
        <div className="min-w-0">
          <div className="h-[clamp(15rem,36dvh,26rem)] overflow-hidden rounded-xl bg-muted @4xl:h-[clamp(24rem,59dvh,44rem)]">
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
                  onSelect={selectFromMap}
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
              <Button
                className="ui-control-sm"
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => setBasemapRetry((attempt) => attempt + 1)}
              >
                {m.geography_retry({}, localized)}
              </Button>
            </div>
          )}
          <div className="mt-2 flex flex-wrap items-center gap-2">
            {!searchVisit && !fixedScope && (
              <Button
                className="ui-control"
                type="button"
                variant="outline"
                disabled={!viewport || busy || replacing}
                onClick={() => {
                  if (!viewport) return;
                  const { west, south, east, north } = viewport.bounds;
                  changeFilters({ bounds: encodeGeoBox([west, south, east, north]) });
                }}
              >
                <MapPinnedIcon aria-hidden="true" />
                {m.geography_search_area({}, localized)}
              </Button>
            )}
            <Button
              className="ui-control"
              type="button"
              variant="ghost"
              onClick={copyMapLink}
              aria-label={copyLabel}
              title={copyLabel}
              disabled={!!visible?.nearby || replacing || busy}
            >
              <LinkIcon aria-hidden="true" />
              <span className="hidden @xl:inline">{copyLabel}</span>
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
            <NativeDisclosure label={m.geography_nearby({}, localized)} className="mt-1">
              <fieldset
                aria-label={m.geography_nearby({}, localized)}
                className="flex min-w-0 flex-wrap items-end gap-2"
              >
                <div className="min-w-0 max-w-full">
                  <GeoChoice<Radius>
                    label={m.geography_radius({}, localized)}
                    options={radii}
                    value={radius}
                    describe={(distance) => m.geography_kilometers({ distance }, localized)}
                    onChange={setRadius}
                    disabled={busy}
                  />
                </div>
                <Button
                  className="ui-control"
                  type="button"
                  variant="outline"
                  aria-describedby={locationNoticeId}
                  onClick={requestDeviceLocation}
                  disabled={busy}
                >
                  <LocateFixedIcon aria-hidden="true" />
                  {m.geography_device_location({}, localized)}
                </Button>
                {viewport && (
                  <Button
                    className="ui-control"
                    type="button"
                    variant="ghost"
                    disabled={busy}
                    onClick={() => searchNearby([viewport.camera.longitude, viewport.camera.latitude], 'map')}
                  >
                    {m.geography_near_map_center({}, localized)}
                  </Button>
                )}
                <p id={locationNoticeId} className="basis-full text-sm text-muted-foreground">
                  {m.rw_geography_privacy({}, localized)}
                </p>
                {locationError && (
                  <p className="basis-full text-sm text-destructive" role="status">
                    {m.geography_location_failed({}, localized)}
                  </p>
                )}
              </fieldset>
            </NativeDisclosure>
          )}
        </div>
        <GeoResultList
          headingId={resultsId}
          selectionTarget={selectionTarget}
          replacing={replacing}
          applied={visible?.nearby ? undefined : visible?.applied.search}
          bounded={!!bounds}
          locale={locale}
          page={page}
          unavailable={visible?.state === 'unavailable'}
          cursors={visible?.cursors ?? []}
          busy={busy || replacing}
          nearby={nearby}
          restart={visible?.state === 'unavailable' && !!visible.restart}
          onNearbyPage={(action) => {
            if (!nearby || nearby.kind !== 'map' || busy || replacing) return;
            const position = nearbyPage(nearby, action, page?.next);
            if (!position) return;
            if (action === 'narrow') setRadius(smallerRadius(nearby)!);
            readCenter(position);
          }}
          selected={selected}
          selectionMissing={Boolean(
            (nearby ? nearby.selection : search.selected) && page && !selected && !busy && !replacing,
          )}
          port={port}
          zone={zone}
          onDenied={onDenied}
          onDefault={() => {
            arrivalSelection.current = search.selected;
            defaultVisit();
          }}
          onSelect={(id) => {
            const row = page?.items.find((item) => item.id === id);
            if (!row || busy || replacing) return;
            if (selected?.id !== id) focusSelection.current = id;
            if (visible?.nearby) {
              setTemporaryCamera({ key: queryKey, camera: cameraForGeometry([row.geometry]) });
              selectPlacement(id);
              return;
            }
            const { longitude: lon, latitude: lat, zoom: z } = cameraForGeometry([row.geometry]);
            onSearch(geoSearch({ ...search, selected: id, lon, lat, z }), true);
          }}
          onArea={
            searchVisit || fixedScope
              ? undefined
              : (id, preview) => {
                  setAreaPreview(preview);
                  changeFilters({ area: id });
                }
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

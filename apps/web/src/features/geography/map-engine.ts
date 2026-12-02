import {
  addProtocol,
  Map as MapLibreMap,
  NavigationControl,
  setWorkerUrl,
  type GeoJSONSource,
  type LngLatBounds,
  type MapMovementEvent,
  type MapOptions,
  type Point,
} from 'maplibre-gl';
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url';
import { FetchSource, PMTiles, Protocol } from 'pmtiles';
import type { GeoMapBounds, GeoMapCamera, GeoMapFeature, GeoMapViewport, MapCanvasProps } from './map-canvas.tsx';
import 'maplibre-gl/dist/maplibre-gl.css';
import './map-canvas.css';

const sourcePrefix = 'rezics-geography-results';
const areaLayer = 'rezics-geography-area';
const lineLayer = 'rezics-geography-outline';
const pointLayer = 'rezics-geography-point';
const featureLayers = [areaLayer, lineLayer, pointLayer];
const activeState = ['boolean', ['feature-state', 'selected'], false] as const;
const normalColor = '#195a83';
const activeColor = '#873506';
const programmaticMove = { rezicsGeographyMove: true };

setWorkerUrl(workerUrl);

const protocol = new Protocol();
addProtocol('pmtiles', (request, abort) => {
  const archive =
    request.type === 'json'
      ? request.url.slice('pmtiles://'.length)
      : /^pmtiles:\/\/(.+)\/\d+\/\d+\/\d+$/u.exec(request.url)?.[1];
  if (!archive) throw new Error('Missing basemap archive URL');
  const url = new URL(archive, window.location.href);
  if (url.origin !== window.location.origin || url.username || url.password) {
    throw new Error('Basemap archive must use the application origin');
  }
  if (!protocol.get(archive)) {
    // PMTiles 4.5 forwards credentials unchanged to fetch. Its declaration omits the standard "omit" value.
    const credentialFree = 'omit' as RequestCredentials as ConstructorParameters<typeof FetchSource>[2];
    protocol.add(new PMTiles(new FetchSource(archive, undefined, credentialFree)));
  }
  return protocol.tile(request, abort);
});

function wrapLongitude(longitude: number): number {
  return ((((longitude + 180) % 360) + 360) % 360) - 180;
}

function readBounds(bounds: LngLatBounds): GeoMapBounds {
  const west = bounds.getWest();
  const east = bounds.getEast();
  const wrapsFullWorld = east - west >= 360;
  const eastWrapped = wrapLongitude(east);
  return {
    west: wrapsFullWorld ? -180 : wrapLongitude(west),
    south: Math.max(-90, bounds.getSouth()),
    east: wrapsFullWorld || eastWrapped === -180 ? 180 : eastWrapped,
    north: Math.min(90, bounds.getNorth()),
  };
}

function collection(features: readonly GeoMapFeature[]): Parameters<GeoJSONSource['setData']>[0] {
  return {
    type: 'FeatureCollection',
    features: features.map(({ id, geometry }) => ({ type: 'Feature', id, geometry, properties: { placementId: id } })),
  };
}

function installLayers(map: MapLibreMap, sourceId: string) {
  map.addLayer({
    id: areaLayer,
    type: 'fill',
    source: sourceId,
    paint: {
      'fill-color': ['case', [...activeState], activeColor, normalColor],
      'fill-opacity': ['case', [...activeState], 0.36, 0.17],
    },
  });
  map.addLayer({
    id: lineLayer,
    type: 'line',
    source: sourceId,
    paint: {
      'line-color': ['case', [...activeState], activeColor, normalColor],
      'line-width': ['case', [...activeState], 3, 2],
    },
  });
  map.addLayer({
    id: pointLayer,
    type: 'circle',
    source: sourceId,
    paint: {
      'circle-color': ['case', [...activeState], activeColor, normalColor],
      'circle-radius': ['case', [...activeState], 8, 5],
      'circle-stroke-color': '#ffffff',
      'circle-stroke-width': 2,
    },
  });
}

function accessWasDenied(error: unknown): boolean {
  return (
    typeof error === 'object' && error !== null && 'status' in error && (error.status === 401 || error.status === 403)
  );
}

type GeoMapOptions = Pick<
  MapCanvasProps,
  'style' | 'camera' | 'features' | 'label' | 'onSelect' | 'onViewportChange'
> & {
  selectedId: string | null | undefined;
  locale: MapOptions['locale'];
  transformRequest: NonNullable<MapOptions['transformRequest']>;
  onReady: () => void;
  onFailure: (accessDenied: boolean) => void;
};

interface Overlay {
  sourceId: string;
  featureIds: Set<string>;
  visible: boolean;
  pickedId: string | null;
}

export interface GeoMap {
  remove: () => void;
  setCamera: (camera: GeoMapCamera) => void;
  setFeatures: (features: readonly GeoMapFeature[], selectedId: string | null | undefined) => void;
  setLabel: (label: string) => void;
}

export function createGeoMap(container: HTMLElement, options: GeoMapOptions): GeoMap {
  const map = new MapLibreMap({
    container,
    style: options.style,
    center: [options.camera.longitude, options.camera.latitude],
    zoom: options.camera.zoom,
    bearing: 0,
    pitch: 0,
    maxPitch: 0,
    dragRotate: false,
    touchPitch: false,
    scrollZoom: false,
    localIdeographFontFamily: false,
    trackResize: false,
    transformRequest: options.transformRequest,
    ...(options.locale && { locale: options.locale }),
  });
  map.keyboard.disableRotation();
  map.touchZoomRotate.disableRotation();
  map.addControl(new NavigationControl({ showCompass: false }), 'top-right');
  const canvas = map.getCanvas();
  canvas.setAttribute('aria-label', options.label);

  let features = options.features;
  let selectedId = options.selectedId;
  let overlay: Overlay | null = null;
  let overlayRevision = 0;
  let ready = false;
  let failed = false;

  function reportViewport(source: GeoMapViewport['source']) {
    if (failed) return;
    const center = map.getCenter();
    options.onViewportChange({
      camera: { longitude: wrapLongitude(center.lng), latitude: center.lat, zoom: map.getZoom() },
      bounds: readBounds(map.getBounds()),
      source,
    });
  }

  function updateSelection(current: Overlay) {
    const { sourceId, featureIds, pickedId } = current;
    const nextId = selectedId && featureIds.has(selectedId) ? selectedId : null;
    if (nextId === pickedId) return;
    if (pickedId) map.removeFeatureState({ source: sourceId, id: pickedId }, 'selected');
    if (nextId) map.setFeatureState({ source: sourceId, id: nextId }, { selected: true });
    current.pickedId = nextId;
  }

  function replaceOverlay() {
    const prior = overlay;
    overlay = null;
    if (prior) {
      canvas.style.cursor = '';
      if (prior.visible) for (const layer of featureLayers) map.removeLayer(layer);
      map.removeSource(prior.sourceId);
      // Clear the previous WebGL frame before sending the replacement to the worker.
      if (prior.visible) map.redraw();
    }
    if (features.length === 0) return;

    // A new source owns new tiles. An earlier source's cached geometry cannot render under this revision.
    const next: Overlay = {
      sourceId: `${sourcePrefix}-${++overlayRevision}`,
      featureIds: new Set(features.map(({ id }) => id)),
      visible: false,
      pickedId: null,
    };
    overlay = next;
    map.addSource(next.sourceId, { type: 'geojson', data: collection([]), promoteId: 'placementId' });
    const source = map.getSource<GeoJSONSource>(next.sourceId);
    if (!source) {
      fail(false);
      return;
    }

    void source
      .setData(collection(features))
      .then(() => {
        if (failed || overlay !== next) return;
        installLayers(map, next.sourceId);
        next.visible = true;
        updateSelection(next);
      })
      .catch(() => {
        if (overlay === next) fail(false);
      });
  }

  function pick(point: Point): string | undefined {
    if (!overlay?.visible || failed) return;
    const { featureIds } = overlay;
    const { x, y } = point;
    const radius = 6;
    const rows = map.queryRenderedFeatures(
      [
        [x - radius, y - radius],
        [x + radius, y + radius],
      ],
      { layers: featureLayers },
    );
    return rows.find(({ properties }) => featureIds.has(properties.placementId))?.properties.placementId;
  }

  function fail(accessDenied: boolean) {
    if (failed) return;
    failed = true;
    options.onFailure(accessDenied);
  }

  map.on('load', () => {
    if (failed) return;
    ready = true;
    replaceOverlay();
    if (failed) return;
    options.onReady();
    reportViewport('initial');
  });
  map.on('error', (event) => {
    const accessDenied = accessWasDenied(event.error);
    const overlayFailed = overlay && 'sourceId' in event && event.sourceId === overlay.sourceId;
    if (accessDenied || !ready || overlayFailed) fail(accessDenied);
  });
  map.on('webglcontextlost', () => fail(false));
  map.on('moveend', (event: MapMovementEvent & { rezicsGeographyMove?: boolean }) => {
    if (ready) reportViewport(event.rezicsGeographyMove ? 'programmatic' : 'user');
  });
  map.on('mousemove', ({ point }) => {
    canvas.style.cursor = pick(point) ? 'pointer' : '';
  });
  map.on('click', ({ point }) => {
    const id = pick(point);
    if (id !== undefined) options.onSelect(id);
  });

  const observer = new ResizeObserver(() => {
    if (!failed && container.clientWidth && container.clientHeight) map.resize(programmaticMove);
  });
  observer.observe(container);

  return {
    remove() {
      failed = true;
      overlay = null;
      observer.disconnect();
      map.remove();
    },
    setCamera(camera) {
      if (failed) return;
      const center = map.getCenter();
      const epsilon = 0.00001;
      if (
        Math.abs(wrapLongitude(center.lng - camera.longitude)) < epsilon &&
        Math.abs(center.lat - camera.latitude) < epsilon &&
        Math.abs(map.getZoom() - camera.zoom) < epsilon
      ) {
        return;
      }
      map.jumpTo({ center: [camera.longitude, camera.latitude], zoom: camera.zoom }, programmaticMove);
    },
    setFeatures(nextFeatures, nextSelectedId) {
      if (failed) return;
      selectedId = nextSelectedId;
      if (features !== nextFeatures) {
        features = nextFeatures;
        if (ready) replaceOverlay();
      } else if (overlay?.visible) {
        updateSelection(overlay);
      }
    },
    setLabel(label) {
      canvas.setAttribute('aria-label', label);
    },
  };
}

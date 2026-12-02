import { useLayoutEffect, useRef, useState } from 'react';
import type { GeoJSONSource, MapOptions, RequestTransformFunction } from 'maplibre-gl';
import type { GeoCluster } from '@rezics/geo-contract';
import type { GeoMap } from './map-engine.ts';

export interface GeoMapCamera {
  longitude: number;
  latitude: number;
  zoom: number;
}

export interface GeoMapBounds {
  west: number;
  south: number;
  east: number;
  north: number;
}

export interface GeoMapViewport {
  camera: GeoMapCamera;
  bounds: GeoMapBounds;
  source: 'initial' | 'programmatic' | 'user';
}

type GeoJsonData = Exclude<Parameters<GeoJSONSource['setData']>[0], string>;
type GeoJsonFeature = Extract<GeoJsonData, { type: 'Feature' }>;

export interface GeoMapFeature {
  id: string;
  geometry: GeoJsonFeature['geometry'];
  label: string;
}

export interface MapCanvasProps {
  style: NonNullable<MapOptions['style']>;
  camera: GeoMapCamera;
  features: readonly GeoMapFeature[];
  clusters?: readonly GeoCluster[] | undefined;
  clusterLabel?: ((count: number) => string) | undefined;
  selectedId?: string | null | undefined;
  label: string;
  unavailableLabel: string;
  loadingLabel?: string;
  locale?: MapOptions['locale'];
  className?: string;
  transformRequest?: RequestTransformFunction;
  onSelect: (featureId: string) => void;
  onClusterSelect?: ((cluster: GeoCluster) => void) | undefined;
  onViewportMoving?: (() => void) | undefined;
  onViewportChange: (viewport: GeoMapViewport) => void;
  onAccessDenied?: () => void;
}

export default function MapCanvas(props: MapCanvasProps) {
  const { style, locale } = props;
  const container = useRef<HTMLDivElement>(null);
  const activeMap = useRef<GeoMap | null>(null);
  const current = useRef(props);
  const [status, setStatus] = useState<'loading' | 'ready' | 'unavailable'>('loading');

  useLayoutEffect(() => {
    const previous = current.current;
    current.current = props;
    const map = activeMap.current;
    if (!map) return;

    if (previous.features !== props.features || previous.selectedId !== props.selectedId) {
      map.setFeatures(props.features, props.selectedId);
    }

    if (previous.clusters !== props.clusters) {
      map.setClusters(props.clusters);
    } else if (
      previous.clusterLabel !== props.clusterLabel ||
      Boolean(previous.onClusterSelect) !== Boolean(props.onClusterSelect)
    ) {
      map.updateClusterControls();
    }

    if (
      previous.camera.longitude !== props.camera.longitude ||
      previous.camera.latitude !== props.camera.latitude ||
      previous.camera.zoom !== props.camera.zoom
    ) {
      map.setCamera(props.camera);
    }
    if (previous.label !== props.label) map.setLabel(props.label);
  }, [props]);

  useLayoutEffect(() => {
    const element = container.current;
    if (!element) return;

    let mounted = true;
    let map: GeoMap | null = null;
    setStatus('loading');

    function failed(accessDenied = false) {
      if (!mounted) return;
      setStatus('unavailable');
      if (accessDenied) current.current.onAccessDenied?.();
      // Failure may be emitted from inside a MapLibre render or tile callback.
      queueMicrotask(() => {
        if (!mounted) return;
        map?.remove();
        map = null;
        activeMap.current = null;
        element?.replaceChildren();
      });
    }

    void import('./map-engine.ts')
      .then(({ createGeoMap }) => {
        if (!mounted) return;
        map = createGeoMap(element, {
          style,
          locale,
          camera: current.current.camera,
          features: current.current.features,
          clusters: current.current.clusters,
          clusterLabel: (count) => current.current.clusterLabel?.(count) ?? String(count),
          canSelectCluster: () => Boolean(current.current.onClusterSelect),
          selectedId: current.current.selectedId,
          label: current.current.label,
          transformRequest: (url, resource) => current.current.transformRequest?.(url, resource),
          onSelect: (id) => {
            if (mounted) current.current.onSelect(id);
          },
          onClusterSelect: (cluster) => {
            if (mounted) current.current.onClusterSelect?.(cluster);
          },
          onViewportMoving: () => {
            if (mounted) current.current.onViewportMoving?.();
          },
          onViewportChange: (viewport) => {
            if (mounted) current.current.onViewportChange(viewport);
          },
          onReady: () => {
            if (mounted) setStatus('ready');
          },
          onFailure: failed,
        });
        activeMap.current = map;
      })
      .catch(() => failed());

    return () => {
      mounted = false;
      map?.remove();
      activeMap.current = null;
    };
  }, [style, locale]);

  return (
    <div
      role="group"
      aria-label={props.label}
      aria-busy={status === 'loading'}
      className={`relative isolate overflow-hidden bg-muted ${props.className ?? 'h-[min(62vh,36rem)] min-h-64 rounded-xl'}`}
      data-geo-map={status}
      data-feature-count={props.features.length}
    >
      <div className="rezics-geo-map-container absolute inset-0" ref={container} />
      {status !== 'ready' && (
        <p
          className="absolute inset-0 grid place-content-center bg-muted px-4 text-center text-sm text-muted-foreground"
          role="status"
        >
          {status === 'loading' ? (props.loadingLabel ?? 'Loading map…') : props.unavailableLabel}
        </p>
      )}
    </div>
  );
}

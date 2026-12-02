import type { GeoCluster, GeoClusterPage, GeoScopedClusterRequest } from '@rezics/geo-contract';
import { useCallback, useLayoutEffect, useRef, useState } from 'react';
import type { GeoMapViewport } from './map-canvas';
import { encodeGeoBox, parseGeoBox, type GeoReply } from './model';

const maximumClusterZoom = 8;
const viewportDelayMs = 160;
const maximumRetries = 2;

export type GeoClusterReply = GeoReply<GeoClusterPage> | { state: 'preparing'; retryAfterMs: number };

type ClusterLoader = (criteria: GeoScopedClusterRequest, signal: AbortSignal) => Promise<GeoClusterReply>;

export function useScopedGeoClusters({
  scopeKey,
  load,
  onDenied,
}: {
  scopeKey: string | undefined;
  load?: ClusterLoader | undefined;
  onDenied: () => void;
}) {
  const [criteria, setCriteria] = useState<GeoScopedClusterRequest>();
  const active = useRef<AbortController | undefined>(undefined);
  const [accepted, setAccepted] = useState<{
    criteria: GeoScopedClusterRequest;
    scopeKey: string;
    loader: ClusterLoader;
    clusters: readonly GeoCluster[];
  }>();

  const onViewportMoving = useCallback(() => {
    active.current?.abort();
    setCriteria(undefined);
    setAccepted(undefined);
  }, []);

  const onViewportChange = useCallback((view: GeoMapViewport) => {
    const { west, south, east, north } = view.bounds;
    const zoom = Math.floor(view.camera.zoom);
    const viewport =
      zoom >= 0 && zoom <= maximumClusterZoom ? parseGeoBox(encodeGeoBox([west, south, east, north])) : undefined;
    setCriteria((current) => {
      if (!viewport) return undefined;
      if (current?.zoom === zoom && current.viewport.every((edge, index) => edge === viewport[index])) return current;
      return { viewport, zoom, limit: 100 };
    });
  }, []);

  useLayoutEffect(() => {
    if (!scopeKey || !load || !criteria) {
      setAccepted(undefined);
      return;
    }
    const controller = new AbortController();
    active.current = controller;
    let timer: ReturnType<typeof setTimeout>;

    async function read(clusterCriteria: GeoScopedClusterRequest, authority: string, retries: number) {
      if (controller.signal.aborted || !load) return;
      try {
        const result = await load(clusterCriteria, controller.signal);
        if (controller.signal.aborted) return;
        if (result.state === 'denied') {
          setAccepted(undefined);
          onDenied();
        } else if (result.state === 'preparing' && retries < maximumRetries) {
          timer = setTimeout(() => void read(clusterCriteria, authority, retries + 1), result.retryAfterMs);
        } else if (result.state === 'ready' && result.data.next === null && result.data.items.length) {
          // Native must supply a complete rendered page. An unavailable overlay leaves the exact pins in place.
          setAccepted({ scopeKey: authority, criteria: clusterCriteria, loader: load, clusters: result.data.items });
        }
      } catch {
        // Preserve the independently admitted exact page when the aggregate cannot be fetched.
      }
    }

    timer = setTimeout(() => void read(criteria, scopeKey, 0), viewportDelayMs);
    return () => {
      controller.abort();
      clearTimeout(timer);
    };
  }, [criteria, load, onDenied, scopeKey]);

  return {
    clusters:
      load && accepted?.loader === load && scopeKey === accepted.scopeKey && criteria === accepted.criteria
        ? accepted.clusters
        : undefined,
    onViewportChange,
    onViewportMoving,
  };
}

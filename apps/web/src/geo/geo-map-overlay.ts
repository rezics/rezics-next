import type { EarthGeometry, GeoQuery, GeoQueryPage } from '@rezics/geo-contract';
import type { GeoMapLayerRead, GeoMapLayerResult } from './geo-map-layers.ts';

type MapProperties =
  | { kind: 'feature'; subjectId: string; versionId: string }
  | { kind: 'cluster'; cellId: string; count: number };

export type GeoMapOverlay = {
  source: {
    type: 'FeatureCollection';
    features: { type: 'Feature'; id: string; geometry: EarthGeometry; properties: MapProperties }[];
  };
  next: GeoQueryPage['next'];
};

export function geoMapOverlay(page: GeoQueryPage): GeoMapOverlay {
  return {
    source: {
      type: 'FeatureCollection',
      features: page.items.map((item) => {
        if (item.kind === 'cluster') {
          const { cellId, center, count } = item;
          return {
            type: 'Feature',
            id: 'cluster:' + cellId,
            geometry: { type: 'Point', coordinates: center },
            properties: { kind: 'cluster', cellId, count },
          };
        }
        const { subjectId, versionId, geometry } = item.location;
        return {
          type: 'Feature',
          id: 'subject:' + subjectId,
          geometry,
          properties: { kind: 'feature', subjectId, versionId },
        };
      }),
    },
    next: page.next,
  };
}

type KernelMapQuery = (
  query: GeoQuery,
  options: { fetch: GeoMapLayerRead<GeoQuery>['fetch'] },
) => Promise<{ status: number; data: GeoQueryPage | null }>;

export function kernelGeoMapLayerLoader(query: KernelMapQuery) {
  return async ({ window, fetch }: GeoMapLayerRead<GeoQuery>): Promise<GeoMapLayerResult<GeoMapOverlay>> => {
    const result = await query(window, { fetch });
    if (result.status === 200 && result.data) return { state: 'ready', data: geoMapOverlay(result.data) };
    if (result.status === 401 || result.status === 403 || result.status === 404) return { state: 'concealed' };
    return { state: 'unavailable' };
  };
}

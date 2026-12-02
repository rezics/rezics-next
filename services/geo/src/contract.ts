import type {
  AreaGeometry,
  BoundingBox,
  EarthGeometry,
  GeoBatchPage,
  GeoFeature,
  GeoLocation,
  GeoQuery,
  GeoQueryPage,
  GeoWindow,
  MultiPolygon,
  Polygon,
  Position,
} from '@rezics/geo-contract';

export type { GeoCluster, GeoFeature, GeoLocation, GeoQuery, GeoWindow } from '@rezics/geo-contract';
export type GeoPosition = Position;
export type GeoBbox = BoundingBox;
export type GeoPolygon = Polygon;
export type GeoMultiPolygon = MultiPolygon;
export type GeoArea = AreaGeometry;
export type GeoGeometry = EarthGeometry;
export type GeoQueryResult = GeoQueryPage;
export type GeoBatchResult = GeoBatchPage;

export type GeoReadableScope = {
  subjectIds: readonly string[];
  versions?: readonly { subjectId: string; versionId: string }[];
};
export type GeoProjectionMarker = { generation: string; asOf: string };
/** The most recent effective validity boundary, on the same snapshot as the projection marker. */
export type GeoProjectionObservation = GeoProjectionMarker & { validityBoundary: string | null };
export type GeoCandidate = GeoFeature & { cursor: string };
export type GeoCandidatePage = { items: GeoCandidate[]; next: string | null; marker: GeoProjectionMarker };
export type GeoProjectionChange = {
  generation: string;
  kind: 'selected' | 'invalidated';
  subjectId: string;
  previousVersionId: string | null;
  versionId: string | null;
};
export type GeoChangeQuery = { after?: string; limit?: number };
export type GeoChangePage = { items: GeoProjectionChange[]; next: string | null };

export type GeoSelection = GeoLocation & {
  source: { provider: string; recordId: string; revision: string };
  observedAt: string;
  validFrom?: string;
  validUntil?: string;
  revision: string;
};

export type GeoEvaluation = { window: GeoWindow; location: { geometry: GeoGeometry } };

export type GeoInvalidation = { subjectId: string; revision: string };
export type GeoWriteResult = { status: 'applied' | 'unchanged' | 'stale' | 'conflict' };

export interface GeoPort {
  query(input: GeoQuery, scope: GeoReadableScope): Promise<GeoQueryResult>;
  candidates(input: GeoQuery, marker?: GeoProjectionMarker): Promise<GeoCandidatePage>;
  evaluate(input: GeoEvaluation): Promise<{ matches: boolean }>;
  observeProjection(): Promise<GeoProjectionObservation>;
  verifyProjection(marker: GeoProjectionMarker): Promise<void>;
  changes(input: GeoChangeQuery): Promise<GeoChangePage>;
  readMany(input: GeoReadableScope): Promise<GeoBatchResult>;
  select(input: GeoSelection): Promise<GeoWriteResult>;
  invalidate(input: GeoInvalidation): Promise<GeoWriteResult>;
}

export class GeoInputError extends Error {
  override name = 'GeoInputError';
}

export class GeoProjectionChangedError extends Error {
  override name = 'GeoProjectionChangedError';
}

export class GeoQueryUnavailableError extends Error {
  override name = 'GeoQueryUnavailableError';
}

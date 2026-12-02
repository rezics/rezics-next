export type Position = [longitude: number, latitude: number];
export type BoundingBox = [west: number, south: number, east: number, north: number];

export type Polygon = { type: 'Polygon'; coordinates: Position[][] };
export type MultiPolygon = { type: 'MultiPolygon'; coordinates: Position[][][] };
export type AreaGeometry = Polygon | MultiPolygon;

export type EarthGeometry =
  | { type: 'Point'; coordinates: Position }
  | { type: 'MultiPoint' | 'LineString'; coordinates: Position[] }
  | { type: 'MultiLineString'; coordinates: Position[][] }
  | AreaGeometry;

export type GeoWindow =
  | { kind: 'viewport'; bbox: BoundingBox }
  | { kind: 'radius'; center: Position; radiusMeters: number }
  | { kind: 'contains'; point: Position }
  | { kind: 'intersects'; geometry: AreaGeometry };

export type GeoQuery = {
  window: GeoWindow;
  mode?: 'features' | 'clusters';
  zoom?: number;
  limit?: number;
  cursor?: string;
};

export type GeoSubjectDisplay = { label: string | null; type: string };

export type GeoLocation = {
  subjectId: string;
  versionId: string;
  space: 'earth';
  geometry: EarthGeometry;
  accuracyMeters: number | null;
  subject?: GeoSubjectDisplay;
};

export type GeoFeature = { kind: 'feature'; location: GeoLocation; distanceMeters?: number };
export type GeoCluster = { kind: 'cluster'; cellId: string; center: Position; count: number };
export type GeoScopedClusterRequest = { viewport: BoundingBox; zoom: number; limit?: number; cursor?: string };
export type GeoClusterPage = { items: GeoCluster[]; next: string | null };
export type GeoQueryPage = { items: (GeoFeature | GeoCluster)[]; next: string | null };
export type GeoBatchQuery = { subjectIds: string[] };
export type GeoBatchPage = { locations: GeoLocation[] };

export const GEO_BATCH_LIMIT = 100;
export const GEO_PAGE_LIMIT = 100;
export const GEO_DEFAULT_LIMIT = 50;
export const GEO_RADIUS_LIMIT_METERS = 100_000;
export const GEO_INTERSECTION_VERTEX_LIMIT = 4096;
export const GEO_MAX_ZOOM = 22;

export type * from './place.ts';
export {
  GEO_SEARCH_CRITERIA_MAX_BYTES,
  GeoSearchCriteriaError,
  parseGeoSearchCriteria,
  type GeoSearchCriteria,
  type GeoSearchWindow,
} from './search.ts';

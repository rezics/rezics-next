import type { AreaGeometry, Position } from './index.ts';

export type GeoPlaceKind = 'country' | 'administrativeArea' | 'city' | 'venue' | 'place' | 'address';

type LocalizedText = { language: string; value: string };
type PlaceName = LocalizedText & { kind: 'primary' | 'alias' };
type PlaceParentClaim = { claimId: string; externalId: string };

export type GeoPlaceAddress = { lines: LocalizedText[]; postalCode?: string };
type PlaceSourceRecord = {
  external_id: string;
  record_revision: string;
  digest: string;
  field_group: 'facts';
};
export type GeoPlaceSource = PlaceSourceRecord & { source: 'wikidata'; converter_revision: 'wikidata-place@1' };
export type GeoPlaceRef = { subjectId: string; versionId?: string };
export type GeoPlaceDetails = {
  subjectId: string;
  versionId: string;
  kind: GeoPlaceKind;
  names: PlaceName[];
  parents: string[];
  address?: GeoPlaceAddress;
  geometryVersionId: string | null;
  geometrySource?: GeoPlaceBoundarySource;
  geometryCitation?: string;
  source: GeoPlaceSource;
  citation: string;
};
export type GeoPlaceCandidateRef = { subjectId: string; candidateId: string };
export type GeoPlaceSnapshot = {
  source: GeoPlaceSource;
  citation: string;
  kind: GeoPlaceKind;
  names: PlaceName[];
  parents: PlaceParentClaim[];
  countries?: PlaceParentClaim[];
  japanMunicipalityCodes?: { code: string; claimId: string }[];
  address?: GeoPlaceAddress;
  points: { coordinates: Position; accuracyMeters: number | null; claimId: string }[];
  gaps?: { property: string; reason: string; claimId?: string }[];
};
export type GeoPlaceCandidate = GeoPlaceCandidateRef & {
  currentVersionId: string | null;
  snapshot: GeoPlaceSnapshot;
};
export type GeoPlaceProposal = { subjectId: string; snapshot: GeoPlaceSnapshot };
export type GeoPlaceAdoption = GeoPlaceCandidateRef & {
  expectedVersionId: string | null;
  previousSourceSubjectId?: string;
  parents: { subjectId: string; claimId: string }[];
  geometry: { claimId: string } | { boundaryCandidateId: string } | null;
};
export type GeoPlaceSelection = { subjectId: string; versionId: string };
export type GeoPlaceRetirement = {
  subjectId: string;
  expectedVersionId: string;
  transition:
    | { kind: 'correction' | 'withdrawal' }
    | { kind: 'merge'; successorId: string }
    | { kind: 'split'; successorIds: string[] };
};
export type GeoPlaceRetired = { subjectId: string; retiredVersionId: string };

type LookupOptions = { limit?: number; language?: string };
export type GeoPlaceSearch = LookupOptions & { query: string; postalCode?: string; parentSubjectId?: string };
export type GeoPlaceReverse = LookupOptions & { coordinate: Position; radiusMeters: number };
export type GeoPlaceMatches = {
  status: 'none' | 'matches' | 'ambiguous';
  partial: boolean;
  items: {
    subjectId: string;
    versionId: string;
    kind: GeoPlaceKind;
    name: string;
    parents: string[];
    address?: GeoPlaceAddress;
    distanceMeters?: number;
  }[];
};

export type GeoPlaceBoundarySource = PlaceSourceRecord & { source: 'mlit_n03'; converter_revision: 'mlit-n03@1' };
export type GeoPlaceBoundary = {
  source: GeoPlaceBoundarySource;
  citation: string;
  wikidataId: string;
  geometry: AreaGeometry;
  accuracyMeters: null;
};
export type GeoPlaceBoundaryProposal = { subjectId: string; boundary: GeoPlaceBoundary };
export type GeoPlaceBoundaryCandidateRef = { subjectId: string; boundaryCandidateId: string };
export type GeoPlaceBoundaryCandidate = GeoPlaceBoundaryCandidateRef & { boundary: GeoPlaceBoundary };

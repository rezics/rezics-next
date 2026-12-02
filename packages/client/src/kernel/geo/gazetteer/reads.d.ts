import type { PlaceBoundary, PlaceBoundaryCandidateRef } from './boundary-contract.ts';
import type { Pool } from 'pg';
import { type PlaceLookupPorts } from './lookup.ts';
import type { PlaceDetails, PlaceGeometrySource, PlaceDetailsInput, PlaceSnapshot, PlaceVersionRef } from './contract.ts';
export type PlaceReadEvidence = {
    /** Requires a readable, current native Subject with no redirect. */
    canReadSubject(subjectId: string): Promise<boolean>;
    isSourceCurrent(source: PlaceGeometrySource): Promise<boolean>;
    findNearby: PlaceLookupPorts['findNearby'];
};
export type PlaceCandidateRef = {
    subjectId: string;
    candidateId: string;
};
export declare function createPlaceLookupPorts(pool: Pool, evidence: PlaceReadEvidence, deadline?: number): PlaceLookupPorts;
export declare function readPlaceCandidate(pool: Pool, input: PlaceCandidateRef, evidence: PlaceReadEvidence, deadline?: number): Promise<(PlaceCandidateRef & {
    snapshot: PlaceSnapshot;
    currentVersionId: string | null;
}) | null>;
export declare function readPlaceDetails(pool: Pool, { subjectId, versionId }: PlaceDetailsInput, evidence: Pick<PlaceReadEvidence, 'canReadSubject' | 'isSourceCurrent'>, deadline?: number): Promise<PlaceDetails | null>;
export declare function readPlaceBoundaryCandidate(pool: Pool, input: PlaceBoundaryCandidateRef, evidence: PlaceReadEvidence, deadline?: number): Promise<(PlaceBoundaryCandidateRef & {
    boundary: PlaceBoundary;
}) | null>;
/** Core discovery returns candidates. The active directory selection governs its disclosure. */
export declare function readPlaceGeometryPins(pool: Pool, exactVersions: readonly PlaceVersionRef[], evidence: Pick<PlaceReadEvidence, 'canReadSubject' | 'isSourceCurrent'>, deadline?: number, scope?: {
    administrativeArea?: string;
}): Promise<Set<string>>;
/** Internal immutable geometry evidence for the projection and subscription consumers. */
export declare function readAdoptedPlaceVersion(pool: Pool, { subjectId, versionId }: PlaceVersionRef, deadline?: number): Promise<{
    subjectId: string;
    versionId: string;
    source: {
        source: "mlit_n03";
        external_id: string;
        record_revision: string;
        digest: string;
        converter_revision: "mlit-n03@1";
        field_group: "facts";
    } | {
        source: "wikidata";
        external_id: string;
        record_revision: string;
        digest: string;
        converter_revision: "wikidata-place@1";
        field_group: "facts";
    };
    citation: string;
    location: {
        subjectId: string;
        versionId: string;
        space: 'earth';
        geometry: {
            type: "Polygon";
            coordinates: [number, number][][];
        } | {
            type: "MultiPolygon";
            coordinates: [number, number][][][];
        } | {
            type: 'Point';
            coordinates: [number, number];
        };
        accuracyMeters: number | null;
    } | null;
} | null>;
/** Returns an internal candidate cohort only after proving the bounded parent range is complete. */
export declare function readPlaceAdministrativeCandidates(pool: Pool, area: string, limit: number, deadline?: number): Promise<readonly string[] | undefined>;

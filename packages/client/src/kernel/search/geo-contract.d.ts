import type { GeoCluster, GeoLocation, GeoScopedClusterRequest, GeoSearchCriteria } from '@rezics/geo-contract';
import type { LeafOptions } from '../semantic/scope-leaf-evidence.ts';
export type SearchGeoCriteria = GeoSearchCriteria;
export type SearchGeoPin = Pick<GeoLocation, 'subjectId' | 'versionId'>;
export type SearchGeoMatch = Readonly<{
    versionId: string;
    distanceMeters?: number;
}>;
export type SearchGeoCandidate = Readonly<{
    subjectId: string;
    /** The native position immediately after this candidate. */
    after: string;
}>;
export type SearchGeoPrefix = Readonly<{
    candidates: readonly SearchGeoCandidate[];
    /** The owner proved the end of the correlated selection. */
    exhausted: boolean;
    /** An unpublished raw frontier when all examined positions failed current disclosure. */
    frontier?: string;
}>;
/** An opaque request observation. Its basis binds the selected geography and its disclosure cut. */
export interface SearchGeoObservation {
    readonly basis: string;
    /** A bounded native area can prove its complete geographic population. */
    cohort?(): Promise<readonly string[] | undefined>;
    /** The native Geo order, before applying the exact remaining Search criteria. */
    prefix?(after: string | null, limit: number): Promise<SearchGeoPrefix>;
    /** Call only with Subjects approved by the caller's native disclosure. */
    match(subjectIds: readonly string[]): Promise<ReadonlyMap<string, SearchGeoMatch>>;
    /** Read all cells of a render viewport over the caller-proved exact selected versions. */
    clusters?(request: Pick<GeoScopedClusterRequest, 'viewport' | 'zoom'>, pins: SearchGeoPin[]): Promise<GeoCluster[]>;
    /** Revalidates the native platform grant and answers whether the observation remains current. */
    current(): Promise<boolean>;
}
export interface SearchGeoSource {
    observe(criteria: SearchGeoCriteria, reader: LeafOptions): Promise<SearchGeoObservation>;
}

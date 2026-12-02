import { type GeoBatchPage, type GeoBatchQuery, type GeoFeature, type GeoLocation, type GeoQuery, type GeoQueryPage, type GeoSubjectDisplay, type GeoWindow } from '@rezics/geo-contract';
import type { Actor } from '../request/access.ts';
import type { KeyRing } from '../tokens/seal.ts';
export interface GeoReader {
    query(actor: Actor, input: GeoQuery, deadline: number): Promise<GeoQueryPage>;
    batchGet(actor: Actor, input: GeoBatchQuery, deadline: number): Promise<GeoBatchPage>;
}
type Marker = {
    generation: string;
    asOf: string;
};
type Candidate = GeoFeature & {
    cursor: string;
};
type CandidatePage = {
    items: Candidate[];
    next: string | null;
    marker: Marker;
};
export type SelectedLocation = Pick<GeoLocation, 'subjectId' | 'versionId'>;
/** Internal query service. Its output is never sent directly to an HTTP or composition caller. */
export interface GeoProjection {
    readMany(input: {
        subjectIds: string[];
    }, deadline: number): Promise<GeoBatchPage>;
    candidates(input: GeoQuery, marker: Marker | undefined, deadline: number): Promise<CandidatePage>;
    clusters(input: GeoQuery, versions: SelectedLocation[], marker: Marker, deadline: number): Promise<GeoQueryPage>;
    verify(marker: Marker, deadline: number): Promise<void>;
}
export type GeoSpatialProjection = GeoProjection & {
    observe(deadline: number): Promise<Marker & {
        validityBoundary: string | null;
    }>;
    query(input: GeoQuery, subjectIds: readonly string[], deadline: number): Promise<GeoQueryPage>;
    evaluate(input: {
        window: GeoWindow;
        location: Pick<GeoLocation, 'geometry'>;
    }, deadline: number): Promise<{
        matches: boolean;
    }>;
};
type CurrentDisclosure = {
    admitted: ReadonlyMap<string, GeoSubjectDisplay>;
    /** Fails unavailable if either an allowed or a denied decision changed while assembling the response. */
    verify(): Promise<void>;
};
export type GeoReaderDependencies = {
    projection: GeoProjection;
    cursorKeys: KeyRing;
    clock: () => Date;
    admit(actor: Actor, deadline: number): Promise<void>;
    disclose(actor: Actor, locations: readonly SelectedLocation[], deadline: number): Promise<CurrentDisclosure>;
};
/**
 * Select the next disclosed feature before issuing a continuation. A raw candidate position by itself
 * cannot prove that any further readable feature exists. Clusters need the complete verified cohort.
 */
export declare function createGeoReader(deps: GeoReaderDependencies): GeoReader;
export {};

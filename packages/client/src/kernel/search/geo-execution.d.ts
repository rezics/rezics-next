import { ProblemError } from '../http/problem-error.ts';
import type { SearchSortValue } from './cursor.ts';
import type { SearchGeoObservation } from './geo-contract.ts';
export declare const GEO_SEARCH_PREFIX_LIMIT = 100;
export declare const GEO_PREPARATION_CURSOR = "geo-preparation-v1";
export declare class GeoSearchPagePreparing extends ProblemError {
    readonly next: string;
    constructor(next: string);
}
export declare function geoSearchPreparationNext(error: unknown): string | undefined;
export declare function geoSearchAfter(observation: SearchGeoObservation, after: readonly SearchSortValue[]): SearchSortValue[];
export declare function readGeoSearchAfter(observation: SearchGeoObservation, after: readonly SearchSortValue[]): SearchSortValue[];
/** A small complete geographic population can be restricted before native ranking. */
export declare function searchGeoCohort(geo: SearchGeoObservation): Promise<readonly string[] | undefined>;
export declare function matchSearchGeo(geo: SearchGeoObservation, ids: readonly string[]): Promise<Map<string, Readonly<{
    versionId: string;
    distanceMeters?: number;
}>>>;
export type GeoPagePosition = string | readonly SearchSortValue[];
export type GeoPageProgress<Position extends GeoPagePosition> = Readonly<{
    frontier: Position;
    ids: readonly string[];
    lastAccepted: Position | null;
}>;
export type GeoDistanceProgress = GeoPageProgress<string>;
type GeoOrderedCandidate<Position, Value> = {
    subjectId: string;
    after: Position;
    value: Value | undefined;
};
type GeoOrderedPageInput<Position extends GeoPagePosition, Value> = {
    limit: number;
    progress?: GeoPageProgress<Position>;
    saveProgress?(progress: GeoPageProgress<Position>): Promise<void>;
    readCandidates(ids: readonly string[]): Promise<ReadonlyMap<string, Value>>;
};
/** Apply current Search predicates within each bounded native Geo prefix before settling the page. */
export declare function readGeoDistancePage<Value>(input: GeoOrderedPageInput<string, Value> & {
    geo: SearchGeoObservation;
    after?: readonly SearchSortValue[];
}): Promise<{
    values: Value[];
    exhausted: false;
    after: string[] | undefined;
} | {
    values: Value[];
    exhausted: true;
    after: string[] | undefined;
}>;
/** Preserve the native Search tuple when Geo is a condition and another sort owns the order. */
export declare function readGeoRankPage<Value>(input: GeoOrderedPageInput<readonly SearchSortValue[], Value> & {
    after?: readonly SearchSortValue[];
    read(after: readonly SearchSortValue[] | undefined, size: number): Promise<readonly GeoOrderedCandidate<readonly SearchSortValue[], Value>[]>;
}): Promise<{
    values: Value[];
    exhausted: false;
    after: readonly SearchSortValue[];
} | {
    values: Value[];
    exhausted: true;
    after: undefined;
}>;
export {};

import { normalizePlaceKey, type PlaceAddress, type PlaceKind, type PlaceVersion } from './contract.ts';
export { normalizePlaceKey as normalizePlaceLookupKey };
export declare const PLACE_LOOKUP_MAX_LIMIT = 100;
export declare const PLACE_LOOKUP_MAX_RADIUS_METERS = 100000;
export type PlaceCoordinate = readonly [longitude: number, latitude: number];
export type PlaceSearchInput = {
    query: string;
    postalCode?: string;
    parentSubjectId?: string;
    limit?: number;
    language?: string;
};
export type ReversePlaceInput = {
    coordinate: PlaceCoordinate;
    radiusMeters: number;
    limit?: number;
    language?: string;
};
export type LookupWindow<T> = {
    items: readonly T[];
    partial: boolean;
};
export type TextPlaceMatch = {
    subjectId: string;
    versionId: string;
    match: 'name' | 'alias' | 'address' | 'postalCode';
    exact: boolean;
};
export type NearbyPlaceMatch = {
    subjectId: string;
    geometryVersionId: string;
    distanceMeters: number;
};
export type PlaceLookupPorts = {
    /** Seek adopted directory keys in exactness, match and Subject order. */
    findText(input: {
        key: string;
        postalCode?: string;
        parentSubjectId?: string;
        limit: number;
    }): Promise<LookupWindow<TextPlaceMatch>>;
    /** Seek currently selected geometry in distance and Subject order. */
    findNearby(input: {
        coordinate: PlaceCoordinate;
        radiusMeters: number;
        limit: number;
    }): Promise<LookupWindow<NearbyPlaceMatch>>;
    /** Read an adopted version only for a current, authorized Semantic identity. */
    readCurrent(subjectId: string): Promise<PlaceVersion | null>;
    /** Check the parent's current Semantic identity without needing an adopted place version. */
    canReadSubject(subjectId: string): Promise<boolean>;
};
export type PlaceLookupItem = {
    subjectId: string;
    versionId: string;
    kind: PlaceKind;
    name: string;
    parents: string[];
    address?: PlaceAddress;
    distanceMeters?: number;
};
export type PlaceLookupResult = {
    status: 'none' | 'matches' | 'ambiguous';
    items: PlaceLookupItem[];
    partial: boolean;
};
export declare function searchPlaces(ports: PlaceLookupPorts, input: PlaceSearchInput): Promise<PlaceLookupResult>;
export declare function reversePlaces(ports: PlaceLookupPorts, input: ReversePlaceInput): Promise<PlaceLookupResult>;

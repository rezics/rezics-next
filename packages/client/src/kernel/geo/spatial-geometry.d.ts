export declare const SPATIAL_POSITION_LIMIT = 512;
export type SpatialFrameDefinition = Readonly<{
    kind: 'earth';
    label: string;
    crs: 'OGC:CRS84';
    dimensions: 2;
    unit: 'degree';
}> | Readonly<{
    kind: 'cartesian';
    label: string;
    spaceId: string;
    epochId: string;
    dimensions: 2 | 3;
    unit: string;
}>;
type Position = [number, number] | [number, number, number];
type PositionList = Position[];
type PolygonRings = PositionList[];
export type SpatialGeometry = Readonly<{
    type: 'Point';
    coordinates: Position;
}> | Readonly<{
    type: 'MultiPoint';
    coordinates: PositionList;
}> | Readonly<{
    type: 'LineString';
    coordinates: PositionList;
}> | Readonly<{
    type: 'MultiLineString';
    coordinates: PositionList[];
}> | Readonly<{
    type: 'Polygon';
    coordinates: PolygonRings;
}> | Readonly<{
    type: 'MultiPolygon';
    coordinates: PolygonRings[];
}>;
export type SpatialValidity = Readonly<{
    from?: string;
    until?: string;
}>;
export type SpatialSelector = Readonly<{
    geometry: SpatialGeometry;
    /** Earth distance in metres or Cartesian distance in the frame unit. Null records unknown uncertainty. */
    uncertainty: number | null;
    /** Inclusive lower bound and exclusive upper bound, where present. */
    validity?: SpatialValidity;
}>;
export declare class SpatialGeometryError extends Error {
}
export declare function validateSpatialFrameDefinition(value: unknown): SpatialFrameDefinition;
export declare function validateSpatialSelector(frame: SpatialFrameDefinition, value: unknown): SpatialSelector;
export declare function describeSpatialSelector(frame: SpatialFrameDefinition, selector: SpatialSelector): string;
export declare function spatialFrameDefinitionSchema(): import("typebox").TUnion<[import("typebox").TObject<{
    kind: import("typebox").TLiteral<"earth">;
    label: import("typebox").TString;
    crs: import("typebox").TLiteral<"OGC:CRS84">;
    dimensions: import("typebox").TLiteral<2>;
    unit: import("typebox").TLiteral<"degree">;
}>, import("typebox").TObject<{
    kind: import("typebox").TLiteral<"cartesian">;
    label: import("typebox").TString;
    spaceId: import("typebox").TString;
    epochId: import("typebox").TString;
    dimensions: import("typebox").TUnion<[import("typebox").TLiteral<2>, import("typebox").TLiteral<3>]>;
    unit: import("typebox").TString;
}>]>;
export declare function spatialSelectorSchema(): import("typebox").TObject<{
    geometry: import("typebox").TUnion<[import("typebox").TObject<{
        type: import("typebox").TLiteral<"Point">;
        coordinates: import("typebox").TUnion<[import("typebox").TTuple<[import("typebox").TNumber, import("typebox").TNumber]>, import("typebox").TTuple<[import("typebox").TNumber, import("typebox").TNumber, import("typebox").TNumber]>]>;
    }>, import("typebox").TObject<{
        type: import("typebox").TLiteral<"MultiPoint">;
        coordinates: import("typebox").TArray<import("typebox").TUnion<[import("typebox").TTuple<[import("typebox").TNumber, import("typebox").TNumber]>, import("typebox").TTuple<[import("typebox").TNumber, import("typebox").TNumber, import("typebox").TNumber]>]>>;
    }>, import("typebox").TObject<{
        type: import("typebox").TLiteral<"LineString">;
        coordinates: import("typebox").TArray<import("typebox").TUnion<[import("typebox").TTuple<[import("typebox").TNumber, import("typebox").TNumber]>, import("typebox").TTuple<[import("typebox").TNumber, import("typebox").TNumber, import("typebox").TNumber]>]>>;
    }>, import("typebox").TObject<{
        type: import("typebox").TLiteral<"MultiLineString">;
        coordinates: import("typebox").TArray<import("typebox").TArray<import("typebox").TUnion<[import("typebox").TTuple<[import("typebox").TNumber, import("typebox").TNumber]>, import("typebox").TTuple<[import("typebox").TNumber, import("typebox").TNumber, import("typebox").TNumber]>]>>>;
    }>, import("typebox").TObject<{
        type: import("typebox").TLiteral<"Polygon">;
        coordinates: import("typebox").TArray<import("typebox").TArray<import("typebox").TUnion<[import("typebox").TTuple<[import("typebox").TNumber, import("typebox").TNumber]>, import("typebox").TTuple<[import("typebox").TNumber, import("typebox").TNumber, import("typebox").TNumber]>]>>>;
    }>, import("typebox").TObject<{
        type: import("typebox").TLiteral<"MultiPolygon">;
        coordinates: import("typebox").TArray<import("typebox").TArray<import("typebox").TArray<import("typebox").TUnion<[import("typebox").TTuple<[import("typebox").TNumber, import("typebox").TNumber]>, import("typebox").TTuple<[import("typebox").TNumber, import("typebox").TNumber, import("typebox").TNumber]>]>>>>;
    }>]>;
    uncertainty: import("typebox").TUnion<[import("typebox").TNumber, import("typebox").TNull]>;
    validity: import("typebox").TOptional<import("typebox").TObject<{
        from: import("typebox").TOptional<import("typebox").TString>;
        until: import("typebox").TOptional<import("typebox").TString>;
    }>>;
}>;
export {};

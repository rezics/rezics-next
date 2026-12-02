import { Type, type Static } from 'typebox';
export declare const PlaceBoundaryGeometrySchema: Type.TUnion<[Type.TObject<{
    type: Type.TLiteral<"Polygon">;
    coordinates: Type.TArray<Type.TArray<Type.TTuple<[Type.TNumber, Type.TNumber]>>>;
}>, Type.TObject<{
    type: Type.TLiteral<"MultiPolygon">;
    coordinates: Type.TArray<Type.TArray<Type.TArray<Type.TTuple<[Type.TNumber, Type.TNumber]>>>>;
}>]>;
export declare const PlaceBoundarySourceSchema: Type.TObject<{
    source: Type.TLiteral<"mlit_n03">;
    external_id: Type.TString;
    record_revision: Type.TString;
    digest: Type.TString;
    converter_revision: Type.TLiteral<"mlit-n03@1">;
    field_group: Type.TLiteral<"facts">;
}>;
export declare const PlaceBoundarySnapshotSchema: Type.TObject<{
    source: Type.TObject<{
        source: Type.TLiteral<"mlit_n03">;
        external_id: Type.TString;
        record_revision: Type.TString;
        digest: Type.TString;
        converter_revision: Type.TLiteral<"mlit-n03@1">;
        field_group: Type.TLiteral<"facts">;
    }>;
    citation: Type.TString;
    wikidataId: Type.TString;
    geometry: Type.TUnion<[Type.TObject<{
        type: Type.TLiteral<"Polygon">;
        coordinates: Type.TArray<Type.TArray<Type.TTuple<[Type.TNumber, Type.TNumber]>>>;
    }>, Type.TObject<{
        type: Type.TLiteral<"MultiPolygon">;
        coordinates: Type.TArray<Type.TArray<Type.TArray<Type.TTuple<[Type.TNumber, Type.TNumber]>>>>;
    }>]>;
    accuracyMeters: Type.TNull;
}>;
export declare const PlaceBoundaryProposalSchema: Type.TObject<{
    subjectId: Type.TString;
    boundary: Type.TObject<{
        source: Type.TObject<{
            source: Type.TLiteral<"mlit_n03">;
            external_id: Type.TString;
            record_revision: Type.TString;
            digest: Type.TString;
            converter_revision: Type.TLiteral<"mlit-n03@1">;
            field_group: Type.TLiteral<"facts">;
        }>;
        citation: Type.TString;
        wikidataId: Type.TString;
        geometry: Type.TUnion<[Type.TObject<{
            type: Type.TLiteral<"Polygon">;
            coordinates: Type.TArray<Type.TArray<Type.TTuple<[Type.TNumber, Type.TNumber]>>>;
        }>, Type.TObject<{
            type: Type.TLiteral<"MultiPolygon">;
            coordinates: Type.TArray<Type.TArray<Type.TArray<Type.TTuple<[Type.TNumber, Type.TNumber]>>>>;
        }>]>;
        accuracyMeters: Type.TNull;
    }>;
}>;
export declare const PlaceBoundaryCandidateSchema: Type.TObject<{
    subjectId: Type.TString;
    boundaryCandidateId: Type.TString;
}>;
export declare const PlaceBoundaryReviewSchema: Type.TObject<{
    subjectId: Type.TString;
    boundaryCandidateId: Type.TString;
    boundary: Type.TObject<{
        source: Type.TObject<{
            source: Type.TLiteral<"mlit_n03">;
            external_id: Type.TString;
            record_revision: Type.TString;
            digest: Type.TString;
            converter_revision: Type.TLiteral<"mlit-n03@1">;
            field_group: Type.TLiteral<"facts">;
        }>;
        citation: Type.TString;
        wikidataId: Type.TString;
        geometry: Type.TUnion<[Type.TObject<{
            type: Type.TLiteral<"Polygon">;
            coordinates: Type.TArray<Type.TArray<Type.TTuple<[Type.TNumber, Type.TNumber]>>>;
        }>, Type.TObject<{
            type: Type.TLiteral<"MultiPolygon">;
            coordinates: Type.TArray<Type.TArray<Type.TArray<Type.TTuple<[Type.TNumber, Type.TNumber]>>>>;
        }>]>;
        accuracyMeters: Type.TNull;
    }>;
}>;
export type PlaceBoundary = Static<typeof PlaceBoundarySnapshotSchema>;
export type PlaceBoundaryGeometry = Static<typeof PlaceBoundaryGeometrySchema>;
export type PlaceBoundaryProposal = Static<typeof PlaceBoundaryProposalSchema>;
export type PlaceBoundaryCandidateRef = Static<typeof PlaceBoundaryCandidateSchema>;
export type PlaceGeometryValidator = (geometry: PlaceBoundaryGeometry) => Promise<void>;
export declare function validPlaceBoundary(input: unknown): input is PlaceBoundaryProposal;
/** Core evaluates the exact submitted shape with PostGIS topology checks and no projection mutation. */
export declare function validateBoundaryWithGeoCore(core: {
    evaluate(input: {
        window: {
            kind: 'contains';
            point: [number, number];
        };
        location: {
            geometry: PlaceBoundaryGeometry;
        };
    }): Promise<{
        matches: boolean;
    }>;
}, geometry: PlaceBoundaryGeometry): Promise<void>;

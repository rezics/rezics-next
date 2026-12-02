import type { Source } from '@rezics/definitions/bulk';
import { Type, type Static } from 'typebox';
import { type PlaceBoundary } from './boundary-contract.ts';
export declare const PlaceKindSchema: Type.TUnion<[Type.TLiteral<"country">, Type.TLiteral<"administrativeArea">, Type.TLiteral<"city">, Type.TLiteral<"venue">, Type.TLiteral<"place">, Type.TLiteral<"address">]>;
export declare const PlaceAddressSchema: Type.TObject<{
    lines: Type.TArray<Type.TObject<{
        language: Type.TString;
        value: Type.TString;
    }>>;
    postalCode: Type.TOptional<Type.TString>;
}>;
export declare const PlaceSourceSchema: Type.TObject<{
    source: Type.TLiteral<"wikidata">;
    external_id: Type.TString;
    record_revision: Type.TString;
    digest: Type.TString;
    converter_revision: Type.TLiteral<"wikidata-place@1">;
    field_group: Type.TLiteral<"facts">;
}>;
export declare const PlaceSnapshotSchema: Type.TObject<{
    source: Type.TObject<{
        source: Type.TLiteral<"wikidata">;
        external_id: Type.TString;
        record_revision: Type.TString;
        digest: Type.TString;
        converter_revision: Type.TLiteral<"wikidata-place@1">;
        field_group: Type.TLiteral<"facts">;
    }>;
    citation: Type.TString;
    kind: Type.TUnion<[Type.TLiteral<"country">, Type.TLiteral<"administrativeArea">, Type.TLiteral<"city">, Type.TLiteral<"venue">, Type.TLiteral<"place">, Type.TLiteral<"address">]>;
    names: Type.TArray<Type.TObject<{
        language: Type.TString;
        value: Type.TString;
        kind: Type.TUnion<[Type.TLiteral<"primary">, Type.TLiteral<"alias">]>;
    }>>;
    parents: Type.TArray<Type.TObject<{
        externalId: Type.TString;
        claimId: Type.TString;
    }>>;
    countries: Type.TOptional<Type.TArray<Type.TObject<{
        externalId: Type.TString;
        claimId: Type.TString;
    }>>>;
    japanMunicipalityCodes: Type.TOptional<Type.TArray<Type.TObject<{
        code: Type.TString;
        claimId: Type.TString;
    }>>>;
    address: Type.TOptional<Type.TObject<{
        lines: Type.TArray<Type.TObject<{
            language: Type.TString;
            value: Type.TString;
        }>>;
        postalCode: Type.TOptional<Type.TString>;
    }>>;
    points: Type.TArray<Type.TObject<{
        coordinates: Type.TTuple<[Type.TNumber, Type.TNumber]>;
        accuracyMeters: Type.TUnion<[Type.TNumber, Type.TNull]>;
        claimId: Type.TString;
    }>>;
    gaps: Type.TOptional<Type.TArray<Type.TObject<{
        property: Type.TString;
        reason: Type.TString;
        claimId: Type.TOptional<Type.TString>;
    }>>>;
}>;
export declare const PlaceDetailsInputSchema: Type.TObject<{
    subjectId: Type.TString;
    versionId: Type.TOptional<Type.TString>;
}>;
export declare const PlaceDetailsSchema: Type.TObject<{
    subjectId: Type.TString;
    versionId: Type.TString;
    kind: Type.TUnion<[Type.TLiteral<"country">, Type.TLiteral<"administrativeArea">, Type.TLiteral<"city">, Type.TLiteral<"venue">, Type.TLiteral<"place">, Type.TLiteral<"address">]>;
    names: Type.TArray<Type.TObject<{
        language: Type.TString;
        value: Type.TString;
        kind: Type.TUnion<[Type.TLiteral<"primary">, Type.TLiteral<"alias">]>;
    }>>;
    parents: Type.TArray<Type.TString>;
    address: Type.TOptional<Type.TObject<{
        lines: Type.TArray<Type.TObject<{
            language: Type.TString;
            value: Type.TString;
        }>>;
        postalCode: Type.TOptional<Type.TString>;
    }>>;
    geometryVersionId: Type.TUnion<[Type.TString, Type.TNull]>;
    geometrySource: Type.TOptional<Type.TObject<{
        source: Type.TLiteral<"mlit_n03">;
        external_id: Type.TString;
        record_revision: Type.TString;
        digest: Type.TString;
        converter_revision: Type.TLiteral<"mlit-n03@1">;
        field_group: Type.TLiteral<"facts">;
    }>>;
    geometryCitation: Type.TOptional<Type.TString>;
    source: Type.TObject<{
        source: Type.TLiteral<"wikidata">;
        external_id: Type.TString;
        record_revision: Type.TString;
        digest: Type.TString;
        converter_revision: Type.TLiteral<"wikidata-place@1">;
        field_group: Type.TLiteral<"facts">;
    }>;
    citation: Type.TString;
}>;
export declare const PlaceProposalSchema: Type.TObject<{
    subjectId: Type.TString;
    snapshot: Type.TObject<{
        source: Type.TObject<{
            source: Type.TLiteral<"wikidata">;
            external_id: Type.TString;
            record_revision: Type.TString;
            digest: Type.TString;
            converter_revision: Type.TLiteral<"wikidata-place@1">;
            field_group: Type.TLiteral<"facts">;
        }>;
        citation: Type.TString;
        kind: Type.TUnion<[Type.TLiteral<"country">, Type.TLiteral<"administrativeArea">, Type.TLiteral<"city">, Type.TLiteral<"venue">, Type.TLiteral<"place">, Type.TLiteral<"address">]>;
        names: Type.TArray<Type.TObject<{
            language: Type.TString;
            value: Type.TString;
            kind: Type.TUnion<[Type.TLiteral<"primary">, Type.TLiteral<"alias">]>;
        }>>;
        parents: Type.TArray<Type.TObject<{
            externalId: Type.TString;
            claimId: Type.TString;
        }>>;
        countries: Type.TOptional<Type.TArray<Type.TObject<{
            externalId: Type.TString;
            claimId: Type.TString;
        }>>>;
        japanMunicipalityCodes: Type.TOptional<Type.TArray<Type.TObject<{
            code: Type.TString;
            claimId: Type.TString;
        }>>>;
        address: Type.TOptional<Type.TObject<{
            lines: Type.TArray<Type.TObject<{
                language: Type.TString;
                value: Type.TString;
            }>>;
            postalCode: Type.TOptional<Type.TString>;
        }>>;
        points: Type.TArray<Type.TObject<{
            coordinates: Type.TTuple<[Type.TNumber, Type.TNumber]>;
            accuracyMeters: Type.TUnion<[Type.TNumber, Type.TNull]>;
            claimId: Type.TString;
        }>>;
        gaps: Type.TOptional<Type.TArray<Type.TObject<{
            property: Type.TString;
            reason: Type.TString;
            claimId: Type.TOptional<Type.TString>;
        }>>>;
    }>;
}>;
export declare const PlaceAdoptionSchema: Type.TObject<{
    subjectId: Type.TString;
    candidateId: Type.TString;
    expectedVersionId: Type.TUnion<[Type.TString, Type.TNull]>;
    previousSourceSubjectId: Type.TOptional<Type.TString>;
    parents: Type.TArray<Type.TObject<{
        subjectId: Type.TString;
        claimId: Type.TString;
    }>>;
    geometry: Type.TUnion<[Type.TObject<{
        claimId: Type.TString;
    }>, Type.TObject<{
        boundaryCandidateId: Type.TString;
    }>, Type.TNull]>;
}>;
export declare const PlaceRetirementSchema: Type.TObject<{
    subjectId: Type.TString;
    expectedVersionId: Type.TString;
    transition: Type.TUnion<[Type.TObject<{
        kind: Type.TLiteral<"correction">;
    }>, Type.TObject<{
        kind: Type.TLiteral<"withdrawal">;
    }>, Type.TObject<{
        kind: Type.TLiteral<"merge">;
        successorId: Type.TString;
    }>, Type.TObject<{
        kind: Type.TLiteral<"split">;
        successorIds: Type.TArray<Type.TString>;
    }>]>;
}>;
export type PlaceKind = Static<typeof PlaceKindSchema>;
export type PlaceAddress = Static<typeof PlaceAddressSchema>;
export type PlaceSource = Source & Static<typeof PlaceSourceSchema>;
export type PlaceGeometrySource = PlaceSource | PlaceBoundary['source'];
export type PlaceSnapshot = Static<typeof PlaceSnapshotSchema>;
export type PlaceDetailsInput = Static<typeof PlaceDetailsInputSchema>;
export type PlaceDetails = Static<typeof PlaceDetailsSchema>;
export type PlaceProposal = Static<typeof PlaceProposalSchema>;
export type PlaceAdoption = Static<typeof PlaceAdoptionSchema>;
export type PlaceRetirement = Static<typeof PlaceRetirementSchema>;
export type PlaceVersionRef = {
    subjectId: string;
    versionId: string;
};
export type PlaceVersion = PlaceVersionRef & {
    kind: PlaceKind;
    names: PlaceSnapshot['names'];
    parents: string[];
    address?: PlaceAddress;
    geometryVersionId: string | null;
};
export declare class PlaceInputError extends Error {
}
export declare class PlaceConflictError extends Error {
}
export declare class PlaceNotFoundError extends Error {
}
export declare const normalizePlaceKey: (value: string) => string;
export declare function validatePlaceProposal(input: unknown): asserts input is PlaceProposal;
export declare function validatePlaceAdoption(input: unknown): asserts input is PlaceAdoption;
export declare function validatePlaceRetirement(input: unknown): asserts input is PlaceRetirement;

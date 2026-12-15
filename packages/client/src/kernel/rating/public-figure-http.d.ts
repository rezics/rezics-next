import type { Pool } from 'pg';
import type { Static } from 'typebox';
import { type Queryable } from './public-figure.ts';
/** Shared subject-page and search-hit transport; units metadata belongs to the question. */
export declare const PublicFigureSchema: import("typebox").TObject<{
    questionId: import("typebox").TString;
    populationId: import("typebox").TString;
    scale: import("typebox").TObject<{
        min: import("typebox").TInteger;
        max: import("typebox").TInteger;
        displayStep: import("typebox").TInteger;
    }>;
    count: import("typebox").TInteger;
    state: import("typebox").TUnion<[import("typebox").TLiteral<"ready">, import("typebox").TLiteral<"insufficient_data">, import("typebox").TLiteral<"updating">]>;
    mean: import("typebox").TUnion<[import("typebox").TNumber, import("typebox").TNull]>;
    score: import("typebox").TUnion<[import("typebox").TNumber, import("typebox").TNull]>;
}>;
export type PublicFigureView = Static<typeof PublicFigureSchema>;
type PublicFigureViews = ReadonlyMap<string, Readonly<{
    figure: PublicFigureView;
    revision: string;
}>>;
/** Keep every input to a published figure, including pending and missing states,
 * in a caller's bounded observation. The question and population are fixed here. */
export declare function publicFigureObservation(subjectIds: readonly string[]): {
    text: string;
    values: readonly import("reylo").StandardQueryV1.RawValue<"postgres">[];
};
/** Read the standard scale and Global figures in the caller's snapshot. */
export declare function readPublicFigureViews(client: Queryable, subjectIds: readonly string[]): Promise<PublicFigureViews | null>;
/** Read one independent figure observation. The single native statement owns its snapshot. */
export declare function observePublicFigureViews(pool: Pool, subjectIds: readonly string[], deadline: number): Promise<PublicFigureViews | null>;
/** Only published Global data and its pending mark enter the consumer snapshot. */
export declare function readSubjectPublicFigure(pool: Pool, subjectId: string, deadline: number): Promise<Readonly<{
    figure: PublicFigureView;
    revision: string;
}> | null>;
export {};

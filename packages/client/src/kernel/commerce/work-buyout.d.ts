export type WorkBuyoutScope = Readonly<{
    workId: string;
    programmeId: string;
}>;
export type WorkBuyoutTerms = Readonly<{
    kind: 'work-buyout-v1';
    workId: string;
    programmeId: string;
    phase: 'complete' | 'early-access';
    delivery: 'current-and-future-eligible-releases';
}>;
/** Exact evidence operands, not an authorization capability. Content still owns the protected read. */
export type WorkReleaseBinding = Readonly<{
    workId: string;
    programmeId: string;
    catalogueId: string;
    publicationRevisionId: string;
    occurrenceId: string;
    targetPostId: string;
    targetRevisionId: string;
    targetSha256: string;
}>;
/** Captures terms for explicit checkout consent. A catalogue link or locale never selects a sale programme. */
export declare function decodeWorkBuyoutTerms(value: unknown): WorkBuyoutTerms;
/** Early access graduates to completion without creating a second opportunity to charge the same buyer. */
export declare function workBuyoutAcquisitionKey(scope: WorkBuyoutScope): string;
export declare function sameWorkBuyoutTerms(left: WorkBuyoutTerms, right: WorkBuyoutTerms): boolean;
/** Bind native membership evidence to the exact chosen chapter body, never a historical catalogue association.
 * Callers still must check live entitlement, programme membership, native release eligibility and final disclosure.
 */
export declare function sameWorkBuyoutRelease(scope: WorkBuyoutScope, expected: WorkReleaseBinding, observed: WorkReleaseBinding): boolean;

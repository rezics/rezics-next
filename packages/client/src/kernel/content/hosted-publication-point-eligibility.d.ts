import type { ReadContext } from './model.ts';
import type { AccessClient } from '../request/access.ts';
import type { HostedChapterTarget, HostedDependencies } from './hosted-chapters-model.ts';
export type HostedPublicationAuthorityObservation = Readonly<{
    authorId: string;
    licence: string;
    homes: readonly number[];
}>;
export type HostedPointPublicEligibility = Readonly<{
    /** Recheck the original native observations. A false result is a private refusal. */
    final(): Promise<boolean>;
}>;
export type HostedPointDisclosureEligibility = Readonly<{
    /** Recheck public sources and exact private-source consent in the Book transaction. */
    final(client: AccessClient): Promise<boolean>;
}>;
/** Locate the exact opening in the Book snapshot. This is only a locator.
 * Eligibility always requires the native anonymous observation below. */
export declare function hostedPublicationOpeningTarget(client: AccessClient, catalogueId: string, threadId: string | null): Promise<HostedChapterTarget | null>;
/**
 * Prepare public eligibility independently of the private command admission.
 * The caller supplies only newly selected chapter targets; unchanged public
 * targets are intentionally outside this bounded proof. Metadata reads load no
 * revision bodies and retain the native anonymous Post, ancestry and Access
 * checks for a later recheck.
 */
export declare function prepareHostedPointPublicEligibility(deps: HostedDependencies, catalogueOpening: HostedChapterTarget, newlySelectedTargets: readonly HostedChapterTarget[], context: ReadContext): Promise<HostedPointPublicEligibility | null>;
/**
 * Observe one exact target through current native publication eligibility.
 * Only included Posts can use exact Book-scoped consent. Retain the source
 * and account homes, plus publication policy and Realm dependencies on the Post path.
 * The caller must have captured its fixed home vector before calling this.
 */
export declare function observeHostedPublicationActivationTarget(deps: HostedDependencies, input: Readonly<{
    catalogueId: string;
    activationRevisionId: string;
    target: HostedChapterTarget;
    occurrenceId: string;
    additionalAuthorityIds?: readonly string[];
    expectedAuthorId?: string;
    expectedLicence?: string;
    catalogueOpening?: boolean;
}>, context: ReadContext): Promise<HostedPublicationAuthorityObservation | null>;
/**
 * Prepare the public catalogue opening and each changed exact target. Public
 * targets retain their anonymous Access observation; a private opening can use
 * only existing exact catalogue-scoped consent. Commit rechecks both the
 * source incarnation and issued consent row through Content's native exports.
 */
export declare function prepareHostedPointDisclosureEligibility(deps: HostedDependencies, catalogueOpening: HostedChapterTarget, catalogueId: string, newlySelectedTargets: readonly HostedChapterTarget[], context: ReadContext): Promise<HostedPointDisclosureEligibility | null>;

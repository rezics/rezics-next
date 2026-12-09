import readSubjectIdentity from './read-subject-identity.sql.d.ts';
import { type ResourceEligibility } from '../access/eligibility.ts';
import type { ResourceEligibilityVerifyContext } from '../access/public-eligibility.ts';
import type { Pool, PoolClient } from 'pg';
import { type Access, type AccessCheck, type AccessContext, type Actor, type ReadDecisionEligibility, type Resource } from '../request/access.ts';
import { type SubjectDetailPermissionClock } from '../access/subject-detail-permission-clock.ts';
export declare function prepareSubjectReadDecisions(deps: {
    access: Access;
    actor: Actor;
    pool: Pool;
    deadline: number;
}): Promise<Readonly<{
    prepareAccountAuthority?(ids: readonly string[]): Promise<import("../request/access.ts").AccountAuthority>;
    decide(client: import("../request/access.ts").AccessClient, input: import("../request/access.ts").ReadDecisionInput, time?: import("../command/command.ts").AuthoritativeTime): Promise<Readonly<Record<string, import("../request/access.ts").AccessDecision>>>;
}>>;
type Identity = {
    route: number;
    id: string;
};
export declare function subjectDetailEligibilityClockSql(): string;
export type GlobalReadAction = 'subject:read' | 'definitions:read' | 'presentation:read';
export declare function globalReadEligibility(action: GlobalReadAction): ResourceEligibility;
/** Observe the native opening inputs once for the anonymous requests already waiting. */
export declare function observeAnonymousBookSearchOpening(context: AccessContext, groups: readonly ['search', 'search_advanced'], at: Date): Promise<(actor: Actor, request: AccessContext) => ResourceEligibility>;
/** Related-read floor for a bounded summary page: visibility alone, one exact subject point each. */
export declare function relatedReadVisibility(client: ResourceEligibilityVerifyContext<unknown>['client'], ids: readonly string[]): Promise<Readonly<Record<string, boolean>>>;
/** One ReadDecisions eligibility handle: the same points as related-read verify, declared once for the page. */
export declare function relatedReadDecisionEligibility(): ReadDecisionEligibility;
/** Related eligibility needs visibility alone; it never hydrates labels/history. */
export declare function relatedReadEligibility(resource: {
    route: number;
    id: string;
}, ids: readonly string[]): ResourceEligibility;
export type SubjectDetailIdentity = NonNullable<Awaited<ReturnType<typeof readSubjectIdentity.run>>>;
export declare function authorizeObservedSubjectIdentity(pool: Pool, client: PoolClient, subject: string, identity: SubjectDetailIdentity, authorize: (client: PoolClient) => Promise<boolean>): Promise<boolean>;
/** The detail reader owns this repeatable-read snapshot. Its identity row supplies the
 * same visibility and security revision as the public-floor point on this client. */
export declare function readAuthorizedSubjectIdentity(pool: Pool, client: PoolClient, route: number, subject: string, authorize: (client: PoolClient) => Promise<boolean>, linkConsumer?: string, observeGlobalHeads?: boolean): Promise<{
    visibility: "visible" | "hidden" | "taken_down";
    securityRevision: string;
    redirect: string | null;
    partitionNo: number;
    epoch: number;
    position: string;
    revision: number | null;
    globalReleaseDigest: string | null;
    globalReleaseHead: number | null;
    globalExtensionDigest: string | null;
    globalExtensionHead: number | null;
    anchorLinksCovered: boolean;
} | null>;
export type SubjectDetailCheck = AccessCheck & {
    readonly termCandidate?: boolean;
};
/** Planning a signed Global detail can share its visibility preparation with the statement-presence probe.
 * The resource snapshot checks the hint before any statement audience is used. */
export declare function prepareSubjectDetailCheck(resource: Identity, planTerms: boolean, prepare: (resource: Resource) => Promise<AccessCheck>, clock?: SubjectDetailPermissionClock): Promise<SubjectDetailCheck>;
/** Public eligibility requires the same visible security revision on both observations. */
export declare function subjectRevisionEligibility(prepared: ReadonlyMap<string, string>, current: ReadonlyMap<string, string>): ReadDecisionEligibility;
export declare function subjectReadEligibility(resource: {
    route: number;
    id: string;
}, action?: string, observeTermCandidate?: (candidate: boolean) => void, clock?: SubjectDetailPermissionClock): ResourceEligibility;
export {};

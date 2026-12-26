import readSubjectIdentity from './read-subject-identity.sql.d.ts';
import { type ResourceEligibility } from '../access/eligibility.ts';
import type { ResourceEligibilityVerifyContext } from '../access/public-eligibility.ts';
import type { Pool, PoolClient } from 'pg';
import { type Access, type AccessCheck, type AccessClient, type AccessContext, type Actor, type ReadDecisionEligibility, type Resource } from '../request/access.ts';
import { type SubjectDetailPermissionClock } from '../access/subject-detail-permission-clock.ts';
export declare function prepareSubjectReadDecisions(deps: {
    access: Access;
    actor: Actor;
    pool: Pool;
    deadline: number;
}): Promise<Readonly<{
    prepareAccountAuthority?(ids: readonly string[]): Promise<import("../request/access.ts").AccountAuthority>;
    decide(client: AccessClient, input: import("../request/access.ts").ReadDecisionInput, time?: import("../command/command.ts").AuthoritativeTime): Promise<Readonly<Record<string, import("../request/access.ts").AccessDecision>>>;
}>>;
type Identity = {
    route: number;
    id: string;
};
export declare function subjectDetailEligibilityClockSql(): string;
export declare const subjectDetailEligibilityBatchSql = "WITH observed AS MATERIALIZED (\n  SELECT key.ordinal,s.subject_id::text AS id,s.visibility,s.security_revision::text AS security_revision,\n         s.type='schema:Book' AS book\n  FROM jsonb_to_recordset($1::jsonb) key(ordinal integer, route integer, subject_id uuid)\n  CROSS JOIN LATERAL (\n    SELECT subject_id,visibility,security_revision,type FROM semantic.subject\n    WHERE route=key.route AND subject_id BETWEEN key.subject_id AND key.subject_id\n    ORDER BY subject_id LIMIT 1\n  ) s\n) SELECT observed.*,clock_timestamp()::text AS \"databaseAt\" FROM observed";
export type GlobalReadAction = 'subject:read' | 'definitions:read' | 'presentation:read';
export declare function globalReadEligibility(action: GlobalReadAction): ResourceEligibility;
/** The Global reader owns its query, parameters and verdict. A public
 * projection may append its own static SELECT on the same closing cut.
 * No decision returned by that projection can supply an Access fact. */
type PublicBookStatement = {
    text: string;
    values: readonly unknown[];
    name?: string;
};
export type BookGlobalCompanion = (client: AccessClient, dispatch: <Row extends Record<string, unknown>>(statement: PublicBookStatement) => Promise<Row>) => Promise<void>;
/** Observe the native opening inputs once for the anonymous requests already waiting. */
export declare function observeAnonymousBookSearchOpening(context: AccessContext, groups: readonly ['search', 'search_advanced'], at: Date, companion?: BookGlobalCompanion, disclosureClock?: () => Date, peers?: boolean): Promise<(actor: Actor, request: AccessContext) => ResourceEligibility>;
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
    partitionNo: number & {
        readonly "~reylo:id"?: "core.partition.partition_no";
    };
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

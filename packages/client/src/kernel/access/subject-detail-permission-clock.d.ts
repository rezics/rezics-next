import type { Pool } from 'pg';
import type { AccessContext, Actor, Resource } from '../request/access.ts';
import type { ResourceEligibility, ResourceEligibilityPrepareContext } from './eligibility.ts';
declare const requestClock: unique symbol;
export type SubjectDetailPermissionClock = Readonly<{
    [requestClock]: true;
}>;
export declare function createSubjectDetailPermissionClock(pool: Pool, actor: Actor, subject: string, deadline: number): Readonly<{
    [requestClock]: true;
}>;
/** A holder retry or a redirect invalidates the previous sample before further preparation. */
export declare function bindSubjectDetailPermissionClock(handle: SubjectDetailPermissionClock, eligibility: ResourceEligibility, subject: string): void;
export declare function captureSubjectDetailPermissionClock(handle: SubjectDetailPermissionClock, eligibility: ResourceEligibility, context: ResourceEligibilityPrepareContext): ((databaseAt: string, observedAt: number) => void) | undefined;
export declare function withSubjectDetailPermissionClock<T>(handle: SubjectDetailPermissionClock | undefined, run: () => T): T;
/** Consume only the observation of this exact holder preparation. */
export declare function subjectDetailHolderPermissionTime(context: AccessContext, actor: Actor, resource: Resource, deadline: number, time: (() => Date) | undefined): {
    databaseAt: string;
    observedAt: number;
    at: string;
} | undefined;
/** An ordinary batch keeps its own TTL and final transaction instant. */
export declare function subjectDetailBatchPermissionTime(context: AccessContext, actor: Actor, deadline: number, time: (() => Date) | undefined): {
    databaseAt: string;
    observedAt: number;
    at: string;
} | undefined;
export {};

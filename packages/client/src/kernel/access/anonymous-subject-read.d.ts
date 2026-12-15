import { type PolicyCatalogue } from '@rezics/access';
import type { Access, Actor, AccessClient, ReadDecisions } from '../request/access.ts';
export declare const ANONYMOUS_SUBJECT_OBSERVATION_LIMIT = 200;
export type AnonymousSubjectReadObservation = Readonly<{
    ids: readonly string[];
    at: string;
    live: boolean;
}>;
export type AnonymousSubjectDecision = (ids: readonly string[], visible: ReadonlySet<string>) => ReadonlyMap<string, boolean> | undefined;
export type AnonymousSubjectRead = Readonly<{
    read<Row, Result>(client: AccessClient, load: (client: AccessClient, databaseDeadline: string) => Promise<{
        row: Row;
        observation?: AnonymousSubjectReadObservation;
    }>, close: (row: Row, decide?: AnonymousSubjectDecision) => Promise<Result>): Promise<Result>;
}>;
/** Compose after the caller's materialized snapshot inputs. Both operands are native SQL expressions. */
export declare function anonymousSubjectObservationSql(ids: string, deadline: string): string;
/** Public Subject points and batches use the same native policy. */
export declare function anonymousSubjectPolicy(catalogue: PolicyCatalogue): ((publicFloor: boolean) => boolean) | undefined;
/** The unmetered anonymous formula has no principal, assignment, grant rows or explicit branch. */
export declare function installAnonymousSubjectRead(handle: ReadDecisions, catalogue: PolicyCatalogue, deadline: number, databaseDeadline: string): void;
export declare function forwardAnonymousSubjectRead(inner: ReadDecisions, outer: ReadDecisions): void;
export declare function anonymousSubjectRead(handle: ReadDecisions): Readonly<{
    read<Row, Result>(client: AccessClient, load: (client: AccessClient, databaseDeadline: string) => Promise<{
        row: Row;
        observation?: AnonymousSubjectReadObservation;
    }>, close: (row: Row, decide?: AnonymousSubjectDecision) => Promise<Result>): Promise<Result>;
}> | undefined;
type PublicSubjectPolicy = {
    catalogue: PolicyCatalogue;
    clock(): Date;
    ordinary(): boolean;
};
export declare function installPublicSubjectPolicy(owner: object, policy: PublicSubjectPolicy): void;
export declare function bindPublicSubjectPolicy(access: Access, owner: object): void;
/** A fresh, single-statement public projection can admit all of its named
 * Subject points at the materialized observation. Only the native app owns
 * this profile. Private, compiled, explicit and custom policies use the
 * complete preparation and independent verification machinery. */
export declare function preparePublicSubjectObservation(access: Access, actor: Actor, deadline: number): {
    expires: number;
    close(client: AccessClient, ids: readonly string[], visible: ReadonlySet<string>, observation: {
        at: string;
        checkedAt: string;
    }): boolean;
} | undefined;
export {};

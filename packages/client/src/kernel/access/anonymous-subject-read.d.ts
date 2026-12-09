import { type PolicyCatalogue } from '@rezics/access';
import type { AccessClient, ReadDecisions } from '../request/access.ts';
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
/** The unmetered anonymous formula has no principal, assignment, grant rows or explicit branch. */
export declare function installAnonymousSubjectRead(handle: ReadDecisions, catalogue: PolicyCatalogue, deadline: number, databaseDeadline: string): void;
export declare function forwardAnonymousSubjectRead(inner: ReadDecisions, outer: ReadDecisions): void;
export declare function anonymousSubjectRead(handle: ReadDecisions): Readonly<{
    read<Row, Result>(client: AccessClient, load: (client: AccessClient, databaseDeadline: string) => Promise<{
        row: Row;
        observation?: AnonymousSubjectReadObservation;
    }>, close: (row: Row, decide?: AnonymousSubjectDecision) => Promise<Result>): Promise<Result>;
}> | undefined;

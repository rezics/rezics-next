import type { Source } from '@rezics/definitions/bulk';
import type { Release } from '@rezics/definitions';
import type { Pool, PoolClient } from 'pg';
import { type CommandAuthorization, type CommandTransaction, type LegacyCommandOptions } from '../command/command.ts';
import type { AccessCheck, AccountActor, Resource } from '../request/access.ts';
import { type AgentSelfSource as CandidateAgentSelfSource } from './fences.ts';
import { type Item } from './item.ts';
import { type ItemTypeDetails } from './public-subject-facts.ts';
export { readItemDetails, readItemTypes, readLabels, type ItemTypeDetails } from './public-subject-facts.ts';
import { type DefinitionReleaseSelection } from './definition-release-read.ts';
export { writeFacts } from './write-facts.ts';
export declare const CREATE_SUBJECT = "subject.create";
export declare function subjectRoute(routeKey: Uint8Array, accountId: string, idempotencyKey: string): number;
/** Retries reach the partition holding their receipt while each attempt gets a new subject id. */
export declare function subjectTarget(routeKey: Uint8Array, accountId: string, idempotencyKey: string): Resource;
export declare class SubjectAccessDeniedError extends Error {
    constructor();
}
export type SubjectComponent = {
    partition: number;
    epoch: number;
    position: bigint;
};
export type CreateSubjectResult = {
    subject: Item;
    component: SubjectComponent;
    replayed: boolean;
};
export type AgentSelfSource = CandidateAgentSelfSource;
export declare function createSubject(pool: Pool, options: {
    actor: AccountActor;
    target: Resource;
    idempotencyKey: string;
    digest: Uint8Array;
    item: unknown;
    routeKey?: Uint8Array;
    release: DefinitionReleaseSelection;
    authorize?: AccessCheck;
    authorization?: CommandAuthorization;
    deadline?: number;
    clock?: () => Date;
    waitForContentionRetry?: LegacyCommandOptions['waitForContentionRetry'];
}): Promise<CreateSubjectResult>;
type SubjectWriteOptions = Pick<Parameters<typeof createSubject>[1], 'target' | 'item' | 'release'> & {
    source?: Source | AgentSelfSource;
    routeKey?: Uint8Array;
};
/** The same creation work for individual writes and imported records. */
export declare function writeSubject(tx: CommandTransaction, transactionId: string, options: SubjectWriteOptions): Promise<{
    value: import("./contract/item-values.ts").Item;
    events: {
        type: string;
        subject: string;
        data: unknown;
    }[];
}>;
export type RelatedState = import('./subject-reading-application.ts').RelatedState;
export type { SubjectReadOptions, SubjectReadResult } from './subject-reading-application.ts';
export declare function readSubject(pool: Pool, id: string, authorize: (client: PoolClient) => Promise<boolean>, context: string | undefined, routeKey: Uint8Array, options?: import('./subject-reading-application.ts').SubjectReadOptions): Promise<import("./subject-reading-application.ts").SubjectReadResult | null>;
export { readRelated, loadRelated } from './related-subject-read.ts';
export declare function accountSource(tx: CommandTransaction, statementSubjects: readonly string[]): AgentSelfSource | null;
export declare function assertAgentStatementAccess(tx: CommandTransaction, ids: readonly string[], details: ReadonlyMap<string, ItemTypeDetails>): void;
/** Chosen-label inputs use one statement per partition, including the original-language slot. */
export declare function readLabelChoices(pool: Pool, ids: readonly string[]): Promise<Map<string, {
    labels: Item['labels'];
    original: string | null;
}>>;
/** Update communal identity facts and retain their source history with the projection events. */
export declare function updateSubjectIdentity(pool: Pool, options: {
    subject: string;
    labels?: Record<string, string>;
    type?: string;
    release: {
        digest: string;
        release: Release;
    };
    actor: AccountActor;
    idempotencyKey: string;
    authorization: CommandAuthorization;
    deadline?: number;
    clock?: () => Date;
}): Promise<import("../command/command.ts").CommandOutcome<{
    revision: number;
}>>;

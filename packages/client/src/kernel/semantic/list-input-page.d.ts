import { type AnonymousSubjectReadObservation } from '../access/anonymous-subject-read.ts';
import type { AccessClient } from '../request/access.ts';
import { type ListHome, type MappingGuard } from './list-presentation-identity.ts';
export type ListInputHeader = {
    id: string;
    type: string;
    visibility: string;
    security: string;
    release: string | null;
    revision: number | null;
    source_epoch: number | null;
    source_position: string | null;
    redirect: string | null;
    account: string | null;
};
type InputPage = {
    homes: readonly ListHome[];
    headers: ListInputHeader[] | undefined;
    same: boolean;
    lineage: string | null;
    observation?: AnonymousSubjectReadObservation;
};
export declare const readOpeningListInput: (client: AccessClient, homes: number[], routes: number[], ids: string[], databaseDeadline?: string) => Promise<InputPage>;
export declare const readGuardedListInput: (client: AccessClient, homes: number[], routes: number[], ids: string[], guard: MappingGuard, databaseDeadline?: string) => Promise<InputPage>;
export {};

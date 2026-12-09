import type { Pool, PoolClient } from 'pg';
import type { Item } from './contract/item-values.ts';
type Queryable = Pick<PoolClient, 'query'>;
export type RelatedState = {
    id: string;
    visibility: string;
    security_revision: string;
    redirect: string | null;
    labels: Item['labels'];
};
type RelatedIdentity = Pick<RelatedState, 'id' | 'visibility' | 'redirect'>;
/** Loads current related state; callers may reuse it only within their bounded read episode. */
export declare function loadRelated(client: object, ids: readonly string[]): Promise<Map<string, RelatedState>>;
/** Read current foreign identity without collecting labels for the caller's disclosure decision. */
export declare function loadRelatedIdentities(client: Queryable, ids: readonly string[]): Promise<ReadonlyMap<string, RelatedIdentity>>;
/** A directly visible singleton can supply Access's clock after its identity point read. */
export declare function loadRelatedIdentityWithAccess(client: Queryable, id: string, databaseDeadline: string): Promise<{
    row: Map<string, RelatedIdentity>;
    observation?: Readonly<{
        ids: readonly string[];
        at: string;
        live: boolean;
    }>;
}>;
/** Labels of the requested ids, following one redirect, from this related-read episode. */
export declare function readRelated(db: Pool | PoolClient, ids: readonly string[], authorize?: (visible: ReadonlySet<string>) => Promise<ReadonlyMap<string, boolean>>): Promise<Record<string, {
    labels: Item['labels'];
    redirect?: string;
}>>;
/** Project one Book reference and the active Definitions pointer on the same native snapshot. */
export declare function readBookRelatedReference(client: Queryable, id: string, databaseDeadline?: string): Promise<{
    references: Record<string, {
        labels: Item['labels'];
        redirect?: string;
    }>;
    active: {
        digest: string;
        head: number;
        release: import("@rezics/definitions").Release;
    } | null;
    genericPlan: boolean;
    coverlessType: string | null;
    accessObservation: Readonly<{
        ids: readonly string[];
        at: string;
        live: boolean;
    }> | null;
}>;
export {};

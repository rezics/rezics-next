import type { PoolClient } from 'pg';
export type WorkspaceActor = {
    accountId: string;
    deadline: number;
    delegated: boolean;
    readPurchases: boolean;
};
export type Visit = {
    ownerId: string;
    actor: WorkspaceActor;
    role: 'owner' | 'curator' | 'member';
    organization: boolean;
    membership: string | null;
    node: string;
};
export declare function deny(): never;
export declare function missing(): never;
export declare function conflict(): never;
export declare function invalid(): never;
export declare function membership(tx: PoolClient, ownerId: string, id: string, node: string): Promise<{
    role: string;
    key: string;
}>;
export declare function enterWorkspace(tx: PoolClient, node: string, ownerId: string, actor: WorkspaceActor): Promise<Visit>;
export declare function manage(visit: Visit): void;
export declare function purchaseAccess(tx: PoolClient, visit: Visit): Promise<boolean>;

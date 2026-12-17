import type { Pool } from 'pg';
import type { AssetShopPort } from '../commerce/asset-shop-contract.ts';
import { type WorkspaceActor } from './workspace-access.ts';
import { type WorkspaceCommand, type WorkspacePage, type WorkspaceFilter, type WorkspaceRead, type WorkspaceWrite, type WorkspaceReceipt } from './workspace-contract.ts';
export declare function createWorkspace(pool: Pool, node: string, shop?: AssetShopPort): {
    page: (actor: WorkspaceActor, f: WorkspaceFilter) => Promise<WorkspacePage>;
    commit: (actor: WorkspaceActor, key: string, c: WorkspaceCommand) => Promise<WorkspaceReceipt>;
    file: (actor: WorkspaceActor, input: WorkspaceRead) => Promise<{
        size: number;
        sha256: string;
        offset: number;
        data: string;
    }>;
    upload: (actor: WorkspaceActor, input: WorkspaceWrite) => Promise<{
        received: number;
    }>;
};
export type WorkspacePort = ReturnType<typeof createWorkspace>;

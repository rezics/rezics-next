import type { KernelClient } from './index.ts';
type API = KernelClient['assetWorkspace'];
export type AssetWorkspacePage = NonNullable<Awaited<ReturnType<API['get']>>['data']>;
export type AssetWorkspaceRecord = AssetWorkspacePage['items'][number];
export type AssetWorkspaceCommand = NonNullable<Parameters<API['post']>[0]>;
export type AssetWorkspaceUpload = NonNullable<Parameters<API['upload']['post']>[0]>;
export type AssetWorkspaceRead = NonNullable<Parameters<API['file']['post']>[0]>;
export type AssetWorkspaceFilter = NonNullable<NonNullable<Parameters<API['get']>[0]>['query']>;
export type AssetWorkspaceReceipt = NonNullable<Awaited<ReturnType<API['post']>>['data']>;

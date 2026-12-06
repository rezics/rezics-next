import { type IndexAction, type SubjectDocument } from './document.ts';
import { type OpenSearch } from './opensearch.ts';
import type { DiscoveryRegistry } from './discovery.ts';
import { type AnyDiscoveryIndexAction } from './discovery-documents.ts';
/** A bulk write did not establish its required index visibility guarantee. */
export declare class IndexWriteError extends Error {
    readonly items: unknown[];
    constructor(items: unknown[]);
}
type RefreshResponse = {
    _shards?: unknown;
};
export type BookWriteCoordinates = Readonly<{
    sequence: number;
    primaryTerm: number;
}>;
type BookWrites = ReadonlyMap<string, BookWriteCoordinates>;
/** Revalidate a retained actual native item response, including its physical key and external version. */
export declare function validateIndexWriteReceipt(response: unknown, target: string, actions: readonly Pick<IndexAction, 'op' | 'id' | 'version'>[]): void;
/** Retain the original evidence fields used by the validator, including the actual shard totals. */
export declare function retainIndexWriteItem(response: unknown, target: string, action: IndexAction): {
    errors: boolean;
    items: {
        [x: string]: {
            _index: unknown;
            _id: unknown;
            _version: unknown;
            _seq_no: unknown;
            _primary_term: unknown;
            status: unknown;
            result: unknown;
            _shards: {
                total: unknown;
                successful: unknown;
                failed: unknown;
                failures?: {} | null;
            };
            forced_refresh?: {} | null;
        };
    }[];
};
export declare function retainIndexWriteItems(response: unknown, target: string, actions: readonly IndexAction[]): {
    errors: boolean;
    items: {
        [x: string]: {
            _index: unknown;
            _id: unknown;
            _version: unknown;
            _seq_no: unknown;
            _primary_term: unknown;
            status: unknown;
            result: unknown;
            _shards: {
                total: unknown;
                successful: unknown;
                failed: unknown;
                failures?: {} | null;
            };
            forced_refresh?: {} | null;
        };
    }[];
}[];
/** Revalidate an actual mixed bulk item response with exact signed-bigint versions. */
export declare function validateDiscoveryWriteReceipt(response: unknown, target: string, actions: readonly AnyDiscoveryIndexAction[]): void;
/** Prove every original Book winner inside the caller's physical writer custody. */
export declare function verifyDiscoveryBookBirthVisibility(search: OpenSearch, index: string, actions: readonly AnyDiscoveryIndexAction[], writes?: BookWrites): Promise<BookWrites>;
/** Share an exact physical read. Each home still needs native settlement of its own attempt. */
export declare function verifyDiscoveryBookBirthGroups(search: OpenSearch, index: string, groups: readonly {
    actions: readonly AnyDiscoveryIndexAction[];
    writes?: BookWrites;
}[]): Promise<BookWrites>[];
/** Validate the entire positional reply before releasing any home to its refresh.
 * A valid conflict still needs the same exact winner proof as a successful index. */
export declare function writeDiscoveryBookBirthItems(search: OpenSearch, index: string, uuid: string, entries: readonly {
    action: AnyDiscoveryIndexAction;
    body: string;
}[]): Promise<(BookWriteCoordinates | IndexWriteError | undefined)[]>;
/** Native mixed writer. Only the original Book birth relay can defer the visibility proof. */
export declare function writeDiscoveryActions(search: OpenSearch, registry: DiscoveryRegistry, index: string, actions: readonly AnyDiscoveryIndexAction[], deferVisibility?: true): Promise<{
    bulk: unknown;
    recoveryRefresh?: RefreshResponse;
    visibilityPending?: true;
    bookWrites?: BookWrites;
} | undefined>;
export declare function validateRefreshResponse(status: number, response: unknown): void;
/**
 * Write one batch to a physical index, preserving external versions and complete bodies.
 * Return only after every action is visible to search, including independently winning
 * writes behind accepted external-version conflicts.
 */
export declare function writeIndexActions<Document extends SubjectDocument>(search: OpenSearch, index: string, actions: readonly IndexAction<Document>[], options?: Readonly<{
    rejectConflicts?: boolean;
    writeAlias?: string;
    versionConflict?: 'reject';
    timeoutMs?: number;
}>): Promise<void>;
export {};

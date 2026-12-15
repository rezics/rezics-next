import { SearchUnavailableError } from './operation-outcomes.ts';
export { SearchUnavailableError } from './operation-outcomes.ts';
export declare const INDEX_UUID_QUERY: Readonly<{
    filter_path: "*.settings.index.uuid,error,status";
}>;
export type SearchQuery = Record<string, string | number | boolean>;
/** Internal physical byte reservation and absolute caller deadline. The meter returns no verdict. */
export type SearchRequestWork = Readonly<{
    bytes: number;
    deadline: number;
    settle(bytes: number): void;
}>;
export type SearchRequestOptions = {
    query?: SearchQuery;
    /** Internal native task group used to drain an explicitly retired reader. */
    opaqueId?: string;
    timeoutMs?: number;
    work?: SearchRequestWork;
    /** Lower the native response byte ceiling for a contract with a smaller reply. */
    maxResponseBytes?: number;
    /** Check the exact successful bytes before the native response is parsed. */
    verifySuccessfulResponse?: (headers: Headers, body: Uint8Array) => void;
    /** Internal owner cancellation; callers still await the request's terminal result. */
    signal?: AbortSignal;
};
/** An instrumented transport can attach iterator counts from a checked profile of the same PIT query. */
export type OpenSearch = {
    /** The native transport can verify the analyzer and account for every search_text input. */
    bookRankTerms?: true;
    /** The app's OpenSearch distribution checks each shard and the current index within one Book PIT request. */
    boundBookPit?: true;
    /** Single-node native reader comparison. Each serving claim still owns its own observation. */
    discoveryReaderLease?: true;
    request<T = unknown>(method: 'GET' | 'PUT' | 'POST' | 'DELETE' | 'HEAD', path: string, body?: unknown, options?: SearchRequestOptions): Promise<{
        status: number;
        body: T;
        measuredIteratorSteps?: number;
    }>;
    bulk<T = unknown>(lines: readonly unknown[], options?: {
        query?: SearchQuery;
        timeoutMs?: number;
        signal?: AbortSignal;
    }): Promise<T>;
    /** Exact native bigint NDJSON; optional only for historical Subject-only test transports. */
    bulkRaw?<T = unknown>(body: string, options?: {
        query?: SearchQuery;
        timeoutMs?: number;
        signal?: AbortSignal;
    }): Promise<T>;
    /** Exact original JSON source proof for a keyed write already behind a refresh barrier. */
    verifyRefreshedSource?(expected: Readonly<{
        index: string;
        id: string;
        version: bigint;
        source: string;
    }>, options?: Pick<SearchRequestOptions, 'timeoutMs' | 'signal'>): Promise<void>;
};
export declare class OpenSearchError extends Error {
    status: number;
    type: string | null;
    reason: string | null;
    body: unknown;
    constructor(status: number, body: unknown);
}
/** A successful HTTP response crossed the bounded native transport allowance. */
export declare class OpenSearchResponseTooLargeError extends SearchUnavailableError {
}
export declare function parseOpenSearchJson(text: string): unknown;
export declare function createOpenSearch(url: string, options?: {
    boundBookPit?: true;
    discoveryReaderLease?: true;
    timeoutMs?: number;
    /** Internal tests may only lower the hard ceiling. */ maxResponseBytes?: number;
}): OpenSearch;

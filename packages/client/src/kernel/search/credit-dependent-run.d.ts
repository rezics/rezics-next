import type { DiscoveryKey, DiscoveryRegistry } from './discovery.ts';
export declare const SEMANTIC_PROJECTION_CHUNK = 256;
export type CreditDependents = DiscoveryKey[] | CreditDependentRun;
/**
 * One in-flight reverse walk. Only the completed result escapes the reader.
 * Native identity is a keyword made of ASCII kind and UUID. A strict increase
 * proves uniqueness in this walk only. Separate walks still need the normal union.
 */
export declare class CreditDependentRun {
    private readonly registry;
    private readonly homes;
    private previous;
    private count;
    constructor(registry: DiscoveryRegistry);
    get length(): number;
    append(key: DiscoveryKey, sort: unknown): void;
    private keys;
    /** Preserve first-seen home order and the ordered subsequence for each home in a multi-walk union. */
    [Symbol.iterator](): Generator<DiscoveryKey>;
    /** Match project()'s local-first deduplication and Semantic chunks before the Account batch. */
    batches(origin: number, local: readonly DiscoveryKey[]): Generator<[number, DiscoveryKey[]]>;
    private semanticBatches;
    private semanticKeys;
}

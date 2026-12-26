import type { Pool, PoolClient } from 'pg';
export declare const REALM_DISCOVERY_DEPENDENCY_PAGE = 50;
export declare const REALM_DISCOVERY_DEPENDENCY_IDENTITY: {
    readonly principal: {
        readonly kind: 'account';
        readonly id: '00000000-0000-8000-8000-000000000001';
    };
    readonly basis: {
        readonly clientId: 'internal-community';
        readonly requestedBy: null;
    };
};
type SourceFenceCapability = 'preparing' | 'unavailable' | 'connected';
type DependencyCapabilities<T extends SourceFenceCapability> = Readonly<{
    context: 'connected';
    media: 'connected';
    exposure: 'connected';
    'source-fence': T;
}>;
export type RealmDiscoveryDependencyReadiness = Readonly<{
    state: 'preparing';
    generation?: string;
    cut?: string | null;
    capabilities: DependencyCapabilities<'preparing' | 'unavailable'>;
}> | Readonly<{
    state: 'unavailable';
    generation?: string;
    cut?: string | null;
    reason?: 'source-tuple-producer-missing' | 'source-tuple-coverage-incomplete';
    capabilities: DependencyCapabilities<'unavailable'>;
}> | Readonly<{
    state: 'ready';
    generation: string;
    cut: string;
    capabilities: DependencyCapabilities<'connected'>;
}>;
/** A ready result is issued only for an explicit source census plus a current
 * exact witness for every retained Realm. Empty pages and empty inverse ranges
 * never supply either proof. Generation/cut are opaque equality witnesses over
 * the captured native installation and the current tuple coverage frontier.
 */
export declare function realmDiscoveryDependencyReadiness(pool: Pool): Promise<RealmDiscoveryDependencyReadiness>;
type Companion = Readonly<{
    text: string;
    values: readonly unknown[];
    name?: string;
}>;
type NativeDispatch = <Row extends Record<string, unknown>>(statement: Companion) => Promise<Row>;
export declare function nativeRealmDependencyReader(pool: Pool): () => Promise<RealmDiscoveryDependencyReadiness>;
/** Preserve the exact native source and session cache when another owner
 * reads one scalar in the same statement. Only the native result can fill the cache.
 */
export declare function companionRealmDependencyReader(pool: Pool, read: () => Promise<RealmDiscoveryDependencyReadiness>): ((client: Pick<PoolClient, 'query'>, companion: Companion, dispatch?: NativeDispatch) => Promise<{
    realm: RealmDiscoveryDependencyReadiness;
    companion: unknown;
}>) | undefined;
export declare function dependencyPageLimit(limit: number): void;
/** The deployment census is independent of eligibility. Native deferred writer
 * triggers maintain changes on both sides of the captured installation cut.
 * A page locks each exact retained owner before reading its current Realm head.
 */
export declare function initializeRealmDiscoveryDependencies(pool: Pool, partition: number, limit?: number): Promise<boolean>;
/** Only the indexed unfinished installation keys are visited by maintenance;
 * a scope never enumerates the 4096 partitions, even when its inverse is empty.
 */
export declare function nextRealmDiscoveryDependencyInstall(pool: Pool): Promise<number | null>;
export {};

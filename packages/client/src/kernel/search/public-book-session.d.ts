import type { Pool } from 'pg';
import type { KeyRing } from '../tokens/seal.ts';
import type { Access, AccessClient, Actor } from '../request/access.ts';
import type { BookGlobalCompanion } from '../semantic/eligibility.ts';
import { type publicStockRankInputs } from './stock-book-rank-window.ts';
import { type readBookDiscoveryScope } from './discovery-owner-registry.ts';
import { type DiscoveryCursorState, type SearchCursorBinding } from './cursor.ts';
import type { BookRankWindowCursor } from './discovery-service.ts';
import type { DiscoveryMetadataProducers } from './discovery-api.ts';
import type { DiscoveryHttpPage } from './discovery-http.ts';
import type { DiscoveryServingObservation } from './default-discovery.ts';
import type { DiscoveryEngineHit } from './discovery.ts';
type Observer = (observation: DiscoveryServingObservation) => void;
type Target = NonNullable<NonNullable<Awaited<ReturnType<typeof readBookDiscoveryScope>>>['scope']>;
type Closure = {
    held: NonNullable<ReturnType<typeof publicStockRankInputs>>;
    parentValues: readonly unknown[];
    keyword: string;
    basis: string;
};
type First = {
    key: string;
    openedAt: {
        wall: number;
        monotonic: number;
    };
    ids: readonly string[];
    positions: readonly string[];
    binding: SearchCursorBinding;
    state: DiscoveryCursorState;
    issued: number;
    moreKinds: boolean;
    target: Target;
    keyword: string;
    stamp: string;
};
type Complete = First & {
    rank: Closure;
};
export type BookSessionCapture = {
    bind(target: Target, producers: DiscoveryMetadataProducers, keys: KeyRing, observe: Observer | undefined, open: () => boolean): void;
    start(rank: BookRankWindowCursor, hits: readonly DiscoveryEngineHit[], binding: SearchCursorBinding, state: DiscoveryCursorState, issued: number): void;
    resume(rank: BookRankWindowCursor, hits: readonly DiscoveryEngineHit[], proof: Closure): void;
    close(client: AccessClient, keyword?: string): Promise<void>;
    finish(page: DiscoveryHttpPage): 'proposed' | 'sealed' | undefined;
};
/** The complete page and the second page are captured only at their respective
 * native FINAL snapshots. An independent arrival gets its own policy decision,
 * current source evidence and signed continuation. A lookup only proposes work. */
export declare class PublicBookSessions {
    private readonly pool;
    private readonly starts;
    private readonly sessions;
    private readonly latest;
    private readonly renewal;
    private readonly members;
    private runtime?;
    constructor(pool: Pool);
    capture(request: string, openedAt: First['openedAt']): BookSessionCapture;
    previouslyPublished(request: string): boolean;
    awaitingReplacement(request: string): boolean;
    /** Only a confirmed protected page can retire an empty scheduling hint.
     * A one-page or nonterminal second page cannot be the usual sealed pair.
     * A concurrent real publication and every signed rank keep their own lifetimes. */
    observeReplacementShape(request: string, role: 'first' | 'next', hasNext: boolean): void;
    group(request: string, issued?: string): object | undefined;
    lookup(request: string, cursor: string | undefined, issued: string | undefined, access: Access, actor: Actor, deadline: number, now: number): {
        id: string;
        key: Readonly<{
            proof: Complete;
            encoded: string;
            expiresAtMs: number;
        }> | Complete;
        slot: object;
        close: BookGlobalCompanion;
        share: (peers: BookGlobalCompanion[]) => BookGlobalCompanion;
        eligible(): Promise<boolean>;
        reply: () => Promise<{
            page: DiscoveryHttpPage;
            publish(): boolean;
        } | undefined>;
    } | undefined;
}
export {};

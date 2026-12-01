import type { PoolClient } from 'pg';
import { type OperationalTransaction } from '../command/operational.ts';
import type { LibraryProfilePin } from './profile.ts';
import type { CanonicalRawKey } from './canonical-source-store.ts';
type Client = Pick<PoolClient, 'query'>;
export type OwnerNativeFactDriver = 'entry' | 'label' | 'session' | 'copy';
/** Independent native ranges for retained canonical preparation, including state Sources.
 * These are actual fact keys, never positive Source witnesses. The maintenance caller reserves work before
 * dispatch and checks its actual owner/source fence and captured scoped observation before publication.
 * Unlike a state Source's entry range, exhausting ALL four drivers closes independent original support.
 */
export declare function readOwnerNativeFactPage(client: Client, accountId: string, driver: OwnerNativeFactDriver, after: CanonicalRawKey | null, limit: number, projectLabelAssignments?: boolean): Promise<{
    rows: {
        key: CanonicalRawKey;
        assignment?: {
            id: string | null;
            deleted: boolean;
        };
    }[];
    after: CanonicalRawKey | null;
    exhausted: boolean;
}>;
export type OwnerIndexPhase = 'entry' | 'session' | 'copy' | 'label' | 'ready';
export type OwnerIndexFrontier = Readonly<{
    phase: OwnerIndexPhase;
    subject: string | null;
    fact: string | null;
}>;
/** Independent native sources which can contribute a member to Everything. */
export declare function readOwnerFactPresence(client: Client, accountId: string): Promise<{
    entry: boolean;
    personal: boolean;
    session: boolean;
    copy: boolean;
    label: boolean;
}>;
/** The physical assignment can outlive its parent. Only the settled directory can exclude every such label.
 * All native family probes and the directory checks run on the caller's same owner snapshot.
 */
export declare function isOwnerEverythingEmpty(client: Client, accountId: string): Promise<boolean>;
/** Pure native reads: absent control is unbuilt, never an empty/ready owner. */
export declare function readOwnerIndexFrontier(client: Client, accountId: string): Promise<OwnerIndexFrontier | null>;
export type OwnerIndexWorkFrontier = Readonly<{
    phase: OwnerIndexPhase | 'personal' | 'label-repair';
    subject: string | null;
    fact: string | null;
}>;
/** Resume a persisted sweep at its home boundary or after its exact last owner. */
export declare function nextOwnerIndexAccount(client: Client, cursor: {
    partition: number;
    route: number | null;
    account: string | null;
}): Promise<{
    route: number;
    account: string;
} | undefined>;
/** Older owner directories need one additional pass even if their family bootstrap already completed. */
export declare function readOwnerIndexWorkFrontier(client: Client, accountId: string): Promise<OwnerIndexWorkFrontier | null>;
/** At most 100 examined native facts. The caller supplies the real fenced Core operational transaction. */
export declare function stepOwnerIndex(tx: OperationalTransaction, accountId: string): Promise<OwnerIndexWorkFrontier>;
/** One structural ORIGINAL seek; this is not canonical membership, disclosure or a useful public page. */
export declare function readOwnerOriginalPrefix(client: Client, accountId: string, after: string | null, limit: number): Promise<string[]>;
/** Private verification requires a wire-bounded pin. A larger live pin remains unproven. */
export declare const BOUNDED_OWNER_ORIGINAL_TRUTH_SQL: string;
export declare const BOUNDED_OWNER_ENTRY_WINNER_SQL: string;
type OwnerEntryTruthRow = {
    state: string | null;
    sequence: string | null;
    clearSequence: string | null;
    pin: unknown;
};
declare function ownerEntryTruth(original: string, row: OwnerEntryTruthRow): {
    clear?: {
        sequence: bigint;
    };
    original: string;
    state: {
        id: string;
        sequence: bigint | null;
        pin: import("@rezics/definitions").LibraryProfilePin | null;
    } | null;
};
/** The independent foreign RAW replay already proves the other families. The winner pass reads
 * the actual Entry, pin and ordered clear from their owning tables. */
export declare function readOwnerEntryWinnerTruth(client: Client, accountId: string, original: string): Promise<{
    clear?: {
        sequence: bigint;
    };
    original: string;
    state: {
        id: string;
        sequence: bigint | null;
        pin: import("@rezics/definitions").LibraryProfilePin | null;
    } | null;
}>;
/** Native independent supports. Label parent liveness is checked even if directory cleanup is delayed. */
export declare function readOwnerOriginalTruth(client: Client, accountId: string, original: string, options?: {
    readonly boundedPin: true;
}): Promise<{
    clear?: {
        sequence: bigint;
    };
    original: string;
    presence: boolean | null;
    families: {
        entry: boolean;
        label: boolean | null;
        session: boolean;
        copy: boolean;
    };
    state: {
        id: string;
        sequence: bigint | null;
        pin: import("@rezics/definitions").LibraryProfilePin | null;
    } | null;
}>;
export type OwnerOriginalTruth = Awaited<ReturnType<typeof readOwnerOriginalTruth>>;
/** Clear is reduction evidence, independent of presence. Preserve every original live conflict. */
export declare function currentOwnerState(originals: readonly ReturnType<typeof ownerEntryTruth>[]): {
    status: 'unready';
    reason: 'unsequenced' | 'unpinned';
} | {
    status: 'complete';
    state: {
        original: string;
        id: string;
        sequence: bigint;
        pin: LibraryProfilePin;
    } | null;
    clear?: {
        original: string;
        sequence: bigint;
    };
};
export {};

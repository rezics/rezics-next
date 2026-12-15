import type { BookRankWindowCursor } from './discovery-service.ts';
import type { CustodyUse } from './public-filter-custody-contract.ts';
import type { AuthoritativeTime } from '../command/command.ts';
import type { AccessClient } from '../request/access.ts';
export type StockBookRankExpiry = Readonly<{
    registration: string;
    incarnation: string;
    execution: string;
    expiresAt: number;
}>;
export declare const STOCK_BOOK_RANK_GROUP_LIMIT = 8;
export type StockBookRankMember = Readonly<{
    id: string;
    deadline: number;
}>;
export type StockBookPagePeer = Readonly<{
    member: StockBookRankMember;
    cursor?: string;
    check(client: AccessClient, time: AuthoritativeTime): Promise<boolean>;
}>;
export type StockBookPageCursors = Readonly<{
    next: string | null;
    kindsNext: string | null;
}>;
export type StockBookPageShare = Readonly<{
    group: string;
    peers: readonly StockBookPagePeer[];
    confirm(authorized: ReadonlySet<string>): void;
    retainCursors(create: () => Promise<StockBookPageCursors>): void;
}>;
export type StockBookPageFinal = Readonly<{
    members: readonly StockBookRankMember[];
    check(client: AccessClient): Promise<void>;
}>;
export type StockBookRankLocator = Omit<BookRankWindowCursor, 'consumed'>;
export type StockBookRankBorrow = Readonly<{
    rank: StockBookRankLocator;
    member: StockBookRankMember;
    group: readonly StockBookRankMember[];
}>;
export type StockBookRankOpening = Readonly<{
    kind: 'continue';
    seal(): Promise<readonly StockBookRankMember[]>;
    share?: StockBookPageShare | undefined;
}> | Readonly<{
    kind: 'open';
    members: readonly StockBookRankMember[];
    seal?: () => Promise<readonly StockBookRankMember[]>;
    share?: StockBookPageShare | undefined;
    retained(rank: StockBookRankLocator): void;
}> | (Readonly<{
    kind: 'borrow';
}> & StockBookRankBorrow);
export type StockBookRankRetention = Readonly<{
    prefix: string;
    cursor: BookRankWindowCursor;
    capture: string;
    members?: readonly StockBookRankMember[];
}>;
/** Native Source already resolved the exact owner rows and marked the page finished.
 * Keep the stock-specific eligibility and custody checks on those same rows. */
export declare function stockBookRankFinalRetention(stock: StockBookRankRetention, use: CustodyUse): {
    readonly retained: boolean;
    confirm(): void;
    statement(final: string, sourceValues: readonly unknown[]): {
        text: string;
        values: unknown[];
    };
};
export declare function stockBookRankReferenceClose({ prefix, cursor, capture, members }: StockBookRankRetention, use: CustodyUse, deadline: number): {
    name: string;
    text: string;
    values: (string | number | null)[];
};
type StockRankRow = {
    payload: string;
    count: number;
    registration: string;
    expiresAt: string;
    erasureRevision: string;
    writerRevision: string;
    originalCut: Readonly<Record<string, unknown>>;
    currentCut: Readonly<Record<string, unknown>> | null;
};
/** All parameters are developer-owned SQL expressions. */
export declare function bookRankTermRunSql(target: string, capture: string, original: string, current: string): string;
export declare function prepareStockBookRankWindow(prefix: string, read: BookRankWindowCursor | StockBookRankBorrow, capture: string, deadline: number): {
    text: string;
    values: (string | number | boolean | null)[];
    decode(row: StockRankRow | undefined): {
        row: StockRankRow;
        hits: Readonly<{
            key: import("./discovery-api.ts").DiscoveryUnionKey;
            index: string;
            sourcePosition: string;
            revision: string;
            sourceVersion?: string | null;
            matched: readonly string[];
            engineEvidence?: import("./match-evidence.ts").EngineMatchEvidence;
            creditEvidence?: readonly import('./credit-search.ts').CreditSearchWitness[];
            sort: readonly (string | number | null)[];
        }>[];
        copies: string;
        keywordPruning: Readonly<{
            keyword: string;
            basis: string;
        }> | undefined;
    } | undefined;
} | undefined;
export declare function stockBookRankWindowProof(prefix: string, read: BookRankWindowCursor | StockBookRankBorrow, capture: string, stock: Readonly<{
    row: StockRankRow;
    copies: string;
}>, cut: Readonly<Record<string, unknown>> | undefined, deadline: number): {
    text: string;
    values: (string | number | boolean | null)[];
} | undefined;
/** Same stock custody as an original continuation. Retain the hash of the
 * immutable payload, never the whole possibly private raw Search response.
 * An independent arrival must also re-establish the complete rank interval. */
export declare function publicStockRankProof(proof: NonNullable<ReturnType<typeof publicStockRankInputs>>, first: boolean, deadline: number): {
    text: string;
    values: (string | number | boolean | null)[];
};
export declare function publicStockRankInputs(proof: NonNullable<ReturnType<typeof stockBookRankWindowProof>>): {
    values: (string | number | boolean | null)[];
} | undefined;
export {};

import type { PoolClient } from 'pg';
import type { BookRankWindowCursor } from './discovery-service.ts';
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
export type StockBookRankLocator = Omit<BookRankWindowCursor, 'consumed'>;
export type StockBookRankBorrow = Readonly<{
    rank: StockBookRankLocator;
    member: StockBookRankMember;
}>;
export type StockBookRankOpening = Readonly<{
    kind: 'open';
    members: readonly StockBookRankMember[];
    retained(rank: StockBookRankLocator): void;
}> | (Readonly<{
    kind: 'borrow';
}> & StockBookRankBorrow);
export declare function retainStockBookRankWindow(client: Pick<PoolClient, 'query'>, prefix: string, cursor: BookRankWindowCursor, capture: string, deadline: number): Promise<boolean>;
type StockRankRow = {
    payload: string;
    count: number;
    registration: string;
    erasureRevision: string;
    writerRevision: string;
    originalCut: Readonly<Record<string, unknown>>;
    currentCut: Readonly<Record<string, unknown>> | null;
};
export declare function readStockBookRankWindow(client: Pick<PoolClient, 'query'>, prefix: string, read: BookRankWindowCursor | StockBookRankBorrow, capture: string, deadline: number): Promise<{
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
} | undefined>;
export declare function stockBookRankWindowCurrent(client: Pick<PoolClient, 'query'>, prefix: string, read: BookRankWindowCursor | StockBookRankBorrow, capture: string, previous: StockRankRow, cut: Readonly<Record<string, unknown>>, deadline: number): Promise<boolean>;
export {};

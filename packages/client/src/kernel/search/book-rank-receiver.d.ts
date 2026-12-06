import { type OpenSearch } from './opensearch.ts';
export type BookRankReceiverKeys = Readonly<{
    request: Uint8Array;
    receipt: Uint8Array;
}>;
export type BookRankReceiverContext = Readonly<{
    deadline: number;
    signal?: AbortSignal | undefined;
}>;
/** The receiver proved this operation never entered native ranking. */
export declare class BookRankCapacityError extends Error {
    constructor();
}
/** A sealed grant or its drained predecessor refused this unspent attempt before dispatch. */
export declare class BookRankGrantChangedError extends Error {
    constructor();
}
/** The exact guarded reader refused this window before releasing the scoring query. */
export declare class BookRankWindowError extends Error {
    constructor();
}
/** The captured physical reader changed before this scoring query was released. */
export declare class BookRankReaderChangedError extends BookRankWindowError {
    constructor();
}
export type BookRankGrant = Readonly<{
    id: string;
    epoch: number;
    index: string;
    index_uuid: string;
    allocation: string;
    boot: string;
    cut: string;
    reader: string;
    slots: number;
    active: number;
    expires: number;
}>;
type Capture = Readonly<{
    boot: string;
    reader: string;
    index: string;
    indexUuid: string;
    history: string;
    lifetime?: string;
    receipt: Readonly<{
        claims: string;
        mac: string;
    }>;
}>;
type RankPermit = Pick<BookRankGrant, 'boot' | 'id' | 'epoch' | 'index' | 'expires'> & Readonly<{
    attempt: string;
    payload: string;
}>;
type SignedBookRankReceipt<Operation, Mode> = Readonly<{
    operation: Operation;
    mode: Mode;
    claims: string;
    mac: string;
}>;
export type BookRankReceiver = Readonly<{
    capture(target: Readonly<{
        index: string;
        indexUuid: string;
    }>, context: BookRankReceiverContext): Promise<Capture | undefined>;
    activate(grant: BookRankGrant, context: BookRankReceiverContext): Promise<(SignedBookRankReceipt<'activation', 'active' | 'drained'> & Readonly<{
        spent: number;
        inFlight: number;
    }>) | undefined>;
    fence(grant: BookRankGrant, fence: string, context: BookRankReceiverContext): Promise<SignedBookRankReceipt<'fence', 'pending' | 'drained'> | undefined>;
    fenceTerminated(grant: BookRankGrant, fence: string, predecessorCapture: unknown, context: BookRankReceiverContext): Promise<SignedBookRankReceipt<'termination', 'drained'> | undefined>;
    /** One signed operation. Retain the original grant and attempt after an uncertain response. */
    rank(permit: RankPermit, context: BookRankReceiverContext): Promise<Readonly<{
        body: unknown;
        requestDigest: string;
    }>>;
}>;
export declare function isBookRankLifetime(value: unknown): value is string;
export declare function createBookRankReceiver(engine: Pick<OpenSearch, 'request'>, keys: BookRankReceiverKeys): BookRankReceiver;
export {};

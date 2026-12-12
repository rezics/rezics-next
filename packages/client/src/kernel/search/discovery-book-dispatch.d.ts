import type { PoolClient } from 'pg';
import type { BookBirthIntent } from './discovery-copy-intent.ts';
import type { AnyDiscoveryIndexAction } from './discovery-documents.ts';
import type { BookWriteCoordinates } from './write-actions.ts';
export type BookBirthWrite = {
    home: number;
    action: AnyDiscoveryIndexAction;
    body: string;
    intent: BookBirthIntent;
    /** Retain this original's attempt under the physical session. False means its copy already covers it. */
    retain(client: PoolClient, index: string, freshAttempt?: string): Promise<boolean>;
};
export type BookBirthDisposition = 'ordinary' | 'covered' | {
    refresh: BookWriteCoordinates | undefined;
};
type Dispatch = (writes: BookBirthWrite[]) => Promise<PromiseSettledResult<BookBirthDisposition>[]>;
export declare const MAX_BOOK_BIRTH_ITEM_BYTES: number;
/** Nominate compatible homes at relay intake and dispatch only the writes ready on the first ready turn. */
export declare function createBookBirthAdmission(dispatch: Dispatch, waitForPeer?: (result: Promise<BookBirthDisposition>) => Promise<BookBirthDisposition>): (home: number) => {
    grouped: () => boolean;
    skip(): void;
    dispatch(write: Omit<BookBirthWrite, 'home'>): Promise<BookBirthDisposition>;
};
export type BookBirthAdmission = ReturnType<ReturnType<typeof createBookBirthAdmission>>;
export {};

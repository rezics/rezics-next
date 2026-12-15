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
export type BookBirthDispatcher = (writes: BookBirthWrite[]) => Promise<PromiseSettledResult<BookBirthDisposition>[]>;
/** Group by actual write readiness. Independent source reads may span many intake turns. */
export declare function createBookBirthAdmission(dispatch: BookBirthDispatcher, park?: <T>(result: Promise<T>) => Promise<T>, spacingMs?: number): (home: number) => {
    eligible: (writer: BookBirthDispatcher, partition: number) => boolean;
    skip(): void;
    dispatch(write: Omit<BookBirthWrite, 'home'>): Promise<BookBirthDisposition>;
};
export type BookBirthAdmission = ReturnType<ReturnType<typeof createBookBirthAdmission>>;

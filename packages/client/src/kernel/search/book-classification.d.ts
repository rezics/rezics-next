import type { Pool } from 'pg';
import type { WorkDimensions } from '../library/contract/work-dimensions.ts';
import type { Actor, Access } from '../request/access.ts';
declare const properties: readonly ['schema:keywords', 'schema:genre'];
export type BookClassificationSelection = {
    property: (typeof properties)[number];
    scheme: string;
    concept: string;
};
type Key = {
    subject: string;
    property: string;
    slot: string;
    candidate: string;
};
export type BookClassificationCursor = {
    work?: Key;
    scheme?: Key;
};
export type BookClassificationSupport = BookClassificationSelection & {
    work: string;
    slot: string;
    candidate: string;
    schemeSlot: string;
    membership: string;
};
type Reader = {
    pool: Pool;
    actor: Actor;
    deadline: number;
    access: Access;
    routeKey: Uint8Array;
    languages?: readonly string[] | undefined;
    releaseDigest: string;
    work: {
        bounded<T>(cost: Partial<WorkDimensions>, operation: () => Promise<T>): Promise<T>;
    };
};
/** The native body stores bare property IDs. Only the statement that supplies the target can authorize it. */
export declare function disclosedBookLink(body: unknown, target: string): boolean;
export declare function bookClassificationSource(reader: Reader): {
    windowSize: number;
    generation(): Promise<string>;
    page: (works: readonly string[], after: BookClassificationCursor) => Promise<{
        supports: BookClassificationSupport[];
        next: {
            work?: Key;
            scheme: Key;
        } | {
            work: Key;
        } | undefined;
    }>;
    disclose: (supports: readonly BookClassificationSupport[]) => Promise<{
        support: BookClassificationSupport;
        label: string;
    }[]>;
    validate: (selections: readonly BookClassificationSelection[]) => Promise<boolean>;
};
export {};

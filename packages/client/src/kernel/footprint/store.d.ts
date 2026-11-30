import type { PoolClient } from 'pg';
import type { Entry, EntryInput, ProviderInput, Scope } from './contract.ts';
export type Owner = {
    route: number;
    accountId: string;
};
export type Db = Pick<PoolClient, 'query'>;
export declare const scopeKey: (scope: Scope) => string;
export declare const roleIds: (scope: Scope) => string[];
export declare function requireId(id: string): void;
export declare function iso(value: string): string;
export declare function normalizeEntry(input: EntryInput): EntryInput;
export declare function normalizeProvider(input: ProviderInput): ProviderInput;
type EntryRow = {
    id: string;
    target_id: string;
    device_id: string | null;
    software_id: string | null;
    platform_id: string | null;
    progress_session_id: string | null;
    started_at: Date | null;
    ended_at: Date | null;
    reported_day: string | null;
    duration_seconds: number | null;
    recorded_at: Date;
    measurement: Entry['measurement'];
    revision: number;
};
type ScopeRow = EntryRow & {
    sort_at: string;
};
export declare function presentEntry(row: EntryRow, visible: ReadonlySet<string>, showProgress: boolean): Entry;
export declare function idsOf(row: EntryRow): string[];
export declare function lockOwner(db: Db, owner: Owner): Promise<void>;
export declare function readEntry(db: Db, owner: Owner, id: string): Promise<EntryRow[]>;
export declare function readTimeline(db: Db, owner: Owner, key: string, from: string | undefined, before: string | undefined, after: string[], limit: number): Promise<ScopeRow[]>;
export declare function readTotals(db: Db, owner: Owner, key: string, fromDay?: string, beforeDay?: string): Promise<{
    measurement: Entry['measurement'];
    entries: string;
    measuredEntries: string;
    seconds: string;
}[]>;
export declare function insertEntry(db: Db, owner: Owner, id: string, input: EntryInput, now: string): Promise<{
    id: string;
    revision: number;
} | undefined>;
export declare function existingOrigin(db: Db, owner: Owner, id: string): Promise<{
    id: string;
    revision: number;
} | undefined>;
export declare function replaceEntry(db: Db, owner: Owner, id: string, input: EntryInput, revision: number): Promise<{
    id: string;
    revision: number;
} | undefined>;
export declare function deleteEntry(db: Db, owner: Owner, id: string, revision: number): Promise<{
    id: string;
    revision: number;
} | undefined>;
export declare function readProviders(db: Db, owner: Owner, targetId: string, after: string, limit: number): Promise<{
    provider: "epic" | "playstation" | "steam" | "xbox";
    sourceAccount: string;
    externalTitle: string;
    window: "lifetime" | "recent_two_weeks";
    observedAt: string;
    durationSeconds: number;
    id: string;
    targetId: string;
}[]>;
export declare function upsertProvider(db: Db, owner: Owner, id: string, input: ProviderInput): Promise<{
    id: string;
} | undefined>;
export declare function deleteProvider(db: Db, owner: Owner, id: string): Promise<{
    id: string;
} | undefined>;
export {};

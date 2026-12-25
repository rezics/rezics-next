import type { KeyRing } from './seal.ts';
export type RecordAudience = 'public' | 'private';
export type RecordSelection = {
    audience?: RecordAudience;
    cursor?: string;
};
export declare const RECORD_WINDOW = 20;
type Anchor = {
    savedAt: string;
    id: string;
};
/** Bind the private management view separately even when an owner visits their own public page.
 * The sealed seek may reference a withheld source, so never expose a plain timestamp or ID. */
export declare function recordWindow<Row extends Anchor>(tokens: KeyRing, now: Date, route: string, viewer: string | null, accountId: string, input: RecordSelection, epoch: number, load: (after: Anchor | null) => Promise<Row[]>): Promise<{
    page: Row[];
    next: string | null;
    refresh: () => Promise<Row[]>;
}>;
export {};

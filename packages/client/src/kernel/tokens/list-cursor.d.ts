import { type CursorResult } from './cursor.ts';
import type { KeyRing } from './seal.ts';
export type ListCursorBinding = {
    /** The list's identity: its method and path template ('GET /v1/agent-pages') or a feed's fixed name. */
    route: string;
    /** The acting account's id, or null for an anonymous viewer. */
    viewer: string | null;
    /** Every query parameter that shapes the list (filters, sort, page size), canonicalized by sorted key. */
    query: Readonly<Record<string, string | number | boolean | null>>;
};
export type ListCursorPosition = {
    epoch: number;
    after: readonly (string | number)[];
};
export type ListCursorResult = CursorResult;
export type ListCursorProfile = 'default' | 'search';
export declare const LIST_CURSOR_BOUNDS: Readonly<{
    default: Readonly<{
        maxAfterKeys: 8;
        maxKeyBytes: 256;
        maxAfterBytes: 2048;
        maxPlaintextBytes: 3038;
        maxTokenLength: 4096;
    }>;
    search: Readonly<{
        maxAfterKeys: 8;
        maxKeyBytes: 2560;
        maxAfterBytes: 3072;
        maxPlaintextBytes: 3584;
        maxTokenLength: 4864;
    }>;
}>;
export declare function encodeListCursor(ring: KeyRing, binding: ListCursorBinding, position: ListCursorPosition, now: Date, options?: {
    profile?: ListCursorProfile;
}): Promise<string>;
export declare function decodeListCursor(ring: KeyRing, binding: ListCursorBinding, token: string, now: Date, options?: {
    profile?: ListCursorProfile;
}): Promise<ListCursorResult>;

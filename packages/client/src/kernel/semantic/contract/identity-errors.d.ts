import type { LibraryDirectoryTicketTurn } from './identity-epoch-ports.ts';
/** Shared identity failure without importing the store/closure/bootstrap cycle.
 * The store re-exports this exact class, preserving every caller's instanceof.
 */
export declare class IdentityEpochStoreError extends Error {
    readonly code: string;
    constructor(code: string, detail: string);
}
/** A native Library turn committed work without completing the fixed participant. */
export declare class LibraryIdentityWorkAdvanced extends IdentityEpochStoreError {
    constructor(detail: string);
}
/** The fixed Library participant still needs committed foreign Follow coverage. */
export declare class LibraryIdentityWorkPending extends IdentityEpochStoreError {
    constructor(detail: string);
}
/** A native Library directory page was selected before the receiving turn. */
export declare class LibraryDirectoryTicketContinuation extends IdentityEpochStoreError {
    readonly ticket: LibraryDirectoryTicketTurn;
    constructor(ticket: LibraryDirectoryTicketTurn);
}

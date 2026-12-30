import type { LibraryDirectoryTicketTurn } from './identity-epoch-ports.ts';

export class NoActiveDefinitionReleaseError extends Error {
  constructor() {
    super('Global definition release is not active');
  }
}

/** Shared identity failure without importing the store/closure/bootstrap cycle.
 * The store re-exports this exact class, preserving every caller's instanceof.
 */
export class IdentityEpochStoreError extends Error {
  constructor(
    public readonly code: string,
    detail: string,
  ) {
    super(detail);
  }
}

/** A native Library turn committed work without completing the fixed participant. */
export class LibraryIdentityWorkAdvanced extends IdentityEpochStoreError {
  constructor(detail: string) {
    super('identity_epoch_unavailable', detail);
  }
}

/** The fixed Library participant still needs committed foreign Follow coverage. */
export class LibraryIdentityWorkPending extends IdentityEpochStoreError {
  constructor(detail: string) {
    super('identity_epoch_unavailable', detail);
  }
}

/** A native Library directory page was selected before the receiving turn. */
export class LibraryDirectoryTicketContinuation extends IdentityEpochStoreError {
  constructor(readonly ticket: LibraryDirectoryTicketTurn) {
    super('identity_epoch_unavailable', 'Library admitted directory ticket requires its own funded turn');
  }
}

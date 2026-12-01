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

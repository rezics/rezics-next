export interface ListingStamp {
  readonly partition: number;
  readonly epoch: number;
  readonly position: bigint;
}

/** Positions are local to an immutable source partition, never UUID/time ordered. */
export function compareListingStamp(a: ListingStamp, b: ListingStamp): -1 | 0 | 1 {
  if (a.partition !== b.partition) throw new Error('Cannot compare listing stamps from different source partitions');
  if (a.epoch !== b.epoch) return a.epoch < b.epoch ? -1 : 1;
  return a.position < b.position ? -1 : a.position > b.position ? 1 : 0;
}

export interface ListingKey {
  readonly subjectId: string;
  readonly collectionId: string;
}

/** Trusted, released source snapshot, not a request payload or disclosure authority. */
export interface ListingObservation extends ListingKey {
  readonly collectionRoute: number;
  readonly stamp: ListingStamp;
  readonly multiplicity: number;
  readonly currentlyPublic: boolean;
  readonly everPublic: boolean;
}

import type { BulkOperation } from './bulk-operation-recovery-native';
import type { CollectionDestination } from './collections/reader/collection-read';
import { collectionVisibilities, type CollectionVisibility } from './settings-contract';

export type BulkCollection = Readonly<Pick<CollectionDestination, 'id' | 'title' | 'visibility'>>;

export function hasAudience(value: unknown): value is CollectionVisibility {
  return collectionVisibilities.some((visibility) => visibility === value);
}

/** The authenticated re-read must still describe the destination that the viewer chose. */
export function sameDestination(selected: CollectionDestination, current: CollectionDestination | null) {
  return (
    !!selected.id &&
    !!current &&
    current.id === selected.id &&
    current.revision === selected.revision &&
    hasAudience(selected.visibility) &&
    current.visibility === selected.visibility
  );
}

export function matchesDestination(operation: BulkOperation, selected: BulkCollection) {
  return (
    !!selected.id &&
    operation.collectionId === selected.id &&
    hasAudience(selected.visibility) &&
    operation.destinationVisibility === selected.visibility
  );
}

export function usesCollection(operation: BulkOperation) {
  return operation.action === 'add_to_collection' || operation.action === 'remove_from_collection';
}

/** Recovery only has the original stored operation. Never infer its audience from the current Collection. */
export function hasOperationDestination(operation: BulkOperation) {
  if (!usesCollection(operation)) return true;
  return (
    typeof operation.collectionId === 'string' &&
    !!operation.collectionId.trim() &&
    hasAudience(operation.destinationVisibility)
  );
}

export function retainsOperationDestination(previous: BulkOperation, next: BulkOperation) {
  if (!usesCollection(previous)) return !usesCollection(next);
  return (
    next.action === previous.action &&
    hasOperationDestination(previous) &&
    next.collectionId === previous.collectionId &&
    next.destinationVisibility === previous.destinationVisibility
  );
}

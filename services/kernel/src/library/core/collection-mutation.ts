/** Mutation decisions contain no reads, clock, permission or transaction authority. */
import type { Collection, CollectionMetadataField, CollectionMetadataSnapshot } from '../contract/index.ts';
import { COLLECTION_METADATA_FIELDS } from '../contract/index.ts';

export function collectionMetadataChangedFields(
  before: CollectionMetadataSnapshot,
  after: CollectionMetadataSnapshot,
): CollectionMetadataField[] {
  return COLLECTION_METADATA_FIELDS.filter((field) =>
    field === 'capabilities'
      ? (before.capabilities ?? []).join() !== (after.capabilities ?? []).join()
      : before[field] !== after[field],
  );
}

export function collectionMetadataMutationPlan(before: Collection, after: Collection) {
  const wasListed = before.state === 'active' && before.visibility === 'public';
  const isListed = after.state === 'active' && after.visibility === 'public';
  return Object.freeze({
    retirePublication: before.membershipKind === 'dynamic' && before.visibility !== after.visibility,
    reducePublicSource: (wasListed && !isListed) || (before.visibility !== 'private' && after.visibility === 'private'),
    reread: before.membershipKind === 'dynamic',
  });
}

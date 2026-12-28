import type { RelationDirection, Release } from './portable.ts';

export const COLLECTION_TYPE = 'rezics:Collection';
export const COLLECTION_MEMBER = 'rezics:member';
export const COLLECTION_CAPABILITIES = ['playlist', 'album', 'series', 'reading', 'gallery'] as const;
export type CollectionCapability = (typeof COLLECTION_CAPABILITIES)[number];

// Return a canonical set for metadata comparison, review, history and idempotent replay.
export function parseCollectionCapabilities(value: unknown): CollectionCapability[] | null {
  if (!Array.isArray(value) || value.length > COLLECTION_CAPABILITIES.length) return null;
  const selected = COLLECTION_CAPABILITIES.filter((capability) => value.includes(capability));
  return selected.length === value.length ? selected : null;
}

/** The primary stream of a Subject. Direction is relative to the listed Subject. */
export type CollectionProfile = {
  property: string;
  direction: RelationDirection;
  capabilities: CollectionCapability[];
};

export function collectionProfile(release: Pick<Release, 'types'>, type: string): CollectionProfile | undefined {
  return Object.hasOwn(release.types, type) ? release.types[type]?.collection : undefined;
}

/** A secondary ordered stream can be selected explicitly without changing the primary one. */
export function isCollectionMembership(
  release: Pick<Release, 'types' | 'properties'>,
  type: string,
  property: string,
  direction: RelationDirection,
): boolean {
  const subject = Object.hasOwn(release.types, type) && release.types[type];
  if (!subject) return false;
  if (type === COLLECTION_TYPE || property === COLLECTION_MEMBER)
    return (
      type === COLLECTION_TYPE &&
      property === COLLECTION_MEMBER &&
      direction === 'forward' &&
      subject.collection?.property === property &&
      subject.collection.direction === direction
    );
  const field = Object.hasOwn(release.properties, property) && release.properties[property];
  if (
    !field ||
    field.datatype !== 'wikibase-item' ||
    field.relation?.group !== 'membership' ||
    field.relation.order !== 'position'
  )
    return false;
  if (direction === 'forward') return subject.properties.includes(property);
  if (direction !== 'inverse' || !field.relation.inverse || field.relation.inverse === 'none') return false;
  const bases = new Set([type, ...subject.bases]);
  return !!field.targets?.some((target) => bases.has(target));
}

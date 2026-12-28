/** Stable, owner-defined identity. An operation selects the families it admits. */
export type Resource<Family extends string = string> = Readonly<{ family: Family; id: string }>;

export const COLLECTION_TARGET_FAMILIES = ['subject', 'post', 'thread', 'realm', 'zone', 'conversation'] as const;
type Family = (typeof COLLECTION_TARGET_FAMILIES)[number];
export type LibraryCollectionTarget = Resource<'subject'> & { readonly subjectOwner: 'library' };
export type CollectionTarget = (Resource<Family> & { readonly subjectOwner?: never }) | LibraryCollectionTarget;
export type ResourceLocator = Resource | LibraryCollectionTarget;

/** The owner routes resolution and authorization. The Subject's Type comes from that owner. */
export function libraryCollectionTarget(id: string): LibraryCollectionTarget {
  return { family: 'subject', id, subjectOwner: 'library' };
}

export function isLibraryCollectionTarget(target: ResourceLocator | null | undefined): target is LibraryCollectionTarget {
  return target?.family === 'subject' && 'subjectOwner' in target && target.subjectOwner === 'library';
}

export function isCatalogueTarget(
  target: ResourceLocator | null | undefined,
): target is Resource<'subject'> & { readonly subjectOwner?: never } {
  return target?.family === 'subject' && (!('subjectOwner' in target) || target.subjectOwner === undefined);
}

/** Copy just the locator, omitting presentation data and query options. */
export function collectionTargetIdentity(target: CollectionTarget): CollectionTarget {
  return isLibraryCollectionTarget(target)
    ? libraryCollectionTarget(target.id)
    : { family: target.family, id: target.id };
}

/** The native owner key used by Library, Follow and Favorites storage. */
export function nativeTargetFamily(target: CollectionTarget): Family | 'collection' {
  return isLibraryCollectionTarget(target) ? 'collection' : target.family;
}

export function isCollectionTargetFamily(value: unknown): value is CollectionTarget['family'] {
  return COLLECTION_TARGET_FAMILIES.some((family) => family === value);
}

// A published Conversation has a public UUIDv4 locator. Its routed draft ID is private.
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-([478])[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
export function isCollectionTarget(value: unknown): value is CollectionTarget {
  if (!value || typeof value !== 'object' || !('family' in value) || !('id' in value)) return false;
  if (!isCollectionTargetFamily(value.family) || typeof value.id !== 'string') return false;
  if (
    'subjectOwner' in value &&
    value.subjectOwner !== undefined &&
    (value.family !== 'subject' || value.subjectOwner !== 'library')
  )
    return false;
  const version = uuid.exec(value.id)?.[1];
  return value.family === 'conversation' ? version === '4' : version === '7' || version === '8';
}

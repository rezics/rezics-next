/** Stable, owner-defined identity. An operation selects the families it admits. */
export type Resource<Family extends string = string> = Readonly<{ family: Family; id: string }>;

export const COLLECTION_TARGET_FAMILIES = [
  'subject',
  'post',
  'thread',
  'realm',
  'zone',
  'collection',
  'conversation',
] as const;
export type CollectionTarget = Resource<(typeof COLLECTION_TARGET_FAMILIES)[number]>;

export function isCollectionTargetFamily(value: unknown): value is CollectionTarget['family'] {
  return COLLECTION_TARGET_FAMILIES.some((family) => family === value);
}

// A published Conversation has a public UUIDv4 locator. Its routed draft ID is private.
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-([478])[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
export function isCollectionTarget(value: unknown): value is CollectionTarget {
  if (!value || typeof value !== 'object' || !('family' in value) || !('id' in value)) return false;
  if (!isCollectionTargetFamily(value.family) || typeof value.id !== 'string') return false;
  const version = uuid.exec(value.id)?.[1];
  return value.family === 'conversation' ? version === '4' : version === '7' || version === '8';
}

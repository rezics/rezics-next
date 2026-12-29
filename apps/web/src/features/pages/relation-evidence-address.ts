export type RelationEvidenceSlot = { property: string; target: string; key?: string };

export const relationEvidenceUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const propertyPattern = /^[A-Za-z][A-Za-z0-9_-]*:[A-Za-z0-9_.-]+$/;

/** Undefined denotes an absent slot. Null denotes an invalid or incomplete address. */
export function relationEvidenceSlot(
  property: unknown,
  target: unknown,
  key: unknown,
): RelationEvidenceSlot | null | undefined {
  if (property === undefined && target === undefined && key === undefined) return;
  if (
    typeof property !== 'string' ||
    property.length > 128 ||
    !propertyPattern.test(property) ||
    typeof target !== 'string' ||
    !relationEvidenceUuid.test(target) ||
    (key !== undefined && (typeof key !== 'string' || !relationEvidenceUuid.test(key)))
  )
    return null;
  return { property, target, ...(typeof key === 'string' ? { key } : {}) };
}

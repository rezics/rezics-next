import { readNativeSpoilerLevel } from '@rezics/filter';

export const BOOK_TOPIC_PROPERTIES = ['schema:keywords', 'schema:genre'] as const;
/** One locator per property from at most four disclosed Books, with no refill. */
export const BOOK_TOPIC_SAMPLE_SIZE = 4;
/** One Search batch fits up to 20 Books or Editions and 60 distinct public targets. */
export const BOOK_CARD_WINDOW = 20;
const topicQualifiers = ['rezics:sourceTagWeight', 'rezics:sourceTagWeightMetric'];

const object = (value: unknown): value is Record<string, unknown> =>
  value !== null && typeof value === 'object' && !Array.isArray(value);

/** Source has already canonicalized the level. Native statements still carry a quantity. */
export function disclosedBookQualifier(
  property: unknown,
  value: string | Record<string, unknown>,
  allowed: readonly string[] = topicQualifiers,
): boolean {
  if (property === 'rezics:spoilerLevel')
    return (typeof value === 'string' ? value : readNativeSpoilerLevel(value.content)) === '0';
  return typeof property === 'string' && allowed.includes(property);
}

/** The native body stores bare property IDs. Only the statement that supplies the target can authorize it. */
export function disclosedBookLink(
  body: unknown,
  target: string,
  qualifiers: readonly string[] = topicQualifiers,
): boolean {
  if (
    !object(body) ||
    !object(body.value) ||
    body.value.type !== 'value' ||
    body.value.content !== target ||
    !Array.isArray(body.qualifiers)
  )
    return false;
  return body.qualifiers.every((qualifier) => {
    if (!object(qualifier) || !object(qualifier.value) || qualifier.value.type !== 'value') return false;
    return disclosedBookQualifier(qualifier.property, qualifier.value, qualifiers);
  });
}

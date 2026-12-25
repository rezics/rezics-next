import { createServerFn } from '@tanstack/react-start';
import { getRequest } from '@tanstack/react-start/server';
import { conditionConceptProperty, conditionConceptTypeIds } from '../search/condition-concept-model';
import { readRelease } from '../subject/definitions';

const classifications = ['schema:keywords', 'schema:genre'] as const;
export type InterestProperty = (typeof classifications)[number];

/** Public definitions only. Search and scheme membership use the visitor's existing suggestion route. */
export const readInterestScope = createServerFn({ method: 'GET' }).handler(async () => {
  const signal = getRequest().signal;
  signal.throwIfAborted();
  const release = await readRelease();
  signal.throwIfAborted();
  const types = conditionConceptTypeIds(release);
  const book = release.types['schema:Book'];
  const properties = classifications.filter(
    (property) => book?.properties?.includes(property) && conditionConceptProperty(release.properties[property]),
  );
  if (!release.digest || !types.length || !properties.length) return null;
  return { digest: release.digest, types, properties };
});

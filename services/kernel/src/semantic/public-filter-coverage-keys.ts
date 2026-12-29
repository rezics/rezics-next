import { routeOf } from '../route/contract.ts';
import type { PublicFilterDependencyKey } from './public-filter-source-contract.ts';

/** Internal domain key. It cannot be a public property, inferred hit or caller filter key. */
export const PUBLIC_FILTER_ACCOUNT_DOMAIN = '["domain","accounts"]';

// These cannot collide with any compiler input. Keys preserve identity rather than a
// growing home-level union, a hash of an input, or a list of matching subjects.
export const PUBLIC_FILTER_SUBJECT_SCOPE = JSON.stringify(['scope', 'subject']);
export const PUBLIC_FILTER_UNRESOLVED_SCOPE = JSON.stringify(['scope', 'unresolved']);
export const CATALOGUE_TEXT_SCOPE = JSON.stringify(['scope', 'catalogue-text']);
export const PUBLIC_FILTER_CATALOGUE_TEXT_KEYS = Object.freeze(
  (
    [
      { kind: 'field', field: 'aliases' },
      { kind: 'field', field: 'descriptions' },
      { kind: 'field', field: 'labels' },
      { kind: 'order', order: 'name' },
      { kind: 'order', order: 'relevance' },
    ] satisfies PublicFilterDependencyKey[]
  ).map(localCoverageKey),
);

export function publicFilterCoverageKey(key: PublicFilterDependencyKey): string {
  if (key.kind !== 'realm') return localCoverageKey(key);
  const route = routeOf(key.realm);
  if (route === null) throw new TypeError('A Realm dependency requires its native UUID');
  return JSON.stringify(['authority', 'realm', route, key.realm]);
}

function localCoverageKey(key: Exclude<PublicFilterDependencyKey, { kind: 'realm' }>): string {
  switch (key.kind) {
    case 'property':
      return JSON.stringify(['property', key.property]);
    case 'type':
      return JSON.stringify(['type']);
    case 'order':
      return JSON.stringify(['order', key.order]);
    case 'field':
      return JSON.stringify(['field', key.field]);
    case 'function':
      return JSON.stringify(['function', key.input]);
  }
}

/** Full compiler closure, including explicit whole-subject and unresolved scopes. */
export function publicFilterCoverageKeys(
  keys: readonly PublicFilterDependencyKey[],
  catalogue = false,
): readonly string[] {
  return [
    ...new Set([
      PUBLIC_FILTER_SUBJECT_SCOPE,
      PUBLIC_FILTER_UNRESOLVED_SCOPE,
      ...(catalogue ? [CATALOGUE_TEXT_SCOPE] : []),
      ...keys.map(publicFilterCoverageKey),
    ]),
  ].sort();
}

// Reserve the bounded property checks before dispatch, even when a published key
// already covers the request. One store, restore, authority and placement
// lookup plus two indexed exclusions for each of at most eight properties.
export const CATALOGUE_PROPERTY_PROOF_POINTS = 4 + 2 * 8;
export function cataloguePropertyProofPoints(keys: readonly PublicFilterDependencyKey[]): number {
  const count = keys.filter((key) => key.kind === 'property').length;
  return count ? Math.min(CATALOGUE_PROPERTY_PROOF_POINTS, 4 + 2 * count) : 0;
}

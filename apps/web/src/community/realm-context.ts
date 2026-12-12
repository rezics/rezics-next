import * as v from 'valibot';
import type { RealmHome } from './realm-page-model';

const contextId = v.pipe(v.string(), v.uuid());

/** An explicit Context enables catalogue entry. Only null denotes an unconfigured Realm. */
export function isRealmContextId(value: unknown): value is string {
  return v.is(contextId, value);
}

export function hasRealmCatalogue(realm: RealmHome): boolean {
  return realm.continuity?.realmId === realm.id && isRealmContextId(realm.continuity.contextId);
}

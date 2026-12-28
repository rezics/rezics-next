import { identityPeers, shortenIdentifier } from '@rezics/ui/short-identifier';
import { m } from '../paraglide/messages.js';
import type { Locale } from '../paraglide/runtime.js';

/** A label for comparison only. Links and publication commands always use the Realm ID. */
export function realmReference(id: string, address?: string | null, locale?: Locale): string {
  return address ? `r/${address}` : m.realm_place_id({ id }, locale ? { locale } : undefined);
}

/** Compare only the destinations disclosed together on the current page. */
export function realmChoiceReferences(
  realms: readonly { realmId: string; name: string; address?: string | null | undefined }[],
  locale?: Locale,
) {
  const matchingNames = identityPeers(
    realms,
    (realm) => realm.realmId,
    (realm) => [realm.name],
  );
  // With matching ends a lone differing digit is hard to locate on the destination's full ID.
  const matchingFragments = identityPeers(
    realms.filter((realm) => !realm.address && matchingNames.has(realm.realmId)),
    (realm) => realm.realmId,
    (realm) => [realm.name, shortenIdentifier(realm.realmId)],
  );
  const references = new Map<string, string>();
  for (const realm of realms) {
    if (!realm.address && !matchingNames.has(realm.realmId)) continue;
    const id = matchingFragments.has(realm.realmId) ? realm.realmId : shortenIdentifier(realm.realmId);
    references.set(realm.realmId, realmReference(id, realm.address, locale));
  }
  return references;
}

/** Build a local Realm home link from its admitted identity and any current address. */
export function realmHomePath(realmId: string, address: string | null = null): `/${string}` {
  return address ? `/realms/by-address/${encodeURIComponent(address)}` : `/realms/${encodeURIComponent(realmId)}`;
}

export const realmRulesAnchor = 'realm-rules';

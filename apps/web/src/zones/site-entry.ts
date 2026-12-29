import type { ZonePageRequest } from './appearance';
import { isZoneSubjectId } from './destinations';
import type { ReceivedZonePage } from './receive';

/** Fixed application entrances in guest order. Other authored sites enter by their ordinary Zone ID. */
const siteZoneEntries = [
  { key: 'zones', binding: 'ZONES_DIRECTORY_ZONE_ID', path: '/zones', home: 'zones', guest: true },
  { key: 'realms', binding: 'REALMS_DIRECTORY_ZONE_ID', path: '/realms/directory', home: 'realms', guest: true },
  { key: 'books', binding: 'BOOKS_ZONE_ID', path: '/books', home: 'authored', guest: true },
  { key: 'assets', binding: 'ASSETS_ZONE_ID', path: '/assets', home: 'authored', guest: 'configured' },
  { key: 'catalogue', binding: 'CATALOGUE_ZONE_ID', path: '/discover', home: 'catalogue', guest: false },
] as const;

type SiteZoneEntry = (typeof siteZoneEntries)[number];
export type SiteZoneKey = SiteZoneEntry['key'];
export type SiteZoneEnvironment = Partial<Record<SiteZoneEntry['binding'] | 'GUEST_SIDEBAR_ZONE_IDS', unknown>>;
type GuestEntry = Extract<SiteZoneEntry, { guest: true }>;
const guestLimit = 12;
type DefaultOrUnavailable = { kind: 'builtin' } | { kind: 'unavailable' };
type SiteZoneBinding = DefaultOrUnavailable | { kind: 'configured'; id: string };
export type SiteZone = DefaultOrUnavailable | { kind: 'zone'; id: string };

export function siteZoneKey(value: unknown): SiteZoneKey {
  const entry = siteZoneEntries.find(({ key }) => key === value);
  if (!entry) throw new TypeError('Unknown Zone entrance');
  return entry.key;
}

function configuredZoneId(value: unknown): string | undefined {
  if (typeof value !== 'string' || value.length !== 36) return;
  const id = value.toLowerCase();
  return isZoneSubjectId(id) ? id : undefined;
}

/** Retain conflicting identities so a collision cannot reappear through the guest list. */
export function siteZoneBindings(environment: SiteZoneEnvironment) {
  const byId = new Map<string, SiteZoneEntry | null>();
  const targets = new Map<SiteZoneKey, SiteZoneBinding>();
  for (const entry of siteZoneEntries) {
    const value = environment[entry.binding];
    if (value === undefined) {
      targets.set(entry.key, { kind: 'builtin' });
      continue;
    }
    const id = configuredZoneId(value);
    if (id && !byId.has(id)) {
      byId.set(id, entry);
      targets.set(entry.key, { kind: 'configured', id });
      continue;
    }
    if (id) {
      const other = byId.get(id);
      if (other) targets.set(other.key, { kind: 'unavailable' });
      byId.set(id, null);
    }
    targets.set(entry.key, { kind: 'unavailable' });
  }
  const guest: (GuestEntry | string)[] = [];
  for (const entry of siteZoneEntries) {
    if (!entry.guest) continue;
    const target = targets.get(entry.key);
    if (target?.kind === 'builtin' && entry.guest === true) guest.push(entry);
    if (target?.kind === 'configured') guest.push(target.id);
  }
  const extras = environment.GUEST_SIDEBAR_ZONE_IDS;
  if (typeof extras === 'string' && extras.length <= 4096) {
    for (const raw of extras.split(',')) {
      if (guest.length >= guestLimit) break;
      const id = configuredZoneId(raw.trim());
      if (!id || byId.get(id) === null || guest.includes(id)) continue;
      guest.push(id);
    }
  }
  function home(id: string) {
    return byId.get(id)?.home ?? (guest.includes(id) ? 'authored' : undefined);
  }
  return { home, guest, targets };
}

/** Metadata permits a link. Only the current native read can admit a site's Home presentation. */
export function admittedSiteHome(
  environment: SiteZoneEnvironment,
  input: { id: string; target: ZonePageRequest['target'] },
  page: ReceivedZonePage,
): SiteZoneEntry['home'] | undefined {
  if (
    !('route' in input.target) ||
    input.target.route !== '' ||
    page.zone.id !== input.id ||
    page.zone.visibility !== 'public' ||
    page.template.scope !== 'route' ||
    page.template.key !== '' ||
    page.alias !== undefined ||
    page.subject !== undefined ||
    !page.zone.navigation.some(({ route }) => route === '')
  )
    return;
  return siteZoneBindings(environment).home(input.id);
}

import type { KernelClient } from '@rezics/client';
import { pickZoneName } from '@rezics/composition';
import { m } from '../paraglide/messages.js';
import type { locales } from '../paraglide/runtime.js';
import { configuredDirectoryZoneId, type DirectoryZoneEnvironment } from '../zones/directory/role';
import { zoneImageSrc } from '../zones/appearance';
import { readCurrentPublicZone } from '../zones/public-zone-read';
import { shellZonePath, type ShellCommunity } from './community-navigation';

const zoneId = /^[0-9a-f]{8}-[0-9a-f]{4}-[78][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const guestZoneLimit = 12;

type Environment = DirectoryZoneEnvironment & { GUEST_SIDEBAR_ZONE_IDS?: unknown };
type Locale = (typeof locales)[number];

/** Visitors get a site-selected Source list. An unpublished binding never substitutes another Zone. */
export async function siteZoneShortcuts(client: KernelClient, env: Environment, locale: Locale, signal?: AbortSignal) {
  const roles = [
    ['zones', env.ZONES_DIRECTORY_ZONE_ID, '/zones', m.discover_zone_directory({}, { locale })],
    ['realms', env.REALMS_DIRECTORY_ZONE_ID, '/realms/directory', m.discover_realm_directory({}, { locale })],
    ['books', env.BOOKS_ZONE_ID, '/books', m.rw_home_books({}, { locale })],
  ] as const;
  const home = roles.flatMap(([role, value, path, title]): ShellCommunity[] => {
    if (value === undefined) return [{ kind: 'zone', id: role, title, path }];
    const id = configuredDirectoryZoneId(env, role);
    return id ? [{ kind: 'zone', id, title, path: shellZonePath(id) }] : [];
  });
  const ids = new Set(home.map(({ id }) => id));
  const extras = guestSidebarZoneIds(env.GUEST_SIDEBAR_ZONE_IDS)
    .filter((id) => !ids.has(id))
    .slice(0, guestZoneLimit - home.length);
  const selected = [...home.filter((item) => zoneId.test(item.id)).map(({ id }) => id), ...extras];
  const admitted = await loadShellGuestZones(client, selected, locale, signal);
  const byId = new Map(admitted.map((item) => [item.id, item]));
  return [
    ...home.flatMap((item) => (zoneId.test(item.id) ? (byId.get(item.id) ?? []) : item)),
    ...admitted.filter((item) => !ids.has(item.id)),
  ];
}

export function guestSidebarZoneIds(value: unknown): string[] {
  if (typeof value !== 'string' || value.length > 4096) return [];
  const ids = new Set<string>();
  for (const configured of value.split(',')) {
    const id = configured.trim().toLowerCase();
    if (!zoneId.test(id)) continue;
    ids.add(id);
    if (ids.size === guestZoneLimit) break;
  }
  return [...ids];
}

/** Read the configured Zone homes anonymously. A withheld record contributes no sidebar row. */
export async function loadShellGuestZones(
  client: KernelClient,
  ids: readonly string[],
  locale: string,
  signal?: AbortSignal,
): Promise<ShellCommunity[]> {
  const rows = await Promise.all(
    ids.map(async (id): Promise<ShellCommunity | undefined> => {
      const zone = await readCurrentPublicZone(client, id, signal);
      if (!zone) return;
      const name = pickZoneName(zone, locale);
      if (!name.text) return;
      return {
        id: zone.id,
        kind: 'zone',
        title: name.text,
        ...(name.lang ? { titleLanguage: name.lang } : {}),
        ...(zone.avatar ? { avatar: zoneImageSrc(zone.avatar) } : {}),
        path: shellZonePath(zone.id),
      };
    }),
  );
  signal?.throwIfAborted();
  return rows.filter((row) => row !== undefined);
}

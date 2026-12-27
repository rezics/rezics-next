import type { KernelClient } from '@rezics/client';
import { pickZoneName } from '@rezics/composition';
import { m } from '../paraglide/messages.js';
import type { locales } from '../paraglide/runtime.js';
import { siteZoneBindings, type SiteZoneEnvironment } from '../zones/site-entry';
import { zoneImageSrc } from '../zones/appearance';
import { readPublicZoneHome } from '../zones/public-zone-read';
import { shellZonePath, type ShellCommunity } from './community-navigation';

type Locale = (typeof locales)[number];

const guestTitles = {
  zones: m.discover_zone_directory,
  realms: m.discover_realm_directory,
  books: m.rw_home_books,
};

/** Guests see the declared shortcuts followed by independently configured authored homes. */
export async function siteZoneShortcuts(
  client: KernelClient,
  env: SiteZoneEnvironment,
  locale: Locale,
  signal?: AbortSignal,
) {
  const { guest } = siteZoneBindings(env);
  const ids = guest.filter((item) => typeof item === 'string');
  const admitted = await loadShellGuestZones(client, ids, locale, signal);
  const rows = new Map(admitted.map((row) => [row.id, row]));
  return guest.flatMap((item): ShellCommunity[] => {
    if (typeof item === 'string') {
      const row = rows.get(item);
      return row ? [row] : [];
    }
    return [{ kind: 'zone', id: item.key, title: guestTitles[item.key]({}, { locale }), path: item.path }];
  });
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
      const zone = await readPublicZoneHome(client, id, signal);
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

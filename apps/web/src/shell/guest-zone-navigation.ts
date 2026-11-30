import type { KernelClient } from '@rezics/client';
import { pickZoneName } from '@rezics/composition';
import { zoneImageSrc } from '../zones/appearance';
import { readCurrentPublicZone } from '../zones/public-zone-read';
import { shellZonePath, type ShellCommunity } from './community-navigation';

const zoneId = /^[0-9a-f]{8}-[0-9a-f]{4}-[78][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const guestZoneLimit = 12;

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

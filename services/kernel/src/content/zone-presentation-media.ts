import type { ZoneConfiguration, ZoneImage, ZoneImagePurpose } from '@rezics/composition';
import type { Pool } from 'pg';
import { GrantDeniedError } from '../access/contract/index.ts';
import { authoritativeTimeValue, currentCommand, type CommandTransaction } from '../command/command.ts';
import { ProblemError } from '../http/problem-error.ts';
import { routeOf } from '../route/route.ts';
import type { Access, AccessCheck, AccessClient, Actor } from '../request/access.ts';
import claim from './claim-zone-presentation-media.sql';
import read from './zone-presentation-media.sql';

export const zoneImageSlots = [
  { field: 'avatarMediaId', slot: 'avatar', purpose: 'zone-avatar', width: 128 },
  { field: 'headerArtworkMediaId', slot: 'headerArtwork', purpose: 'zone-header-artwork', width: 640 },
] as const;

type Field = (typeof zoneImageSlots)[number]['field'];
type ConfiguredImages = Pick<ZoneConfiguration, Field>;
type PresentedImages = Partial<Record<(typeof zoneImageSlots)[number]['slot'], ZoneImage>>;

export type ZoneImageAccess = {
  writable(client: AccessClient, resource: { route: number; id: string }): Promise<boolean>;
  prepareRead(
    context: { pool: Pool; access: Access; deadline: number },
    actor: Actor,
    zone: { route: number; id: string },
    mediaId: string,
    purpose: ZoneImagePurpose,
  ): Promise<AccessCheck>;
};

export async function claimZonePresentationMedia(
  tx: CommandTransaction,
  zone: { route: number; id: string },
  current: ConfiguredImages,
  next: ConfiguredImages,
): Promise<void> {
  const slots = zoneImageSlots.flatMap(({ field, purpose }) => {
    const id = next[field];
    return id && id !== current[field] ? [{ id, purpose }] : [];
  });
  if (!slots.length) return;
  const command = currentCommand(tx);
  if (
    command.authorization?.mode !== 'execute' ||
    command.authorization.action !== 'zone:configure' ||
    command.authorization.resource.id !== zone.id ||
    command.authorization.resource.route !== zone.route
  )
    throw new GrantDeniedError();
  for (const { id, purpose } of slots.sort((a, b) => a.id.localeCompare(b.id))) {
    if (
      routeOf(id) !== zone.route ||
      !(await claim.run(tx, {
        route: zone.route,
        zone_id: zone.id,
        media_id: id,
        purpose,
        at: authoritativeTimeValue(command.time),
      }))
    )
      throw new ProblemError('conflict');
  }
}

function displayVariant(value: unknown, preference: number): Omit<ZoneImage, 'id'> | undefined {
  if (!Array.isArray(value)) return;
  const variants = value
    .filter(
      (item): item is Omit<ZoneImage, 'id'> =>
        !!item &&
        (item.format === 'webp' || item.format === 'avif') &&
        Number.isSafeInteger(item.width) &&
        item.width > 0 &&
        item.width <= 2560 &&
        Number.isSafeInteger(item.height) &&
        item.height > 0 &&
        item.height <= 8192,
    )
    .sort((a, b) => a.width - b.width);
  const preferred = variants.filter(({ format }) => format === 'webp');
  const usable = preferred.length ? preferred : variants;
  const image = usable.find(({ width }) => width >= preference) ?? usable.at(-1);
  if (image) return { format: image.format, width: image.width, height: image.height };
}

export async function readZonePresentationMedia(
  client: AccessClient,
  zone: { route: number; id: string },
  configuration: ConfiguredImages,
): Promise<PresentedImages> {
  const mediaIds = zoneImageSlots.flatMap(({ field }) => {
    const id = configuration[field];
    return id && routeOf(id) === zone.route ? [id] : [];
  });
  if (!mediaIds.length) return {};
  const rows = await read.run(client, { route: zone.route, zone_id: zone.id, media_ids: mediaIds });
  const images: PresentedImages = {};
  for (const { field, slot, purpose, width } of zoneImageSlots) {
    const row = rows.find((item) => item.media_id === configuration[field] && item.purpose === purpose);
    if (!row) continue;
    const variant = displayVariant(JSON.parse(row.variants_json), width);
    if (variant) images[slot] = { id: row.media_id, ...variant };
  }
  return images;
}

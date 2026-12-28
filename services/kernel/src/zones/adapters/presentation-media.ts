import type { ZoneConfiguration, ZoneImage, ZoneImagePurpose } from '@rezics/composition';
import type { CommandTransaction } from '../../command/command.ts';
import { zoneReadEligibility, zoneReadable, zoneWithheld } from '../eligibility.ts';
import { readZoneHead, zoneOwnerIsActive, type ZoneHead } from '../resource-store.ts';
import {
  zoneResourceAccess,
  type ZoneAccessBudget,
  type ZoneAccessCheck,
  type ZoneAccessHandle,
  type ZoneActor,
  type ZoneQueryClient,
  type ZoneResourceRef,
} from '../resource-access-port.ts';

type Images = Pick<ZoneConfiguration, 'avatarMediaId' | 'headerArtworkMediaId'>;
export type ZonePresentationMediaPort = Readonly<{
  zoneImageSlots: readonly { field: keyof Images; purpose: ZoneImagePurpose }[];
  claimZonePresentationMedia(
    tx: CommandTransaction,
    zone: ZoneResourceRef,
    current: Images,
    next: Images,
  ): Promise<void>;
  readZonePresentationMedia(
    client: ZoneQueryClient,
    zone: ZoneResourceRef,
    configuration: Images,
  ): Promise<Partial<Record<'avatar' | 'headerArtwork', ZoneImage>>>;
}>;

let bound: ZonePresentationMediaPort | undefined;

export function bindZonePresentationMedia(port: ZonePresentationMediaPort): void {
  bound = port;
}

export function zonePresentationMedia(): ZonePresentationMediaPort {
  if (!bound) throw new TypeError('Zone presentation media is not composed');
  return bound;
}

export function zoneImages(client: ZoneQueryClient, row: ZoneHead) {
  const { zoneImageSlots, readZonePresentationMedia } = zonePresentationMedia();
  const configuration = Object.fromEntries(
    zoneImageSlots.flatMap(({ field }) => {
      const id = row.configuration?.[field];
      return id && !zoneWithheld(row, `/${field}`) ? [[field, id]] : [];
    }),
  );
  return readZonePresentationMedia(client, row, configuration);
}

export const zoneImageAccess = {
  async writable(client: ZoneQueryClient, zone: ZoneResourceRef) {
    const head = await readZoneHead(client, zone.route, zone.id);
    return !!head && zoneReadable(head) && !head.writeFenced && (await zoneOwnerIsActive(client, head));
  },
  async prepareRead(
    context: ZoneAccessBudget & { access: ZoneAccessHandle },
    actor: ZoneActor,
    zone: ZoneResourceRef,
    mediaId: string,
    purpose: ZoneImagePurpose,
  ): Promise<ZoneAccessCheck> {
    const check = await zoneResourceAccess().checkAction(
      context.access,
      actor,
      'zone:read',
      { ...zone, eligibility: zoneReadEligibility(zone) },
      context,
    );
    const field = zonePresentationMedia().zoneImageSlots.find((slot) => slot.purpose === purpose)!.field;
    return async (client, time) => {
      const head = await readZoneHead(client, zone.route, zone.id);
      return (
        !!head &&
        zoneReadable(head) &&
        head.configuration?.[field] === mediaId &&
        !zoneWithheld(head, `/${field}`) &&
        (await zoneOwnerIsActive(client, head)) &&
        (await check(client, time))
      );
    };
  },
};

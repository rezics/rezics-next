import type { ZoneConfiguration, ZoneImage, ZoneImagePurpose } from '@rezics/composition';
import type { CommandTransaction } from '../../command/command.ts';
import { zoneImageSlots } from '../../content/contract/zone-image-slots.ts';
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

export function zoneImages(media: ZonePresentationMediaPort, client: ZoneQueryClient, row: ZoneHead) {
  const configuration = Object.fromEntries(
    zoneImageSlots.flatMap(({ field }) => {
      const id = row.configuration?.[field];
      return id && !zoneWithheld(row, `/${field}`) ? [[field, id]] : [];
    }),
  );
  return media.readZonePresentationMedia(client, row, configuration);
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
    const field = zoneImageSlots.find((slot) => slot.purpose === purpose)!.field;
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

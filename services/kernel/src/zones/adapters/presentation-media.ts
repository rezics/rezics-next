import {
  readZonePresentationMedia,
  zoneImageSlots,
  type ZoneImageAccess,
} from '../../content/zone-presentation-media.ts';
import { zoneReadEligibility, zoneReadable, zoneWithheld } from '../eligibility.ts';
import { readZoneHead, zoneOwnerIsActive, type ZoneHead } from '../resource-store.ts';
import { zoneResourceAccess, type ZoneQueryClient } from '../resource-access-port.ts';

export { claimZonePresentationMedia } from '../../content/zone-presentation-media.ts';

export function zoneImages(client: ZoneQueryClient, row: ZoneHead) {
  const configuration = Object.fromEntries(
    zoneImageSlots.flatMap(({ field }) => {
      const id = row.configuration?.[field];
      return id && !zoneWithheld(row, `/${field}`) ? [[field, id]] : [];
    }),
  );
  return readZonePresentationMedia(client, row, configuration);
}

export const zoneImageAccess: ZoneImageAccess = {
  async writable(client, zone) {
    const head = await readZoneHead(client, zone.route, zone.id);
    return !!head && zoneReadable(head) && !head.writeFenced && (await zoneOwnerIsActive(client, head));
  },
  async prepareRead(context, actor, zone, mediaId, purpose) {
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

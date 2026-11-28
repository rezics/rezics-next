import { zoneResourceAccess } from './resource-access-port.ts';
import { readZoneHead, zoneOwnerIsActive } from './resource-store.ts';

import { zoneReadable } from './resource-projection.ts';

export { zoneReadable, zoneWithheld } from './resource-projection.ts';

/** Prepare outside checkout; current head and public floor are verified on the reader's RR client at native T. */
export function zoneReadEligibility(resource: { route: number; id: string }) {
  return zoneResourceAccess().createPublicEligibility({
    resource,
    action: 'zone:read',
    async prepare({ pool }) {
      const head = await readZoneHead(pool, resource.route, resource.id);
      return { revision: head?.revision ?? null };
    },
    async verify({ client, evidence }) {
      const head = await readZoneHead(client, resource.route, resource.id);
      return (
        head !== null &&
        head.revision === evidence.revision &&
        zoneReadable(head) &&
        head.visibility !== 'private' &&
        (await zoneOwnerIsActive(client, head))
      );
    },
  });
}

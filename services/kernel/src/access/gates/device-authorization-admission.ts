import type { TrustedAccessPorts } from '@rezics/auth-contract';
import type { Pool } from 'pg';
import { readPartition } from '../../partition/partition.ts';
import { partitionOf, routeOf } from '../../route/route.ts';
import { readAccount } from '../account-data.ts';
import { withManagementReadSnapshot } from '../management-read-connection.ts';
import { CommandUnavailableError } from '../unavailable.ts';
import { DEVICE_AUTHORIZATION_GATE, GLOBAL_CONTEXT, readExplicitExposureGrant } from './catalogue.ts';

export function createDeviceAuthorizationAdmission(
  pool: Pool,
): NonNullable<TrustedAccessPorts['canUseDeviceAuthorization']> {
  return async ({ accountId, authnEpoch, deadline }) => {
    const route = routeOf(accountId);
    if (route === null || !Number.isSafeInteger(authnEpoch) || authnEpoch < 1) return false;
    return withManagementReadSnapshot(pool, deadline, async (client) => {
      // Read both native anchors in one snapshot. A former home cannot supply admission.
      for (const home of new Set([partitionOf(GLOBAL_CONTEXT.route), partitionOf(route)])) {
        const partition = await readPartition(client, home);
        if (!partition) throw new CommandUnavailableError('overloaded', home);
        if (partition.writeState === 'moved') throw new CommandUnavailableError('moved', home, partition.movedTo);
      }
      const account = await readAccount(client, route, accountId);
      if (
        !account ||
        account.kind !== 'actor' ||
        account.state !== 'active' ||
        account.operatorAccountId !== null ||
        account.fenced ||
        account.minimumAuthnEpoch !== BigInt(authnEpoch)
      )
        return false;
      return readExplicitExposureGrant(client, DEVICE_AUTHORIZATION_GATE, accountId);
    });
  };
}

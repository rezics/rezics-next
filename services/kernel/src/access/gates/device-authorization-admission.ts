import { PERSONAL_AGENT_CLIENT_ID, isDeviceClientId, type TrustedAccessPorts } from '@rezics/auth-contract';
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
  return async ({ clientId, accountId, authnEpoch, deadline }) => {
    if (!isDeviceClientId(clientId)) return false;
    const route = routeOf(accountId);
    if (route === null || !Number.isSafeInteger(authnEpoch) || authnEpoch < 1) return false;
    return withManagementReadSnapshot(pool, deadline, async (client) => {
      // Library also needs the independent grant on Global. Both clients require a live human.
      const homes = new Set([partitionOf(route)]);
      if (clientId !== PERSONAL_AGENT_CLIENT_ID) homes.add(partitionOf(GLOBAL_CONTEXT.route));
      for (const home of homes) {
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
      return (
        clientId === PERSONAL_AGENT_CLIENT_ID || readExplicitExposureGrant(client, DEVICE_AUTHORIZATION_GATE, accountId)
      );
    });
  };
}

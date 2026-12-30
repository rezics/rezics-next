import { createHash } from 'node:crypto';
import { VAULT_GATE_ACTION } from '@rezics/access';
import type { Pool } from 'pg';
import { systemClock } from '../../clock.ts';
import type { AccessClient } from '../../request/access.ts';
import { partitionOf, routeOf } from '../../route/route.ts';
import { readAccountCommandState } from '../account-data.ts';
import { withManagementReadSnapshot } from '../management-read-connection.ts';
import { CommandUnavailableError } from '../unavailable.ts';
import { GLOBAL_CONTEXT } from './catalogue.ts';
import explicitAccountGrant from './explicit-account-grant.sql';
import partitionState from './opening-partition-read.sql';

/** Reissuing the same interval cannot make an earlier device session current again. */
export function vaultGenerationFor(accountId: string, transactionId: string, minimumAuthnEpoch: string) {
  return createHash('sha256')
    .update(JSON.stringify([VAULT_GATE_ACTION, accountId, transactionId, minimumAuthnEpoch]))
    .digest('base64url');
}

/** An ineligible account cannot witness a revoked grant. Recovery reads the receipt on this same snapshot. */
export async function readVaultAdmissionSnapshot(client: AccessClient, accountId: string) {
  const route = routeOf(accountId);
  if (route === null) return null;
  for (const home of new Set([partitionOf(GLOBAL_CONTEXT.route), partitionOf(route)])) {
    const partition = await partitionState.run(client, { partition_no: home });
    if (!partition) throw new CommandUnavailableError('overloaded', home);
    if (partition.writeState !== 'active') throw new CommandUnavailableError(partition.writeState, home);
  }
  const account = await readAccountCommandState(client, route, accountId);
  if (account?.kind !== 'actor' || account.state !== 'active' || account.fenced !== false) return null;
  const grant = await explicitAccountGrant.run(client, {
    resource_id: GLOBAL_CONTEXT.id,
    account_id: accountId,
    action: VAULT_GATE_ACTION,
    at: systemClock().toISOString(),
  });
  const minimumAuthnEpoch = String(account.minimumAuthnEpoch);
  return {
    minimumAuthnEpoch,
    generation: grant?.transactionId ? vaultGenerationFor(accountId, grant.transactionId, minimumAuthnEpoch) : null,
  };
}

/** Vault supplies the paired REZICS subject. Only Access observes account state and the grant. */
export async function readVaultGeneration(pool: Pool, accountId: string, deadline: number): Promise<string | null> {
  if (routeOf(accountId) === null) return null;
  return withManagementReadSnapshot(
    pool,
    deadline,
    async (client) => (await readVaultAdmissionSnapshot(client, accountId))?.generation ?? null,
  );
}

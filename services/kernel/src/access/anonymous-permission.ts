import type { PoolClient } from 'pg';
import { preparedStatementClient } from '../database/native-source-query.ts';
import anonymousPermissions from './permission-check-anonymous.sql';

/** The native formula has no per-target grant operands for this anonymous decision. */
export async function readAnonymousPermissions(
  client: Pick<PoolClient, 'query'>,
  input: Parameters<typeof anonymousPermissions.run>[1],
) {
  const reader = preparedStatementClient(
    client,
    anonymousPermissions['~standard'].query.text,
    'access_anonymous_permission_formula_v2',
  );
  const observation = await anonymousPermissions.run(reader, input);
  if (!observation?.resourceIds) return [];
  const { resourceIds, ...projection } = observation;
  return resourceIds.map((resourceId) => ({ ...projection, resourceId }));
}

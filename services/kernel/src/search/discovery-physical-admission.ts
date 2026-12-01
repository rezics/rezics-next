import type { PoolClient } from 'pg';

/** Ordinary home writers share generation custody while they apply and read back physical effects. */
export const lockDiscoveryGenerationSession = 'SELECT pg_advisory_lock(hashtextextended($1,0))';
export const lockDiscoveryHomeSession = `WITH home AS MATERIALIZED (SELECT pg_advisory_lock(hashtext($1),$2::integer))
  SELECT pg_advisory_lock_shared(hashtextextended($1,0)) FROM home`;
export const lockDiscoveryGenerationTransaction = 'SELECT pg_advisory_xact_lock(hashtextextended($1,0))';

/** Publication yields to any active writer of this exact physical generation. */
export async function tryLockDiscoveryPhysicalWriter(client: Pick<PoolClient, 'query'>, index: string) {
  const { rows } = await client.query<{ locked: boolean }>(
    'SELECT pg_try_advisory_xact_lock(hashtextextended($1,0)) AS locked',
    [index],
  );
  return rows[0]?.locked === true;
}

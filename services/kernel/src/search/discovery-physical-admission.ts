import type { PoolClient } from 'pg';

/** Ordinary home writers share generation custody while they apply and read back physical effects. */
export const lockDiscoveryGenerationSession = 'SELECT pg_advisory_lock(hashtextextended($1,0))';
export const lockDiscoveryHomeSession = `WITH home AS MATERIALIZED (SELECT pg_advisory_lock(hashtext($1),$2::integer))
  SELECT pg_advisory_lock_shared(hashtextextended($1,0)) FROM home`;
export const lockDiscoveryGenerationTransaction = 'SELECT pg_advisory_xact_lock(hashtextextended($1,0))';

/** Acquire the admitted homes without waiting for writers or expanding generation custody. */
export async function tryLockDiscoveryHomeSessions(
  client: Pick<PoolClient, 'query'>,
  index: string,
  homes: number[],
  allowPartial = false,
) {
  const { rows } = await client.query<{ homes: number[]; generation: boolean }>(
    `WITH homes AS MATERIALIZED (
       SELECT home,pg_try_advisory_lock(hashtext($1),home) AS locked FROM unnest($2::integer[]) h(home)
     ), admitted AS (
       SELECT ARRAY(SELECT home FROM homes WHERE locked) AS homes
     )
     SELECT homes,CASE WHEN cardinality(homes)>0 AND ($3::boolean OR cardinality(homes)=cardinality($2::integer[]))
       THEN pg_try_advisory_lock_shared(hashtextextended($1,0)) ELSE false END AS generation FROM admitted`,
    [index, homes, allowPartial],
  );
  const acquired = rows[0];
  if (!acquired) throw new Error('Discovery home custody was not observed');
  const unlock = async () => {
    const { rows } = await client.query<{ unlocked: boolean }>(
      `WITH released AS MATERIALIZED (
         SELECT pg_advisory_unlock(hashtext($1),home) AS unlocked FROM unnest($2::integer[]) h(home)
       )
       SELECT COALESCE(bool_and(unlocked),true) AND CASE WHEN $3::boolean
         THEN pg_advisory_unlock_shared(hashtextextended($1,0)) ELSE true END AS unlocked FROM released`,
      [index, acquired.homes, acquired.generation],
    );
    return rows[0]?.unlocked === true;
  };
  if (acquired.generation) return { homes: acquired.homes, unlock };
  if (!(await unlock())) throw new Error('Discovery grouped home custody was not released');
  return undefined;
}

/** Publication yields to any active writer of this exact physical generation. */
export async function tryLockDiscoveryPhysicalWriter(client: Pick<PoolClient, 'query'>, index: string) {
  const { rows } = await client.query<{ locked: boolean }>(
    'SELECT pg_try_advisory_xact_lock(hashtextextended($1,0)) AS locked',
    [index],
  );
  return rows[0]?.locked === true;
}

import { installHistoryWriterPolicy } from './writer-families.ts';
import { bindHistoryStore } from './store.ts';
import type { Pool } from 'pg';
import { withConnection } from '../../database/pool.ts';
import { HistoryRegistry } from '../contract/index.ts';
import { advanceDueHistoryFamilyCoverage } from './family-coverage-work.ts';
import { installHistoryFamilyDefinitions } from './family-coverage.ts';
import { registerHistoryOwners } from './owners.ts';

export async function installHistoryDeclarations(pool: Pool, registry: HistoryRegistry) {
  await bindHistoryStore(pool, registry);
  const digest = registry.digest();
  return withConnection(pool, async (tx) => {
    await tx.query('BEGIN');
    try {
      const registration = await tx.query<{ generation: string }>(
        `INSERT INTO core.history_registry(singleton,digest,gaps) VALUES(true,$1,$2)
         ON CONFLICT(singleton) DO UPDATE SET digest=EXCLUDED.digest,gaps=EXCLUDED.gaps,
           generation=core.history_registry.generation+CASE WHEN core.history_registry.digest<>EXCLUDED.digest THEN 1 ELSE 0 END
         RETURNING generation`,
        [digest, JSON.stringify(registry.gaps())],
      );
      const generation = registration.rows[0]!.generation;
      await installHistoryFamilyDefinitions(tx, registry);
      await installHistoryWriterPolicy(tx, registry);
      await tx.query('COMMIT');
      return generation;
    } catch (error) {
      await tx.query('ROLLBACK');
      throw error;
    }
  });
}

/** Native declarations only. The caller retains ownership of all execution. */
export async function installHistoryRegistry(
  pool: Pool,
  store: 'platform' | 'main' | 'combined',
): Promise<HistoryRegistry> {
  const registry = new HistoryRegistry(store);
  registerHistoryOwners(registry, pool);
  registry.seal();
  await installHistoryDeclarations(pool, registry);
  return registry;
}

/** One bounded registry redrive and one ordinary family turn. */
export async function advanceInstalledHistoryCoverage(pool: Pool, registry: HistoryRegistry): Promise<boolean> {
  const digest = registry.digest();
  const result = await pool.query<{ current: boolean; reopened: boolean }>(
    `WITH installed AS MATERIALIZED (
        SELECT generation FROM core.history_registry WHERE singleton AND digest=$1 FOR SHARE
      ), reopened AS (
        UPDATE core.preference_history_job SET phase='scan',scan_partition=0,verify_partition=0,
          scan_type=NULL,scan_locator=NULL,gap=NULL,registry_digest=$1,
          registry_generation=(SELECT generation FROM installed),next_run=now()
          WHERE job_id=(SELECT job_id FROM core.preference_history_job
            WHERE registry_generation<(SELECT generation FROM installed) AND acknowledged_at IS NULL
            ORDER BY registry_generation,job_id LIMIT 1 FOR UPDATE SKIP LOCKED)
          RETURNING 1
      )
      SELECT EXISTS (SELECT FROM installed) AS current, EXISTS (SELECT FROM reopened) AS reopened`,
    [digest],
  );
  if (!result.rows[0]?.current) throw new Error('Installed history registry changed');
  const advanced = await advanceDueHistoryFamilyCoverage(pool);
  return advanced || result.rows[0].reopened;
}

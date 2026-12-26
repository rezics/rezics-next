import type { Pool, PoolClient } from 'pg';
import { withConnection } from '../database/pool.ts';
import { nativeQueryValues, nativeSourceQuery } from '../database/native-source-query.ts';
import { PARTITIONS } from '../route/route.ts';
import page from './search-census-page.sql';
import recover from './search-census-recover.sql';

async function inspectHome(client: PoolClient, home: number, repair: boolean) {
  let afterRoute = home * 16 - 1;
  let afterId = '00000000-0000-0000-0000-000000000000';
  let scanned = 0n,
    visible = 0n,
    erased = 0n;
  for (;;) {
    const row = await nativeSourceQuery(
      client,
      page,
      { partition_no: home, after_route: afterRoute, after_id: afterId },
      { name: 'semantic_search_census_v1' },
    );
    if (!row || row.write_state !== 'active' || !row.consistent)
      throw new Error('Subject census needs an active owner and current erasure evidence for home ' + home);
    scanned += BigInt(row.scanned);
    visible += BigInt(row.visible);
    erased += BigInt(row.erased);
    if (row.scanned === 256) {
      if (row.last_route === null || !row.last_id) throw new Error('Subject census cursor missing');
      afterRoute = row.last_route;
      afterId = row.last_id;
      continue;
    }
    if (scanned !== BigInt(row.inventory) || erased !== BigInt(row.withheld))
      throw new Error('Subject inventory or erasure evidence disagrees at home ' + home);
    const drift = visible !== BigInt(row.recorded);
    if (repair && drift) {
      const result = await client.query(
        recover.sql,
        nativeQueryValues(recover, {
          partition_no: home,
          epoch: row.epoch,
          position: row.position,
          inventory: row.inventory,
          recorded: row.recorded,
          withheld: row.withheld,
          visible: visible.toString(),
        }),
      );
      if (result.rowCount !== 1) throw new Error('Subject census owner changed at home ' + home);
    }
    return { scanned, eligible: visible - erased, drift };
  }
}

/** Offline restore only. Each partition is restartable and owns one repeatable snapshot.
 * A counter repair never releases an identity hold, certifies a population or publishes an index. */
export async function inspectSubjectCensus(pool: Pool, repair = false) {
  return withConnection(pool, async (client) => {
    let scanned = 0n,
      eligible = 0n,
      drift = 0;
    for (let home = 0; home < PARTITIONS; home++) {
      await client.query(
        repair ? 'BEGIN ISOLATION LEVEL REPEATABLE READ' : 'BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY',
      );
      try {
        await client.query("SET LOCAL statement_timeout='15s'");
        const result = await inspectHome(client, home, repair);
        await client.query('COMMIT');
        scanned += result.scanned;
        eligible += result.eligible;
        if (result.drift) drift++;
      } catch (error) {
        await client.query('ROLLBACK');
        throw error;
      }
    }
    return {
      status: drift === 0 ? 'current' : repair ? 'recovered' : 'drift',
      partitions: PARTITIONS,
      scanned: scanned.toString(),
      eligible: eligible.toString(),
      mismatches: drift,
      recovered: repair ? drift : 0,
    };
  });
}

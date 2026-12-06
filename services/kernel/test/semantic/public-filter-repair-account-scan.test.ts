import { expect, test } from 'bun:test';
import { nativeSourceQuery } from '../../src/database/native-source-query.ts';
import { createPool, withConnection } from '../../src/database/pool.ts';
import { newId } from '../../src/route/route.ts';
import scanAccounts from '../../src/semantic/public-filter-source-binding-repair-account-scan.sql';

test('a sparse Account repair scan retains the exact home boundary and returns every arm lookahead', async () => {
  const pool = createPool(process.env.DATABASE_URL!);
  try {
    await withConnection(pool, async (client) => {
      await client.query('BEGIN');
      try {
        const { rows } = await client.query<{ home: number }>(
          `SELECT home FROM generate_series(100,4088,4) AS h(home)
           WHERE NOT EXISTS (SELECT FROM access.account WHERE route >= home*16 AND route < (home+4)*16)
             AND NOT EXISTS (
               SELECT FROM access.account_discovery_intent WHERE route >= home*16 AND route < (home+4)*16)
             AND NOT EXISTS (
               SELECT FROM access.account_discovery_claim_intent WHERE route >= home*16 AND route < (home+4)*16)
           ORDER BY home LIMIT 1`,
        );
        const home = rows[0]!.home;
        const zero = '00000000-0000-0000-0000-000000000000';
        const intent = (home + 2) * 16 + 1;
        const claim = (home + 3) * 16 + 1;
        const account = newId(5);
        await client.query('INSERT INTO access.account_discovery_intent VALUES ($1,$2,1),($3,$2,1)', [
          (home + 1) * 16,
          zero,
          intent,
        ]);
        await client.query('INSERT INTO access.account_discovery_claim_intent VALUES ($1,$2,1)', [claim, account]);
        const scan = (claimInputs: boolean, first = home, after = first * 16) =>
          nativeSourceQuery(client, scanAccounts, {
            partition_no: first,
            through: home + 3,
            after_route: after,
            after_id: zero,
            claim_inputs: claimInputs,
          });
        const included = await scan(true);
        expect(included.map(({ partition_no }) => partition_no)).toEqual([home, home + 1, home + 2]);
        expect(included.slice(0, 2).map(({ candidate_keys }) => candidate_keys)).toEqual([[], []]);
        expect(included[2]).toMatchObject({
          route: intent,
          account_id: zero,
          candidate_count: 2,
          candidate_keys: [
            [intent, zero],
            [claim, account],
          ],
        });
        expect((await scan(false)).at(-1)).toMatchObject({ candidate_keys: [[intent, zero]] });
        expect((await scan(true, home + 2, intent)).at(-1)).toMatchObject({
          partition_no: home + 3,
          candidate_keys: [[claim, account]],
        });
        await client.query('INSERT INTO access.account_discovery_claim_intent VALUES ($1,$2,1)', [intent, zero]);
        expect((await scan(true)).at(-1)).toMatchObject({
          candidate_keys: [
            [intent, zero],
            [intent, zero],
          ],
        });
      } finally {
        await client.query('ROLLBACK');
      }
    });
  } finally {
    await pool.end();
  }
});

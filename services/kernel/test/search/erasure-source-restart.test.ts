import { expect, test } from 'bun:test';
import type { HistoryBarrier } from '../../src/history/contract/index.ts';
import { partitionOf, routeOf } from '../../src/route/route.ts';
import { stepSearchErasure } from '../../src/search/erasure.ts';
import type { OpenSearch } from '../../src/search/opensearch.ts';
import { beginSemanticErasure, stepSemanticErasure } from '../../src/semantic/account-erasure.ts';
import { createSubjectErasureSource } from '../../src/semantic/account-erasure-source.ts';
import { accountErasureFixture } from '../semantic/support/account-erasure-fixture.ts';
import { testRouteKey } from '../support/test-kernel.ts';
import '../support/native-history-composition.ts';

test('the native Search consumer resumes from a cleared Source cursor only after a fresh receipt', async () => {
  const f = await accountErasureFixture();
  const { pool, admin } = f.db;
  try {
    const person = await f.person();
    await f.tombstone(person);
    const accountId = person.accountId;
    const route = routeOf(accountId)!;
    const home = partitionOf(route);
    const {
      rows: [barrier],
    } = await admin.query<HistoryBarrier>(
      `SELECT account_id AS "accountId",route AS "accountRoute",version,at::text
       FROM access.erasure WHERE (route,account_id)=($1,$2)`,
      [route, accountId],
    );
    expect(barrier).toBeDefined();
    await beginSemanticErasure(pool, accountId);
    expect((await stepSemanticErasure(pool, accountId, 'workflow')).changed).toBe(true);
    expect(
      (
        await admin.query('SELECT 1 FROM semantic.erasure_source_seal WHERE partition_no=0 AND account_id=$1', [
          accountId,
        ])
      ).rowCount,
    ).toBe(1);

    // The test isolates receiver recovery after local closure. The first home
    // seal and the replacement receiving transfer are real native commands.
    await admin.query(
      `UPDATE semantic.erasure_progress SET state='pending-shared-custody',partition_no=4096
       WHERE (route,account_id)=($1,$2)`,
      [route, accountId],
    );
    const stale = crypto.randomUUID();
    await admin.query(
      `INSERT INTO search.erasure_progress(partition_no,account_id,version,at,protocol,phase,frontier)
       VALUES ($1,$2,$3,$4,1,'source',$5)
       ON CONFLICT (partition_no,account_id) DO UPDATE SET phase='source',frontier=EXCLUDED.frontier`,
      [home, accountId, barrier!.version, barrier!.at, stale],
    );
    const source = createSubjectErasureSource({
      pool,
      routeKey: testRouteKey(),
      access: f.native.access,
      clock: () => new Date(),
    });
    const context = () => ({ deadline: Date.now() + 5_000 });
    const request = { barrier: barrier!, frontier: stale, inputLimit: 100, coalesceEmptyHomes: true as const };
    await admin.query(
      `INSERT INTO semantic.erasure_source_page(route,account_id,version,at,id,complete)
       VALUES ($1,$2,$3,$4,$5,false)`,
      [route, accountId, barrier!.version, barrier!.at, stale],
    );
    // This row is present but has no current transfer authority.
    expect((await source.readPage({ ...request, context: context() })).status).toBe('pending');
    await admin.query('DELETE FROM semantic.erasure_source_page WHERE (route,account_id,id)=($1,$2,$3)', [
      route,
      accountId,
      stale,
    ]);
    expect((await source.readPage({ ...request, context: context() })).status).toBe('restart');

    const observed: (string | null)[] = [];
    const noEngine = async (): Promise<never> => {
      throw new Error('An empty native first home has no engine repair');
    };
    const engine: OpenSearch = { request: noEngine, bulk: noEngine };
    const result = await stepSearchErasure(pool, accountId, {
      search: engine,
      prefix: 'source-restart-',
      source: {
        readPage(input) {
          observed.push(input.frontier);
          return source.readPage(input);
        },
      },
    });
    expect(result).toMatchObject({ state: 'more', phase: 'source' });
    expect(result.cost.inputKeys).toBeLessThanOrEqual(100);
    expect(observed).toEqual([stale, null]);
    const { rows } = await admin.query(
      `SELECT p.frontier,q.consumed,q.source_partition,q.transfer_transaction_id
       FROM search.erasure_progress p JOIN semantic.erasure_source_page q
       ON q.account_id=p.account_id AND q.id::text=p.frontier
       WHERE (p.partition_no,p.account_id)=($1,$2)`,
      [home, accountId],
    );
    expect(rows).toEqual([
      {
        frontier: expect.any(String),
        consumed: true,
        source_partition: 0,
        transfer_transaction_id: expect.any(String),
      },
    ]);
    expect(rows[0]!.frontier).not.toBe(stale);
  } finally {
    await f.close();
  }
});

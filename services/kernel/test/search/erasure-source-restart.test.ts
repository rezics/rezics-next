import { expect, test } from 'bun:test';
import type { HistoryBarrier } from '../../src/history/contract/index.ts';
import { partitionOf, routeOf } from '../../src/route/route.ts';
import { stepSearchErasure } from '../../src/search/erasure.ts';
import type { OpenSearch } from '../../src/search/opensearch.ts';
import { beginSemanticErasure, stepSemanticErasure } from '../../src/semantic/account-erasure.ts';
import {
  advanceSubjectErasureSourceProof,
  createSubjectErasureSource,
} from '../../src/semantic/account-erasure-source.ts';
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
    // A workflow step may close a prefix. Require every real home and seal
    // from zero through the durable cursor before isolating receiver replay.
    const {
      rows: [prefix],
    } = await admin.query<{ through: number; sealed: number[] }>(
      `SELECT p.partition_no AS through, ARRAY(
         SELECT s.partition_no FROM semantic.erasure_source_seal s
         JOIN semantic.erasure_home h USING(partition_no,account_id,at)
         WHERE (s.account_id,s.version,s.at)=(p.account_id,p.source_version,p.at)
           AND s.partition_no>=0 AND s.partition_no<p.partition_no AND h.state='complete'
         ORDER BY s.partition_no
       ) AS sealed
       FROM semantic.erasure_progress p
       WHERE (p.route,p.account_id,p.source_version,p.at)=($1,$2,$3,$4)
         AND p.source_protocol=1 AND p.partition_no BETWEEN 1 AND 10`,
      [route, accountId, barrier!.version, barrier!.at],
    );
    if (!prefix) throw new Error('Missing first sealed Source prefix');
    expect(prefix.sealed).toEqual(Array.from({ length: prefix.through }, (_, index) => index));

    // Only the local cursor beyond this prefix is staged. Recovery must
    // consume a new receipt ending exactly at the last sealed home.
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

    // A disabled receiver cannot consume the stale frontier or generate
    // terminal evidence on the Source owner's behalf.
    const disabled = await stepSearchErasure(pool, accountId, false, context());
    expect(disabled).toMatchObject({ state: 'pending', phase: 'sealing', reason: 'configuration-unavailable' });
    const preserved = await admin.query(
      `SELECT p.frontier,p.source_complete,p.acked,
        EXISTS (SELECT FROM semantic.erasure_source_terminal t
                WHERE (t.route,t.account_id)=($3,p.account_id)) AS advanced,
        EXISTS (SELECT FROM access.erasure_acknowledgement a
                WHERE (a.route,a.account_id)=($3,p.account_id) AND a.participant='search') AS received
       FROM search.erasure_progress p WHERE (p.partition_no,p.account_id)=($1,$2)`,
      [home, accountId, route],
    );
    expect(preserved.rows).toEqual([
      { frontier: stale, source_complete: false, acked: false, advanced: false, received: false },
    ]);
    // The owner's native chain still advances independently. Its receipt
    // cannot skip the receiving command when configuration returns.
    const terminal = await advanceSubjectErasureSourceProof({ pool }, barrier!, context());
    expect(terminal.status).toBe('progress');

    const observed: (string | null)[] = [];
    const noEngine = async (): Promise<never> => {
      throw new Error('An empty native prefix has no engine repair');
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
        source_partition: prefix.through - 1,
        transfer_transaction_id: expect.any(String),
      },
    ]);
    expect(rows[0]!.frontier).not.toBe(stale);
  } finally {
    await f.close();
  }
});

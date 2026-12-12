import { afterAll, beforeAll, expect, test } from 'bun:test';
import { newId } from '../../src/route/route.ts';
import { checkGrowth, measure, settle, type GrowthDatabase } from '../support/growth.ts';
import { creditFixture, type CreditFixture } from './support/credit-pages.ts';

let fixture: CreditFixture;
beforeAll(async () => {
  fixture = await creditFixture();
});
afterAll(async () => {
  await fixture?.db.close();
});

test('links projection work grows with changed links and stays flat in in-degree', async () => {
  const { db, route, anchor, holder, role, arc } = fixture;
  // Keep the projection's input relations large enough to exercise indexed probes at every scale.
  await db.admin.query(
    `INSERT INTO semantic.inbound_link(route,subject_id,property,source_subject_id,statement_id,source_revision,present,recorded_transaction_id,source_type,order_key)
    SELECT $1,$2,'fixture:link',$3,md5(n::text)::uuid,1,true,gen_random_uuid(),'schema:Book',lpad(n::text,8,'0')
    FROM generate_series(1,8000) n`,
    [route, anchor, holder],
  );
  await db.admin.query(`INSERT INTO core.outbox(partition_no,position,event_seq,event_count,epoch,id,type,data)
    SELECT 4095,n,0,1,1,gen_random_uuid(),'fixture.baseline','{}'::jsonb FROM generate_series(1,4000) n`);
  await db.admin.query(`INSERT INTO core.consumer_checkpoint(partition_no,consumer)
    SELECT n,'fixture_baseline' FROM generate_series(0,4095) n`);
  await db.admin.query(
    `INSERT INTO semantic.inbound_link_count(route,subject_id,property,filter_value,value)
    SELECT $1,$2,'fixture:counter' || n,'00000000-0000-0000-0000-000000000000',0
    FROM generate_series(1,4000) n`,
    [route, anchor],
  );
  const { runCommand } = await import('../../src/command/command.ts');
  const { LINKS_CHANGED } = await import('../../src/semantic/events.ts');
  const { linkProjection } = await import('../../src/semantic/links.ts');
  const projection = linkProjection(db.pool);
  let revision = 1;
  for (const growingLinks of [true, false]) {
    const check = {
      name: growingLinks ? 'Changed outbound links' : 'Projection at growing in-degree',
      scales: [64, 512, 4096] as const,
      repetitions: 3,
      bounds: growingLinks
        ? { rows: 'linear' as const, blocks: 'linear' as const, statements: 'linear' as const }
        : { rows: 'constant' as const, blocks: 'constant' as const, statements: 'constant' as const },
      grow: async (_: GrowthDatabase, scale: number, previous: number) => {
        if (!growingLinks)
          await db.admin.query(
            `INSERT INTO semantic.inbound_link(route,subject_id,property,source_subject_id,statement_id,source_revision,present,recorded_transaction_id)
          SELECT $1,$2,'schema:contributor',$3,gen_random_uuid(),1,true,gen_random_uuid() FROM generate_series($4::int,$5::int)`,
            [route, anchor, holder, previous, scale - 1],
          );
      },
      operation: async (_: GrowthDatabase, scale: number) => {
        const source = newId(route + 16);
        const changes = Array.from({ length: growingLinks ? scale : 10 }, () => {
          const statement = newId(route + 16);
          return ['00000000-0000-0000-0000-000000000000', role, arc].map((filter_value) => ({
            property: 'schema:contributor',
            statement,
            filter_value,
            target: anchor,
            present: true,
            source_type: 'schema:Book',
            order_key: '0name',
          }));
        }).flat();
        await runCommand(db.pool, { partition: (route + 16) >>> 4 }, async () => ({
          value: null,
          events: [
            {
              type: LINKS_CHANGED,
              subject: source,
              data: { subject: source, revision: revision++, security_revision: 0, changes },
            },
          ],
        }));
        const result = await projection.run((route + 16) >>> 4);
        expect(result.status).toBe('read');
        if (result.status === 'read') expect(result.envelopes).toBeGreaterThan(0);
      },
    };
    if (growingLinks) {
      const costs = [];
      for (const scale of [10, 100, 500]) {
        await check.operation(db, scale);
        await settle(db, { analyze: true });
        costs.push({ scale, cost: (await measure(db, () => check.operation(db, scale))).cost });
      }
      for (const sample of costs.slice(1)) {
        for (const metric of ['rows', 'blocks', 'statements'] as const) {
          expect(sample.cost[metric]).toBeLessThanOrEqual(((costs[0]!.cost[metric] * sample.scale) / 10) * 1.2);
        }
      }
    } else {
      const report = await checkGrowth(db, check);
      expect(report.samples).toHaveLength(3);
      expect(report.samples.map((sample) => sample.scale)).toEqual([64, 512, 4096]);
    }
  }
}, 60_000);

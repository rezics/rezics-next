import { afterAll, beforeAll, expect, test } from 'bun:test';
import { runCommand } from '../../src/command/command.ts';
import { newId } from '../../src/route/route.ts';
import { LINKS_CHANGED } from '../../src/semantic/events.ts';
import { linkProjection, LINKS_CONSUMER } from '../../src/semantic/links.ts';
import { captureWithFoldedCost, checkGrowth, settle, type GrowthDatabase } from '../support/growth.ts';
import { largestSemanticReads, logGrowthSeeding } from './planner-fixtures.ts';
import { creditFixture, type CreditFixture } from './support/credit-pages.ts';

let fixture: CreditFixture;

/** Populate the provenance, Source-commit and write-basis ledgers through the
 * same receiver as the measured changes. Each lane has its own pair of homes,
 * separate from both ends of the scored credit and its checkpoint. */
async function seedReceivingCommands({ db, route, person }: CreditFixture) {
  const ledger = async () =>
    (
      await db.admin.query(
        `SELECT (SELECT count(*)::integer FROM semantic.erasure_source_commit) AS commits,
            (SELECT count(*)::integer FROM editorial.write_basis) AS bases,
            (SELECT count(*)::integer FROM semantic.erasure_provenance) AS provenance`,
      )
    ).rows[0] as { commits: number; bases: number; provenance: number };
  const before = await ledger();
  const started = performance.now();
  const usage = process.cpuUsage();
  const lanes = 4;
  const perLane = 256;
  const seeded = await Promise.allSettled(
    Array.from({ length: lanes }, async (_, lane) => {
      const source = route + 16 * (100 + 2 * lane);
      const partition = source >>> 4;
      const target = await person(source + 16);
      const projection = linkProjection(db.pool);
      for (let i = 0; i < perLane; i++) {
        const subject = newId(source);
        const changes = [
          {
            target,
            statement: newId(source),
            property: 'schema:author',
            present: true,
            source_type: 'schema:Book',
            order_key: '1',
          },
        ];
        await runCommand(db.pool, { partition }, async () => ({
          value: null,
          events: [{ type: LINKS_CHANGED, subject, data: { subject, revision: 1, security_revision: 0, changes } }],
        }));
        const result = await projection.run(partition);
        if (result.status !== 'read' || result.envelopes !== 1)
          throw new Error('Missing independent receiving command');
      }
    }),
  );
  for (const result of seeded) if (result.status === 'rejected') throw result.reason;
  const after = await ledger();
  const cpu = process.cpuUsage(usage);
  const changes = lanes * perLane;
  console.info(
    'character-ledger ' +
      JSON.stringify({
        before,
        after,
        changes,
        elapsedMs: performance.now() - started,
        appCpuMs: (cpu.user + cpu.system) / 1000,
      }),
  );
  for (const key of ['commits', 'bases', 'provenance'] as const)
    expect(after[key] - before[key]).toBeGreaterThanOrEqual(changes);
}

beforeAll(async () => {
  fixture = await creditFixture();
  await seedReceivingCommands(fixture);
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
        return source;
      },
    };
    if (growingLinks) {
      const costs = [];
      for (const scale of [10, 100, 500]) {
        await check.operation(db, scale);
        await settle(db, { analyze: true });
        // Fold each native plan on arrival. A 1,500-row receive otherwise
        // retains a copy of every plan until it exhausts the capture budget.
        const { capture, value: source } = await captureWithFoldedCost(db, () => check.operation(db, scale));
        const { cost } = capture;
        const redirects = capture.statements.filter((sql) => sql.includes('FROM semantic.redirect')).length;
        const { rows, blocks, statements, controlStatements, requestBytes, responseBytes } = cost;
        console.info(
          'character-projection ' +
            JSON.stringify({
              scale,
              rows,
              blocks,
              statements,
              controlStatements,
              requestBytes,
              responseBytes,
              redirects,
              elapsedMs: capture.elapsedMs,
              telemetry: capture.telemetry,
              largest: largestSemanticReads(capture, cost),
            }),
        );
        const applied = await db.admin.query(
          `SELECT filter_value::text AS filter, count(DISTINCT statement_id)::integer AS credits
           FROM semantic.inbound_link
           WHERE (route,subject_id,property,source_subject_id)=($1,$2,'schema:contributor',$3) AND present
           GROUP BY filter_value ORDER BY filter_value`,
          [route, anchor, source],
        );
        expect(applied.rows).toEqual(
          ['00000000-0000-0000-0000-000000000000', role, arc].sort().map((filter) => ({ filter, credits: scale })),
        );
        expect(redirects).toBe(Math.ceil((scale * 3) / 100));
        costs.push({ scale, cost });
      }
      for (const sample of costs.slice(1)) {
        for (const metric of ['rows', 'blocks', 'statements'] as const) {
          expect(sample.cost[metric]).toBeLessThanOrEqual(((costs[0]!.cost[metric] * sample.scale) / 10) * 1.2);
        }
      }
    } else {
      const report = await checkGrowth(db, check);
      logGrowthSeeding(report);
      expect(report.samples).toHaveLength(3);
      expect(report.samples.map((sample) => sample.scale)).toEqual([64, 512, 4096]);
    }
  }
}, 60_000);

test('one inbound page keeps direct credits and forwards only current redirects on replay', async () => {
  const { db, holder, anchor, route, person } = fixture;
  const survivor = await person(route + 32);
  const local = await person(route + 1);
  const moved = await person(route + 2);
  await db.admin.query(
    `INSERT INTO semantic.redirect(route, subject_id, sequence, target, recorded_transaction_id)
     VALUES ($1,$2,1,$3,gen_random_uuid()), ($1,$2,2,$4,gen_random_uuid())`,
    [route + 2, moved, anchor, survivor],
  );
  const changes = [moved, anchor, local, moved].map((target) => ({
    target,
    property: 'schema:author',
    statement: newId(route + 16),
    present: true,
    source_type: 'schema:Book',
    order_key: '1',
  }));
  const partition = (route + 16) >>> 4;
  const command = await runCommand(db.pool, { partition }, async () => ({
    value: null,
    events: [
      { type: LINKS_CHANGED, subject: holder, data: { subject: holder, revision: 2, security_revision: 0, changes } },
    ],
  }));
  const projection = linkProjection(db.pool);
  const read = async () => {
    const result = await projection.run(partition);
    expect(result.status).toBe('read');
    if (result.status === 'read') expect(result.envelopes).toBeGreaterThan(0);
    const { rows } = await db.admin.query(
      `SELECT statement_id::text AS statement, subject_id::text AS target, recorded_transaction_id::text AS tx
       FROM semantic.inbound_link WHERE source_subject_id=$1 AND property='schema:author' AND present
       ORDER BY statement_id`,
      [holder],
    );
    expect(rows.map(({ statement, target }) => ({ statement, target }))).toEqual(
      changes
        .map(({ statement, target }) => ({ statement, target: target === moved ? survivor : target }))
        .sort((a, b) => a.statement.localeCompare(b.statement)),
    );
    return rows;
  };
  const first = await read();
  await db.admin.query('UPDATE core.consumer_checkpoint SET position=$1 WHERE partition_no=$2 AND consumer=$3', [
    String(command.position - 1n),
    partition,
    LINKS_CONSUMER,
  ]);
  expect(await read()).toEqual(first);
}, 15_000);

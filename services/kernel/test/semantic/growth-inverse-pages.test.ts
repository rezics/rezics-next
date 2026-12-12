import { afterAll, beforeAll, expect, test } from 'bun:test';
import { bundledRelease } from '@rezics/definitions/bundled';
import { bootstrapRelease, GLOBAL_CONTEXT } from '../../src/semantic/definitions.ts';
import { createSubject } from '../../src/semantic/subject.ts';
import { createKernel } from '../../src/http/kernel.ts';
import type { Statement } from '../../src/semantic/item.ts';
import { testReceiptKeys } from '../support/receipt-keys.ts';
import { inverseHolders } from './support/inverse-holders.ts';
import { seedSubjectBirths } from './support/seed-subject-births.ts';
import { newId } from '../../src/route/route.ts';
import { createRealAccess, subjectIdentityEditor } from './real-access.ts';
import { checkGrowth, measure, openGrowthDatabase, settle, type GrowthDatabase } from '../support/growth.ts';
import {
  captureUnforcedIndexes,
  logGrowthSeeding,
  seedSemanticPopulation,
  unrelatedSemanticPopulation,
} from './planner-fixtures.ts';

const url = process.env.DATABASE_URL;
if (!url) throw new Error('DATABASE_URL must name the migrated test database');
let db: GrowthDatabase;
const route = 15000;
const anchor = newId(route);
const role = newId(route);
const arc = newId(route);
const holder = newId(route + 16);
const ring = { current: 1, keys: new Map([[1, new Uint8Array(32).fill(84)]]) };
beforeAll(async () => {
  db = await openGrowthDatabase(url);
  const digest = await bootstrapRelease(db.pool, bundledRelease);
  const editor = await createRealAccess(db.admin, { editor: newId(route) }, ['subject:create']);
  await editor.grant({ route: 0, id: GLOBAL_CONTEXT }, 'editor', 'subject:create');
  for (const [id, at, type] of [
    [anchor, route, 'schema:Person'],
    [role, route, 'skos:Concept'],
    [arc, route, 'wd:Q2620972'],
    [holder, route + 16, 'schema:Book'],
  ] as const) {
    await createSubject(db.pool, {
      ...(await subjectIdentityEditor(db.pool, editor, 'editor')),
      target: { route: at, id },
      digest: new Uint8Array(32),
      item: { type, labels: { en: id } },
      release: { digest, release: bundledRelease },
    });
  }
});
afterAll(async () => {
  await db.close();
});

test("an inverse page examines the same rows whatever the anchor's in-degree", async () => {
  const reader = createKernel({
    pool: db.pool,
    receiptKeys: testReceiptKeys(),
    routeKey: new Uint8Array(32).fill(1),
    tokens: ring,
  });
  for (const middle of [false, true]) {
    const property = middle ? 'schema:translator' : 'schema:author';
    const unrelated = unrelatedSemanticPopulation(`inverse-${middle ? 'middle' : 'first'}-unrelated`, route >>> 4);
    const { population, ids } = inverseHolders({ subject: anchor, property, role, arc });
    async function open(limit: number, offset: number, cursor?: string) {
      const query = new URLSearchParams({ property, filter: arc, limit: String(limit), language: 'en' });
      if (cursor) query.set('cursor', cursor);
      const response = await reader.handle(new Request(`https://kernel.test/v1/subjects/${anchor}/links?${query}`));
      const result = (await response.json()) as {
        links: { subject: string; statement: string; assertion: Statement; summary: { id: string } }[];
        next: string | null;
      };
      expect(response.status, JSON.stringify(result)).toBe(200);
      expect(result.links).toHaveLength(limit);
      expect(result.links.map((row) => row.subject)).toEqual(ids.slice(offset, offset + limit));
      for (const row of result.links) {
        expect(row.summary.id).toBe(row.subject);
        expect(row.assertion.id).toBe(row.statement);
        expect(row.assertion.value).toEqual({ type: 'value', content: anchor });
        expect(row.assertion.qualifiers.map((snak) => snak.value)).toEqual([
          { type: 'value', content: role },
          { type: 'value', content: arc },
        ]);
      }
      if (!result.next) throw new Error('Expected another inverse credit page');
      return result.next;
    }
    let cursor: string | undefined;
    let start = 0;
    const page = async () => {
      await open(25, start, cursor);
    };
    const report = await checkGrowth(db, {
      name: `Inverse ${middle ? 'middle' : 'first'} page`,
      scales: [64, 512, 4096],
      bounds: { rows: 'constant' as const, blocks: 'constant' as const, statements: 'constant' as const },
      grow: async (_: GrowthDatabase, scale: number, previous: number) => {
        await seedSemanticPopulation(db, unrelated.population, { from: previous * 500, to: scale * 500 });
        await seedSubjectBirths(db, population, { from: previous, to: scale });
      },
      prepare: async (_database, scale) => {
        start = middle ? Math.floor(scale / 2) : 0;
        cursor = undefined;
        // The receiver signs the bookmark with the real release, selection and
        // epoch. No forged cursor or offset query enters the measured operation.
        for (let offset = 0; offset < start; offset += 100)
          cursor = await open(Math.min(100, start - offset), offset, cursor);
        await captureUnforcedIndexes(db, `Inverse ${middle ? 'middle' : 'first'} page`, scale, page, {
          'semantic.subject': 'subject_pkey',
          'semantic.fact': 'fact_pkey',
          'semantic.outbound_link': 'outbound_link_present',
          'semantic.inbound_link': 'inbound_link_present',
        });
      },
      operation: page,
    });
    logGrowthSeeding(report);
    expect(report.samples).toHaveLength(3);
    expect(report.samples.map((sample) => sample.scale)).toEqual([64, 512, 4096]);
  }
}, 60_000);

test('links projection work grows with changed links and stays flat in in-degree', async () => {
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

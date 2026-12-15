import { afterEach, expect, test } from 'bun:test';
import { randomUUID } from 'node:crypto';
import { bundledRelease } from '@rezics/definitions/bundled';
import { createKernel } from '../../src/http/kernel.ts';
import type { Access } from '../../src/request/access.ts';
import { bootstrapRelease, GLOBAL_CONTEXT } from '../../src/semantic/definitions.ts';
import { linkProjection } from '../../src/semantic/links.ts';
import { newId, partitionOf, routeOf } from '../../src/route/route.ts';
import { checkGrowth } from '../support/growth.ts';
import { openIsolatedGrowthDatabase } from '../support/isolated-growth-database.ts';
import {
  assertPublicationHistory,
  seedSubjectPageAnchor,
  subjectPageAxes,
  assertPublicationSourceAccess,
  publicationGrowthPopulation,
} from './support/subject-page-population.ts';
import { createRealAccess } from './real-access.ts';
import type { PublicationStore, PublicationRunner } from './subject-page-local-publication.test.ts';

let mounted: Awaited<ReturnType<typeof openIsolatedGrowthDatabase>> | undefined;
let app: ReturnType<typeof createKernel>;
let real: Awaited<ReturnType<typeof createRealAccess<{ editor: string }>>>;
let access: Access;
let now = new Date();
const clock = () => now;
const scales = [1, 8, 64] as const;
let anchor: string;
let editor: string;
const routeKey = new Uint8Array(32).fill(85);
const tokens = { current: 1, keys: new Map([[1, new Uint8Array(32).fill(86)]]) };
afterEach(async () => {
  const active = mounted;
  mounted = undefined;
  await active?.close();
});
async function post(path: string, body: unknown) {
  const key = randomUUID();
  const send = () =>
    app.handle(
      new Request(`http://kernel.test${path}`, {
        method: 'POST',
        headers: {
          authorization: `Bearer ${real.bearer('editor')}`,
          'content-type': 'application/json',
          'idempotency-key': `"${key}"`,
        },
        body: JSON.stringify(body),
      }),
    );
  let response = await send();
  let value = (await response.json()) as Record<string, any>;
  for (
    let retry = 0;
    retry < 2 &&
    response.status === 503 &&
    value.code === 'overloaded' &&
    value.retryable === true &&
    value.effect_status === 'not_applied';
    retry++
  ) {
    response = await send();
    value = (await response.json()) as Record<string, any>;
  }
  expect([path, response.status, response.status === 200 ? null : value]).toEqual([path, 200, null]);
}
async function setup() {
  mounted = await openIsolatedGrowthDatabase();
  const db = mounted.database;
  now = new Date();
  anchor = newId(0);
  editor = newId(0x185);
  await bootstrapRelease(db.pool, bundledRelease);
  const actions = ['subject:read', 'moderation:hide', 'moderation:takedown'];
  real = await createRealAccess(db.admin, { editor }, actions, { clock });
  for (const action of actions) await real.grant({ route: 0, id: GLOBAL_CONTEXT }, 'editor', action);
  await db.admin.query("UPDATE access.account SET rate_tier='trusted' WHERE route=$1 AND account_id=$2", [
    routeOf(editor),
    editor,
  ]);
  app = createKernel({
    pool: db.pool,
    routeKey,
    tokens,
    clock,
    writeRate: real.writeRate,
    access(config) {
      access = real.access(config);
      return access;
    },
  });
  await seedSubjectPageAnchor(db, anchor);
  // The native Detail read needs coverage of the anchor's actual home,
  // including the Access setup commands committed before this preexisting Book.
  const links = linkProjection(db.pool);
  const home = partitionOf(routeOf(anchor)!);
  for (let page = 0; ; page++) {
    if (page === 200) throw new Error('Semantic links did not reach the publication repair fixture');
    const applied = await links.run(home);
    if (applied.status === 'stopped') throw new Error(`Semantic links stopped: ${applied.reason}`);
    if (applied.status === 'busy') await Bun.sleep(5);
    else if (applied.envelopes === 0) break;
  }
  const read = () => app.handle(new Request(`http://kernel.test/v1/subjects/${anchor}`));
  let response = await read();
  let value = (await response.json()) as Record<string, any>;
  for (
    let retry = 0;
    retry < 2 && response.status === 503 && value.code === 'overloaded' && value.retryable === true;
    retry++
  ) {
    response = await read();
    value = (await response.json()) as Record<string, any>;
  }
  expect([response.status, response.status === 200 ? null : value]).toEqual([200, null]);
  return db;
}

async function drain(runner: PublicationRunner) {
  const seen = new Set<string>();
  for (let page = 0; page < 16384; page++) {
    const step = await runner.step({ limit: 32 });
    expect(step.processed).toBeGreaterThanOrEqual(0);
    expect(step.processed).toBeLessThanOrEqual(32);
    if (step.done) {
      expect(step.next).toBeNull();
      return;
    }
    expect(typeof step.next).toBe('string');
    expect(seen.has(step.next!)).toBe(false);
    seen.add(step.next!);
  }
  throw new Error('Finite focused growth repair did not settle');
}

// Each mode owns a fresh database and drains every seeded home before closing.
for (const mode of ['local', 'current', 'repair'] as const) {
  test(`repair store and current witness reads remain bounded as unrelated state grows (${mode})`, async () => {
    const db = await setup();
    const storePath = '../../src/semantic/subject-page-publication-store.ts';
    const stores = await import(storePath).catch(() => ({}));
    expect(
      typeof (stores as any).createSubjectPagePublicationStore,
      'production store factory, independent of HTTP feed',
    ).toBe('function');
    const repairPath = '../../src/semantic/subject-page-publication.ts';
    const repairs = await import(repairPath).catch(() => ({}));
    expect(typeof (repairs as any).createSubjectPagePublication).toBe('function');
    const store: PublicationStore = (stores as any).createSubjectPagePublicationStore({
      pool: db.pool,
      access,
      clock,
      routeKey,
    });
    const runner: PublicationRunner = (repairs as any).createSubjectPagePublication({
      pool: db.pool,
      access,
      clock,
      routeKey,
    });
    const key = { route: 0, id: anchor };
    await runner.requestRebuild(key);
    await drain(runner);
    expect(await store.readCurrent(key)).toEqual({
      id: anchor,
      labels: [{ language: 'en', value: 'Fixed candidate' }],
      originalLanguage: 'ja',
    });
    const selected = (
      await db.admin.query(
        `SELECT statement_id::text AS id FROM semantic.fact
      WHERE route=0 AND subject_id=$1 AND property='schema:inLanguage'`,
        [anchor],
      )
    ).rows[0].id as string;
    for (const axis of subjectPageAxes) {
      const report = await checkGrowth(db, {
        name: `subject page publication ${mode}: ${axis}`,
        scales,
        captureMode: 'cost-folded',
        warmups: 1,
        repetitions: 3,
        bounds: { rows: 'constant', blocks: 'logarithmic', statements: 'constant' },
        ...publicationGrowthPopulation(
          axis,
          { route: 0, id: anchor },
          {
            ...(mode === 'local' && { writer: { editor, post } }),
            ...(mode === 'repair' && { settleRepair: () => drain(runner) }),
          },
        ),
        operation: async () => {
          if (mode === 'local') {
            now = new Date(now.getTime() + 1000);
            await post(`/v1/subjects/${anchor}/candidates/${selected}:hide`, { reason: 'Bounded public removal' });
            now = new Date(now.getTime() + 1000);
            const restoredAt = now.toISOString();
            await post(`/v1/subjects/${anchor}/candidates/${selected}:restore`, {
              reason: 'Bounded public restoration',
            });
            expect((await store.read(key))?.publicEffectiveAt).toBe(restoredAt);
            expect((await store.readCurrent(key))?.lastModified).toBe(restoredAt);
          } else if (mode === 'current') {
            const current = await store.readCurrent(key);
            expect(current?.id, 'measure a real current positive proof').toBe(anchor);
            expect((await store.read(key))!.witnesses.length).toBeLessThanOrEqual(8);
          } else {
            // Enqueue and all owner/checkpoint/background work are inside the measured sample.
            await runner.requestRebuild(key);
            const step = await runner.step({ limit: 32 });
            expect(step.processed, 'repair must start at the requested anchor').toBe(
              axis === 'population' || axis === 'noindex' ? 2 : 32,
            );
          }
        },
      });
      expect(report.samples.map(({ scale }) => scale)).toEqual([...scales]);
      assertPublicationSourceAccess(report);
      if (mode === 'local') assertPublicationHistory(report);
      for (const sample of report.samples) {
        expect(sample.repetitions).toHaveLength(3);
        const relations = sample.cost.relations;
        expect(Object.keys(relations).some((name) => /subject_page_(publication|component|repair)/.test(name))).toBe(
          true,
        );
        expect(Object.keys(relations).some((name) => /fact|outbound_link/.test(name))).toBe(true);
        expect(
          Object.keys(relations).some((name) => /permission|grant|policy|closure|resource|fence|moderation/.test(name)),
        ).toBe(true);
        expect(Object.values(relations).reduce((sum, value) => sum + value.rows, 0)).toBeGreaterThan(0);
      }
      await runner.requestRebuild(key);
      await drain(runner);
      const current = await store.readCurrent(key);
      expect(current?.id).toBe(anchor);
      if (mode !== 'local') expect(Object.hasOwn(current!, 'lastModified')).toBe(false);
      for (let repeat = 0; repeat < 3; repeat++) {
        expect(await store.readCurrent(key)).toEqual(current);
        expect(await runner.step({ limit: 32 })).toEqual({ processed: 0, next: null, done: true });
      }
    }
  }, 240_000);
}

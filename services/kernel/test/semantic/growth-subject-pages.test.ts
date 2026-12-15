import { afterEach, beforeEach, expect, test } from 'bun:test';
import { bundledRelease } from '@rezics/definitions/bundled';
import { createKernel } from '../../src/http/kernel.ts';
import { setupPresentation } from '../../src/presentation/setup.ts';
import { bootstrapRelease } from '../../src/semantic/definitions.ts';
import { pageSubjectPageCandidates } from '../../src/semantic/subject-page-candidates.ts';
import { checkGrowth } from '../support/growth.ts';
import { openIsolatedGrowthDatabase } from '../support/isolated-growth-database.ts';
import {
  seedSubjectPageAnchor,
  subjectPageAxes,
  assertPublicationSourceAccess,
  publicationGrowthPopulation,
} from './support/subject-page-population.ts';

let mounted: Awaited<ReturnType<typeof openIsolatedGrowthDatabase>> | undefined;
let app: ReturnType<typeof createKernel>;
const scales = [1, 8, 64] as const;
const limit = 4;
const anchor = '00000000-0000-7000-8000-000000000001';
const routeKey = new Uint8Array(32).fill(76);
const tokens = { current: 1, keys: new Map([[1, new Uint8Array(32).fill(77)]]) };

async function setup() {
  mounted = await openIsolatedGrowthDatabase();
  const db = mounted.database;
  await bootstrapRelease(db.pool, bundledRelease);
  await setupPresentation(db.pool);
  app = createKernel({ pool: db.pool, routeKey, tokens });
}
beforeEach(setup, 60_000);
afterEach(async () => {
  const active = mounted;
  mounted = undefined;
  await active?.close();
});

type Publication = {
  requestRebuild(subject: { route: number; id: string }): Promise<void>;
  step(options: { limit: number }): Promise<{ processed: number; next: string | null; done: boolean }>;
};
async function publication(): Promise<Publication> {
  const response = await app.handle(new Request('http://kernel.test/v1/subject-pages?limit=4'));
  expect(response.status, 'production HTTP mounting precedes factory availability').toBe(200);
  const path = '../../src/semantic/subject-page-publication.ts';
  const module = await import(path);
  expect(typeof module.createSubjectPagePublication).toBe('function');
  expect(typeof module.subjectPagePublicationFor).toBe('function');
  const runtime = module.subjectPagePublicationFor(app);
  expect(typeof runtime?.step).toBe('function');
  expect(typeof runtime?.requestRebuild).toBe('function');
  return runtime;
}
async function drain(runtime: Publication) {
  const seen = new Set<string>();
  for (let page = 0; page < 16384; page++) {
    const result = await runtime.step({ limit: 32 });
    expect(result.processed).toBeGreaterThanOrEqual(0);
    expect(result.processed).toBeLessThanOrEqual(32);
    if (result.done) {
      expect(result.next).toBeNull();
      return;
    }
    expect(typeof result.next).toBe('string');
    expect(seen.has(result.next!)).toBe(false);
    seen.add(result.next!);
  }
  throw new Error('Finite growth fixture repair must finish');
}

// Keep checkGrowth's catalog/background accounting, including any maintenance the GET itself starts.
// Its row metric includes Rows Removed by Filter; an empty JSON result proves no bound by itself.
// Each mode owns a fresh database and drains every seeded home before closing.
for (const mode of ['feed', 'repair'] as const) {
  test(`subject page feed cost is bounded per candidate page as subjects and history grow (${mode})`, async () => {
    const db = mounted!.database;
    await seedSubjectPageAnchor(db, anchor);
    const runtime = await publication();
    await runtime.requestRebuild({ route: 0, id: anchor });
    await drain(runtime);
    for (const axis of subjectPageAxes) {
      const report = await checkGrowth(db, {
        name: `subject page ${mode}: ${axis}`,
        scales,
        captureMode: 'cost-folded',
        warmups: 1,
        repetitions: 3,
        bounds: { rows: 'constant', blocks: 'logarithmic', statements: 'constant' },
        ...publicationGrowthPopulation(
          axis,
          { route: 0, id: anchor },
          {
            ...(mode === 'repair' && { settleRepair: () => drain(runtime) }),
          },
        ),
        operation: async () => {
          if (mode === 'feed') {
            const response = await app.handle(new Request(`http://kernel.test/v1/subject-pages?limit=${limit}`));
            expect(response.status, 'cost must measure the real subject-page backend, not an unavailable stub').toBe(
              200,
            );
            const body = (await response.json()) as { subjectPages: unknown[]; next: string | null };
            expect(body.subjectPages.length).toBeLessThanOrEqual(limit);
          } else {
            // Include enqueue, owner reads, checkpoint writes and background work in every repair sample.
            await runtime.requestRebuild({ route: 0, id: anchor });
            const step = await runtime.step({ limit: 32 });
            expect(step.processed, 'repair must start at the requested anchor').toBe(
              axis === 'population' || axis === 'noindex' ? 2 : 32,
            );
          }
        },
      });
      expect(report.samples.map(({ scale }) => scale)).toEqual([...scales]);
      assertPublicationSourceAccess(report);
      for (const sample of report.samples) {
        expect(sample.repetitions).toHaveLength(3);
        // This prevents a route that returns constant empty output without enumerating candidates from passing.
        const subject = sample.cost.relations['semantic.subject'];
        expect(subject, 'candidate examinations must be captured').toBeDefined();
        expect(subject!.rows).toBeGreaterThan(0);
        const relations = Object.keys(sample.cost.relations);
        expect(
          relations.some((name) => /fact|outbound_link/.test(name)),
          'real repair evidence work',
        ).toBe(true);
        expect(
          relations.some((name) => /permission|grant|policy|closure|resource|fence|moderation/.test(name)),
          'actual current owner checks must be captured',
        ).toBe(true);
      }
      await runtime.requestRebuild({ route: 0, id: anchor });
      await drain(runtime);
      if (mode === 'repair' && axis === 'noindex') {
        // The repair operation has not visited this raw feed window yet. Its
        // first GET discovers the missing proofs of the title-only neighbors.
        const { candidates } = await pageSubjectPageCandidates(db.pool, tokens, { partition: 0, size: limit });
        const neighbors = candidates.filter(({ id }) => id !== anchor).map(({ id }) => id);
        expect(neighbors).toHaveLength(limit - 1);
        const first = await app.handle(new Request(`http://kernel.test/v1/subject-pages?limit=${limit}`));
        expect(first.status).toBe(200);
        const { subjectPages } = (await first.json()) as { subjectPages: { id: string }[] };
        expect(subjectPages.map(({ id }) => id)).toEqual([anchor]);
        const pending = await db.admin.query(
          `SELECT count(*)::int AS total FROM semantic.subject_page_repair
           WHERE route=0 AND subject_id=ANY($1::uuid[]) AND state='pending'`,
          [neighbors],
        );
        expect(pending.rows[0].total).toBe(neighbors.length);
        await drain(runtime);
      }
      const response = await app.handle(new Request(`http://kernel.test/v1/subject-pages?limit=${limit}`));
      expect(response.status).toBe(200);
      const body = (await response.json()) as { subjectPages: { id: string; lastModified?: string }[] };
      if (axis === 'noindex') expect(body.subjectPages.map(({ id }) => id)).toEqual([anchor]);
      const old = body.subjectPages.find(({ id }) => id === anchor);
      expect(old, 'converged legal preexisting anchor must return').toBeDefined();
      expect(Object.hasOwn(old!, 'lastModified')).toBe(false);
      for (let repeat = 0; repeat < 3; repeat++) {
        expect(await runtime.step({ limit: 32 })).toEqual({ processed: 0, next: null, done: true });
        const again = await app.handle(new Request(`http://kernel.test/v1/subject-pages?limit=${limit}`));
        expect(again.status).toBe(200);
        expect(((await again.json()) as { subjectPages: unknown[] }).subjectPages).toEqual(body.subjectPages);
      }
    }
  }, 180_000);
}

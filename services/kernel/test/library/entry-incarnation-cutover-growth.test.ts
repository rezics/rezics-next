import { afterAll, beforeAll, expect, test } from 'bun:test';
import type { AccountActor } from '../../src/request/access.ts';
import { cutoverEntryIncarnationsPage } from '../../src/library/entry-incarnation-cutover.ts';
import { maintenancePartitionPage } from '../../src/library/maintenance-route-sweep.ts';
import { createNativeLibraryWorkClient } from './support/native-library-fixture-binding.ts';
import { accountToken } from '../support/admitted-access.ts';
import { deadlineFor } from '../../src/request/deadline.ts';
import {
  assertGrowthAccessPaths,
  checkGrowth,
  openGrowthDatabase,
  type GrowthDatabase,
  type ReportSample,
} from '../support/growth.ts';
import { createProfileEntryFixture, entryKey, type NativeProfileFixture } from './support/profile-entry-fixture.ts';
import { legacy } from './support/entry-incarnation-cutover-runtime.ts';
import { observeRetentionQueries, renewRetentionIdentities } from './support/native-query-observer.ts';

let db: GrowthDatabase, f: NativeProfileFixture;
let client: Awaited<ReturnType<typeof createNativeLibraryWorkClient>>;
let owner: AccountActor, noiseOwner: AccountActor, noiseSubject: string;
const subjects: string[] = [];
type PageWireCost = { rows: number; statements: number; requestBytes: number; responseBytes: number };
let measured = false;
let pageWireCosts: PageWireCost[] = [];
// Query values include native bigint revisions. Preserve their exact decimal representation in this
// supplementary per-page ledger; shared growth capture measures the actual PostgreSQL wire bytes.
function jsonBytes(value: unknown) {
  return Buffer.byteLength(JSON.stringify(value, (_key, item) => (typeof item === 'bigint' ? item.toString() : item)));
}
beforeAll(async () => {
  db = await openGrowthDatabase();
  f = await createProfileEntryFixture({ pool: db.pool, projectLinks: false });
  owner = (await f.identity(['subject:read', 'library_entry:read', 'library_entry:update'], 4095)).actor;
  noiseOwner = (await f.identity(['subject:read', 'library_entry:read', 'library_entry:update'], 4094)).actor;
  noiseSubject = await f.createSubject('game');
  await f.commands.putEntry(noiseOwner, noiseSubject, { state: 'playing' }, entryKey());
  for (let n = 0; n < 101; n++) {
    const subject = await f.createSubject('game');
    subjects.push(subject);
    await f.commands.putEntry(owner, subject, { state: 'playing' }, entryKey());
  }
  subjects.sort();
  client = await createNativeLibraryWorkClient(db.pool);
  await observeRetentionQueries(db.pool, ({ sql, values, result }) => {
    if (measured && /^BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY/i.test(sql))
      pageWireCosts.push({ rows: 0, statements: 0, requestBytes: 0, responseBytes: 0 });
    const page = measured ? pageWireCosts.at(-1) : undefined;
    if (page) {
      page.rows += result.rows.length;
      page.statements++;
      page.requestBytes += Buffer.byteLength(sql) + jsonBytes(values);
      page.responseBytes += jsonBytes(result.rows);
    }
  });
}, 180000);
afterAll(async () => {
  await client?.close();
  await f?.close();
  await db?.close();
});

async function renew() {
  await renewRetentionIdentities(f);
  owner = await f.access.authenticate(await accountToken(owner), { pool: db.pool, deadline: deadlineFor(30000) });
  noiseOwner = await f.access.authenticate(await accountToken(noiseOwner), {
    pool: db.pool,
    deadline: deadlineFor(30000),
  });
}
async function reset(ids = subjects) {
  for (const subject of ids) await legacy(db.pool, owner.accountId, subject);
}
function evidence(name: string, samples: readonly ReportSample[]) {
  assertGrowthAccessPaths(name, samples, ['library.entry', 'core.partition', 'core.receipt', 'access.account']);
  expect(samples).toHaveLength(3);
  for (const sample of samples) {
    expect(sample.cost.plans).toBeGreaterThan(0);
    expect(sample.cost.rows).toBeGreaterThan(0);
    expect(sample.cost.blocks).toBeGreaterThan(0);
    expect(sample.cost.statements).toBeGreaterThan(0);
    expect(sample.cost.controlStatements).toBeGreaterThan(0);
    expect(sample.cost.requestBytes).toBeGreaterThan(0);
    expect(sample.cost.responseBytes).toBeGreaterThan(0);
    expect(sample.cost.relations['core.partition']?.rows ?? 0).toBeGreaterThan(0);
    expect(sample.cost.relations['access.account']?.rows ?? 0).toBeGreaterThan(0);
    expect(sample.occurrenceRepetitions[0]!.statements.length).toBeGreaterThan(0);
    // Charge the source BEGIN, native attempts and intervening transaction controls to each
    // page through the next source BEGIN. Setup is outside the capture; background remains in its own ledger.
    const pages: { rows: number; blocks: number; statements: number }[] = [];
    for (const occurrence of sample.occurrenceRepetitions[0]!.statements) {
      if (/^BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY/i.test(occurrence.statement))
        pages.push({ rows: 0, blocks: 0, statements: 0 });
      const page = pages.at(-1);
      if (page) {
        page.rows += occurrence.rows;
        page.blocks += occurrence.blocks;
        page.statements++;
      }
    }
    expect(pages.length).toBeGreaterThan(0);
    for (const page of pages) {
      expect(page.rows).toBeGreaterThan(0);
      expect(page.blocks).toBeGreaterThan(0);
      expect(page.statements).toBeGreaterThan(0);
    }
    console.log(
      JSON.stringify({ name, scale: sample.scale, pages, backgroundStatements: sample.cost.backgroundStatements ?? 0 }),
    );
  }
}

async function wirePages<T>(count: number, body: () => Promise<T>): Promise<T> {
  pageWireCosts = [];
  measured = true;
  let result: T;
  try {
    result = await body();
  } finally {
    measured = false;
  }
  expect(pageWireCosts).toHaveLength(count);
  for (const page of pageWireCosts) {
    expect(page.rows).toBeGreaterThan(0);
    expect(page.statements).toBeGreaterThan(0);
    expect(page.requestBytes).toBeGreaterThan(0);
    expect(page.responseBytes).toBeGreaterThan(0);
  }
  console.log(JSON.stringify({ nativePageWireCosts: pageWireCosts }));
  return result;
}

test('dense cutover, a native serialization retry and nonlegacy pages stay bounded at 64/512/4096 unrelated live entries', async () => {
  // One real SQLSTATE 40001 before native COMMIT, tracked by a nontransactional test sequence.
  // The sequence is test fault control, not a row/identity/authority producer.
  await db.admin.query(`CREATE SEQUENCE public.cutover_retry;
    CREATE FUNCTION public.cutover_retry_once() RETURNS trigger LANGUAGE plpgsql AS $$
    BEGIN IF nextval('public.cutover_retry') = 1 THEN
      RAISE EXCEPTION 'cutover native serialization retry' USING ERRCODE='40001';
    END IF; RETURN NEW; END $$;
    CREATE TRIGGER cutover_retry BEFORE UPDATE OF incarnation_id ON library.entry
      FOR EACH ROW WHEN (NEW.incarnation_id IS NOT NULL) EXECUTE FUNCTION public.cutover_retry_once()`);
  try {
    const report = await checkGrowth(db, {
      name: 'entry incarnation raw dense and sparse pages against independently growing live entries',
      scales: [64, 512, 4096],
      repetitions: 1,
      bounds: { rows: 'constant', statements: 'constant', blocks: 'logarithmic' },
      byteBounds: { requestBytes: 'constant', responseBytes: 'constant' },
      async grow(_db, scale, previous) {
        for (let n = previous; n < scale; n++) {
          if (n % 20 === 0) await renew();
          // Each row enters through native identity/grant/profile/source admission. No payload seeding.
          const unrelated = (await f.identity(['subject:read', 'library_entry:update'], 4094)).actor;
          await f.commands.putEntry(unrelated, noiseSubject, { state: 'playing' }, entryKey());
        }
      },
      async prepare() {
        await reset();
        await db.admin.query('ALTER SEQUENCE public.cutover_retry RESTART WITH 1');
      },
      async warmup() {},
      async operation() {
        await wirePages(3, async () => {
          const first = await cutoverEntryIncarnationsPage(
            { pool: db.pool, client },
            { partition: 4095, after: null, limit: 100 },
          );
          expect(first.examined).toBe(100);
          expect(first.stamped).toBe(100);
          expect(first.pending).toBe(0);
          expect(first.next).not.toBeNull();
          const tail = await cutoverEntryIncarnationsPage(
            { pool: db.pool, client },
            { partition: 4095, after: first.next, limit: 100 },
          );
          expect(tail.examined).toBe(1);
          expect(tail.stamped).toBe(1);
          expect(tail.next).toBeNull();
          const nonlegacy = await cutoverEntryIncarnationsPage(
            { pool: db.pool, client },
            { partition: 4095, after: null, limit: 100 },
          );
          expect(nonlegacy.examined).toBe(100);
          expect(nonlegacy.stamped).toBe(0);
          for (const page of [first, tail, nonlegacy])
            expect(Buffer.byteLength(JSON.stringify(page))).toBeLessThanOrEqual(4096);
        });
      },
    });
    evidence(report.name, report.samples);
    expect(report.samples.at(-1)!.relationSizes['library.entry']!.relpages).toBeGreaterThan(8);
    for (const sample of report.samples) expect(sample.cost.failedStatements?.['40001'] ?? 0).toBeGreaterThan(0);
  } finally {
    await db.admin.query(
      'DROP TRIGGER cutover_retry ON library.entry; DROP FUNCTION public.cutover_retry_once(); DROP SEQUENCE public.cutover_retry',
    );
  }
}, 900000);

test('native route discovery and sparse cutover pages stay bounded at 64/512/4096 independently growing native command receipts', async () => {
  const report = await checkGrowth(db, {
    name: 'entry incarnation sparse cutover against independently growing native receipt history',
    scales: [64, 512, 4096],
    repetitions: 1,
    bounds: { rows: 'constant', statements: 'constant', blocks: 'logarithmic' },
    byteBounds: { requestBytes: 'constant', responseBytes: 'constant' },
    async grow(_db, scale, previous) {
      for (let n = previous; n < scale; n++) {
        if (n % 20 === 0) await renew();
        const current = await f.commands.readEntry(noiseOwner, noiseSubject);
        await f.commands.putEntry(
          noiseOwner,
          noiseSubject,
          { state: 'playing', revision: current.revision, incarnationId: current.incarnationId! },
          entryKey(),
        );
      }
    },
    async prepare() {
      await reset([subjects.at(-1)!]);
    },
    async warmup() {},
    async operation() {
      await wirePages(2, async () => {
        const read = (partition: number, after: string | null) =>
          cutoverEntryIncarnationsPage({ pool: db.pool, client }, { partition, after, limit: 100 });
        const first = await maintenancePartitionPage(db.pool, 'entry', 4095, null, read);
        expect(first).toMatchObject({ examined: 100, stamped: 0, pending: 0, nextPartition: 4095 });
        expect(first.next).not.toBeNull();
        const tail = await maintenancePartitionPage(db.pool, 'entry', first.nextPartition, first.next, read);
        expect(tail).toEqual({ examined: 1, stamped: 1, pending: 0, next: null, nextPartition: 4096 });
      });
    },
  });
  evidence(report.name, report.samples);
}, 900000);

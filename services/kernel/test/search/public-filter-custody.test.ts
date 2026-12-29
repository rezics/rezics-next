import interruptedOpenPit from '../../src/search/interrupted-open-pit.sql';
import { afterAll, expect, test } from 'bun:test';
import { drainReleasedPublicationPit } from '../../src/search/publication-proof-copy.ts';
import { encodePageWork, tree } from '../../src/search/public-filter-codec.ts';
import { completeBookContinuationWindow, pageControls } from '../../src/search/book-page-controls.ts';
import { readPopulationTerminals } from '../../src/search/public-filter-preparation-segment.ts';
import { explainPlanEntries, walkPlanTree } from '../support/growth-plan-walk.ts';
import { createPool, type NativeReadQueryConfig } from '../../src/database/pool.ts';
import { claimDuePublicClose, readPublicClose, retainPublicClose } from '../../src/search/public-preparation-store.ts';
import { createOpenSearch } from '../../src/search/opensearch.ts';
import { observeSql } from '../content/support/sql-observer.ts';
import {
  createPublicFilterCustody,
  readGenerationPublicationCustody,
  readPublicFilterConsumerCustody,
  stepRetainedTargetErasure,
  withDiscoveryRepairCustody,
} from '../../src/search/public-filter-custody.ts';
import type { CustodyDefinition } from '../../src/search/public-filter-custody-contract.ts';
import { releaseDigest, RELEASE_FORMAT, RELEASE_LIMITS, releaseAdmission, validateRelease } from '@rezics/definitions';
import { bundledRelease } from '@rezics/definitions/bundled';
import { composeSearchNativePorts } from '../../src/composition/search-native.ts';
import { compilePublicFilterConsumerCapture } from '../../src/search/public-filter-consumer.ts';
import { createKernel } from '../../src/http/kernel.ts';
import { GLOBAL_CONTEXT } from '../../src/semantic/definitions.ts';
import { newId } from '../../src/route/route.ts';
import { createRealAccess } from '../semantic/real-access.ts';
import { openGrowthDatabase, capture, costOf, checkGrowth, assertGrowthAccessPaths } from '../support/growth.ts';

const pool = createPool(process.env.DATABASE_URL!);
const search = createOpenSearch(process.env.OPENSEARCH_URL!);
const prefix = `custody-${crypto.randomUUID().slice(0, 8)}`;
const indices: string[] = [];
const context = () => ({ deadline: Date.now() + 60_000 });
const cut = () => ({ observation: crypto.randomUUID() });
const registry = createPublicFilterCustody(pool);
afterAll(async () => {
  await registry.close();
  for (const index of indices) await search.request('DELETE', `/${index}`);
  await pool.end();
});
// These records exercise the trusted producer boundary only, never Source/Access permission.
function definition(partition = 7): CustodyDefinition {
  const release: CustodyDefinition['meaning']['release'] = {
    format: RELEASE_FORMAT,
    catalogue: { id: 'boundary', version: '1' },
    generator: { name: 'fixture', version: '1' },
    prefixes: {},
    types: {
      'schema:Book': {
        iri: 'https://schema.org/Book',
        labels: { en: 'Book' },
        mappings: [],
        bases: [],
        properties: [],
        facets: [],
      },
    },
    properties: {},
  };
  return {
    source: { id: crypto.randomUUID(), partition, epoch: 1, configuration: 'native-boundary-fixture' },
    readDefinition: crypto.randomUUID(),
    meaning: { digest: releaseDigest(release), release },
    capture: { filterDocument: undefined, text: undefined, sort: 'id', size: 20, after: [null, 'key'] },
    dependencyKeys: [{ kind: 'order', order: 'id' }],
  };
}
async function target(suffix = '') {
  const index = `${prefix}-${indices.length}${suffix}`;
  await search.request('PUT', `/${index}`, { settings: { number_of_shards: 1, number_of_replicas: 0 } });
  indices.push(index);
  const settings = await search.request<Record<string, { settings: { index: { uuid: string } } }>>(
    'GET',
    `/${index}/_settings`,
  );
  return { index, uuid: settings.body[index]!.settings.index.uuid };
}
async function setup(suffix?: string, partition = 7) {
  const physical = await target(suffix);
  const input = {
    definition: definition(partition),
    physicalTarget: physical.index,
    consumerGeneration: '1',
    projectionGeneration: '1',
  };
  const registered = await registry.register(input, search, context());
  expect(registered.status).toBe('registered');
  if (registered.status !== 'registered') throw new Error(registered.reason);
  expect(registered.consumer.incarnation).toBe(physical.uuid);
  const covered = cut();
  const opened = await registry.openPit(
    { registration: registered.registration, covered, keepAliveMs: 300_000 },
    search,
    context(),
  );
  expect(opened.status).toBe('retained');
  if (opened.status !== 'retained') throw new Error(opened.reason);
  return { ...registered, queried: opened.queried, covered, input, physical };
}
async function append(
  queried: Parameters<typeof registry.acquire>[0],
  rows = [{ original: 'original', terminal: 'terminal' }],
) {
  const acquired = await registry.acquire(queried, context());
  expect(acquired.status).toBe('acquired');
  if (acquired.status !== 'acquired') throw new Error(acquired.reason);
  const execution = { id: crypto.randomUUID(), start: cut(), ownRows: rows };
  if (queried.snapshot.kind === 'pit') {
    const actual = await search.request<{ _shards: { failed: number }; timed_out: boolean }>('POST', '/_search', {
      size: 0,
      pit: { id: queried.snapshot.pit, keep_alive: '5m' },
    });
    expect(actual.body._shards.failed).toBe(0);
    expect(actual.body.timed_out).toBe(false);
  }
  try {
    const result = await registry.appendExecution({ use: acquired.use, execution }, context());
    expect(result.status).toBe('appended');
  } finally {
    await registry.release(acquired.use, context());
  }
  return execution;
}

async function checkOrdinaryPitCommit(fault: 'before' | 'after' | 'deadline') {
  const f = await setup(undefined, 0);
  const covered = cut();
  const trace = observeSql(pool);
  let opened: string | undefined;
  let deleted = 0;
  const observed: typeof search = {
    ...search,
    async request<T>(...args: Parameters<typeof search.request>) {
      const [method, path] = args;
      const response = await search.request<T>(...args);
      if (method === 'POST' && path.includes('/_search/point_in_time')) {
        opened = (response.body as { pit_id: string }).pit_id;
      }
      if (method === 'DELETE') {
        const { pits } = response.body as { pits: { pit_id: string; successful: boolean }[] };
        expect(pits.length === 1 && pits[0]!.pit_id === opened && pits[0]!.successful).toBe(true);
        deleted++;
      }
      return response;
    },
  };
  try {
    const commit = { statement: 'COMMIT' };
    if (fault === 'deadline') trace.hold(commit, 'after');
    else trace.armFault({ match: commit, boundary: fault, error: new Error('Lost retention COMMIT') });
    const result = await registry.openPit(
      { registration: f.registration, covered, keepAliveMs: 60_000 },
      observed,
      fault === 'deadline' ? { deadline: Date.now() + 2_000 } : context(),
    );
    // Release any late reply before recovering through the independent native owner.
    await trace.close();
    expect(result.status).toBe('unavailable');
    expect('reason' in result && result.reason).toBe(fault === 'deadline' ? 'deadline' : 'owner_unavailable');
    // A transport failure also spends the attempted rollback on the retired checkout.
    expect(new Set(trace.records.map((record) => record.connectionId)).size).toBe(1);
    expect(trace.records.length).toBe(7);
    expect(result.cost).toMatchObject({ statements: fault === 'deadline' ? 7 : 8, engineRequests: 3 });
    const recovered = await readGenerationPublicationCustody(pool, f.consumer, 0, context(), undefined, {
      bootstrap: covered,
      snapshot: 'pit',
    });
    if (!('queried' in recovered)) throw new Error('Missing original registration');
    const q = recovered.queried;
    if (fault === 'before') {
      // Only the injector knows COMMIT never reached PostgreSQL. The opener must
      // treat the lost reply exactly as it treats a successful but unseen commit.
      if (!opened || q !== null) throw new Error('Expected one unretained physical PIT');
      expect(deleted).toBe(0);
      await observed.request('DELETE', '/_search/point_in_time', { pit_id: [opened] });
      return;
    }
    if (q?.snapshot.kind !== 'pit') throw new Error('Missing committed observation');
    try {
      expect(q.snapshot.pit === opened).toBe(true);
      const acquired = await registry.acquire(q, context());
      if (acquired.status !== 'acquired') throw new Error('Missing retained use');
      try {
        // Recovery and acquisition alone cannot detect a deleted engine reader.
        const probe = await search
          .request<{ _shards: { failed: number }; timed_out: boolean }>(
            'POST',
            '/_search',
            { size: 0, pit: { id: q.snapshot.pit } },
            { query: { allow_partial_search_results: false } },
          )
          .catch(() => undefined);
        expect(probe?.body._shards.failed).toBe(0);
        expect(probe?.body.timed_out).toBe(false);
        expect(deleted).toBe(0);
      } finally {
        expect((await registry.release(acquired.use, context())).status).toBe('released');
      }
    } finally {
      expect((await registry.closeObservation(q, observed, context())).status).toBe('closed');
    }
    expect(deleted).toBe(1);
  } finally {
    await trace.close();
    await registry.closeObservation(f.queried, search, context());
  }
}

test(
  'ordinary PIT retention preserves the committed reader after a lost COMMIT reply',
  () => checkOrdinaryPitCommit('after'),
  120_000,
);
test(
  'ordinary PIT retention treats a transport failure before COMMIT reaches PostgreSQL as uncertain',
  () => checkOrdinaryPitCommit('before'),
  120_000,
);
test(
  'ordinary PIT retention cannot delete a reader when COMMIT outlives the deadline',
  () => checkOrdinaryPitCommit('deadline'),
  120_000,
);

test('a lost opening can recover only its unique expired unclaimed receipt at this exact cut', async () => {
  const f = await setup(undefined, 0);
  const expired = Date.now() + 600_000;
  const find = (now: number, covered = f.covered) =>
    interruptedOpenPit.run(pool, {
      partition_no: 0,
      registration: f.registration.id,
      covered: JSON.stringify(tree(covered, 'value')),
      now_ms: String(now),
    });
  try {
    expect(await find(Date.now())).toBeFalsy();
    expect(await find(expired, cut())).toBeFalsy();
    expect((await find(expired))?.observation).toBe(f.queried.snapshot.observation);
    const second = await registry.openPit(
      { registration: f.registration, covered: f.covered, keepAliveMs: 300_000 },
      search,
      context(),
    );
    if (second.status !== 'retained') throw new Error(second.reason);
    try {
      expect(await find(expired)).toBeFalsy();
    } finally {
      await registry.closeObservation(second.queried, search, context());
    }
  } finally {
    await registry.closeObservation(f.queried, search, context());
  }
  expect(await find(expired)).toBeFalsy();
});

test('publication retires only confirmed, expired, childless PIT receipts on its registration', async () => {
  const f = await setup(undefined, 0);
  const open = async (keepAliveMs: number) => {
    const pit = await registry.openPit(
      { registration: f.registration, covered: f.covered, keepAliveMs },
      search,
      context(),
    );
    if (pit.status !== 'retained') throw new Error(pit.reason);
    return pit.queried;
  };
  const first = await open(600);
  const second = await open(600);
  const executed = await open(1000);
  const future = await open(300_000);
  const leased = await open(300_000);
  const live = await registry.acquire(leased, context());
  if (live.status !== 'acquired' || leased.snapshot.kind !== 'pit') throw new Error('Expected original PIT lease');
  const physicalPit = leased.snapshot.pit;
  const other = await setup(undefined, 0);
  const retained = (observation: string) =>
    pool.query('SELECT state FROM search.public_filter_observation WHERE (partition_no,observation)=(0,$1)', [
      observation,
    ]);
  try {
    await append(executed);
    for (const q of [first, second, executed, future]) {
      expect((await registry.closeObservation(q, search, context())).status).toBe('closed');
    }
    await Bun.sleep(1050);
    const own = f.queried.snapshot.observation;
    const drain = async () => (await drainReleasedPublicationPit(pool, f.registration.id, own, Date.now(), 8)).changed;
    // Each native DELETE spends one ledger item: two released physical receipts and their two roots.
    for (let item = 0; item < 4; item++) expect(await drain()).toBe(true);
    expect(await drain()).toBe(false);
    for (const q of [first, second]) {
      expect((await retained(q.snapshot.observation)).rowCount).toBe(0);
      expect(
        (
          await pool.query('SELECT id FROM search.public_filter_pit WHERE (partition_no,observation)=(0,$1)', [
            q.snapshot.observation,
          ])
        ).rowCount,
      ).toBe(0);
    }
    expect((await retained(executed.snapshot.observation)).rows[0]?.state).toBe('closed');
    expect((await retained(future.snapshot.observation)).rows[0]?.state).toBe('closed');
    expect((await retained(other.queried.snapshot.observation)).rows[0]?.state).toBe('open');
    expect((await retained(leased.snapshot.observation)).rows[0]?.state).toBe('open');
    const physical = await search.request<{ _shards: { failed: number } }>('POST', '/_search', {
      size: 0,
      pit: { id: physicalPit, keep_alive: '1m' },
    });
    expect(physical.body._shards.failed).toBe(0);
    const use = await registry.acquire(f.queried, context());
    if (use.status !== 'acquired') throw new Error(use.reason);
    expect((await registry.release(use.use, context())).status).toBe('released');
  } finally {
    await registry.release(live.use, context());
    await registry.closeObservation(leased, search, context());
    await registry.closeObservation(f.queried, search, context());
    await registry.closeObservation(other.queried, search, context());
  }
});

test('close recovery fences the serving lease and deletes only the retained native PIT', async () => {
  const { queried } = await setup();
  if (queried.snapshot.kind !== 'pit') throw new Error('Expected native PIT');
  const { observation, pit } = queried.snapshot;
  const enginePits = async () =>
    (await search.request<{ pits: { pit_id: string }[] }>('GET', '/_search/point_in_time/_all')).body.pits.map(
      (row) => row.pit_id,
    );
  try {
    const serving = await retainPublicClose(pool, prefix, queried, context().deadline);
    if (serving.status !== 'claimed') throw new Error('Expected first close lease');
    expect((await retainPublicClose(pool, prefix, queried, context().deadline)).status).toBe('retained');
    expect(await claimDuePublicClose(pool, prefix, context().deadline)).toBeUndefined();
    const expired = await pool.query(
      `UPDATE search.public_preparation SET due_at=0,lease_until=0
       WHERE partition_no=0 AND kind='close' AND locator->>'observation'=$1 RETURNING prefix,id`,
      [observation],
    );
    expect(expired.rows[0].prefix).not.toBe(prefix);
    const winners = (
      await Promise.all([
        claimDuePublicClose(pool, prefix, context().deadline),
        claimDuePublicClose(pool, prefix, context().deadline),
      ])
    ).filter((receipt) => receipt !== undefined);
    expect(winners).toHaveLength(1);
    await serving.complete();
    const row = await pool.query('SELECT revision FROM search.public_preparation WHERE partition_no=0 AND id=$1', [
      expired.rows[0].id,
    ]);
    expect(row.rows[0]?.revision).toBe('2');
    const receipt = winners[0]!;
    const original = await readPublicClose(pool, receipt.locator, context().deadline);
    expect(original).toEqual(queried);
    expect(await enginePits()).toContain(pit);
    expect((await registry.closeObservation(original!, search, context())).status).toBe('closed');
    await receipt.complete();
    expect(await enginePits()).not.toContain(pit);
    expect(
      (await pool.query('SELECT 1 FROM search.public_preparation WHERE partition_no=0 AND id=$1', [expired.rows[0].id]))
        .rowCount,
    ).toBe(0);
  } finally {
    await registry.closeObservation(queried, search, context());
    await pool.query(
      "DELETE FROM search.public_preparation WHERE partition_no=0 AND kind='close' AND locator->>'observation'=$1",
      [observation],
    );
  }
}, 60_000);

test('expired preparation custody is usable only inside the original native repair', async () => {
  const { registration, queried } = await setup('-discovery-g3');
  const bootstrap = `0:${crypto.randomUUID()}`;
  try {
    await pool.query(
      `UPDATE search.public_filter_observation SET expires_at=0,consumer_bootstrap=$3,consumer_work='{}'
       WHERE (partition_no,observation)=($1,$2)`,
      [registration.partition, queried.snapshot.observation, bootstrap],
    );
    const read = () => readPublicFilterConsumerCustody(pool, { queried }, context());
    expect(await read()).toMatchObject({ reason: 'observation_lost' });
    expect(await registry.acquire(queried, context())).toMatchObject({ reason: 'observation_lost' });
    expect(await withDiscoveryRepairCustody(queried, `0:${crypto.randomUUID()}`, read)).toMatchObject({
      reason: 'observation_lost',
    });
    await withDiscoveryRepairCustody(queried, bootstrap, async () => {
      expect(await read()).toMatchObject({ status: 'found' });
      const use = await registry.acquire(queried, context());
      expect(use.status).toBe('acquired');
      if (use.status === 'acquired') await registry.release(use.use, context());
    });
    expect(await read()).toMatchObject({ reason: 'observation_lost' });
  } finally {
    await registry.closeObservation(queried, search, context());
  }
});

test('an exact registration replays while a concurrent transaction owns the target row', async () => {
  const { input, physical, registration, queried } = await setup();
  const writer = await pool.connect();
  try {
    await writer.query('BEGIN');
    await writer.query(
      'SELECT 1 FROM search.public_filter_target WHERE partition_no=$1 AND physical_target=$2 FOR UPDATE',
      [registration.partition, physical.index],
    );
    const replay = await registry.register(input, search, { deadline: Date.now() + 2000 });
    expect(replay).toMatchObject({ status: 'registered', registration, consumerWork: null, cost: { resultWrites: 0 } });
  } finally {
    try {
      await writer.query('ROLLBACK');
    } finally {
      writer.release();
      await registry.closeObservation(queried, search, context());
    }
  }
});

test('concurrent copies on one target enroll every retained observation', async () => {
  const { registration, physical, queried } = await setup();
  const copyRevision = async () =>
    Number(
      (
        await pool.query(
          'SELECT copy_revision FROM search.retained_copy_directory WHERE partition_no=$1 AND physical_target=$2',
          [registration.partition, physical.index],
        )
      ).rows[0].copy_revision,
    );
  const revision = await copyRevision();
  const copies = await Promise.all(
    Array.from({ length: 4 }, () =>
      registry.openPit({ registration, covered: cut(), keepAliveMs: 300_000 }, search, context()),
    ),
  );
  try {
    expect(copies.map((copy) => copy.status)).toEqual(Array(4).fill('retained'));
    expect(await copyRevision()).toBe(revision + copies.length);
  } finally {
    for (const copy of copies)
      if (copy.status === 'retained') await registry.closeObservation(copy.queried, search, context());
    await registry.closeObservation(queried, search, context());
  }
});

test('native interrupted prepared builds replay one fixed segment and read exact deep output windows with linear byte growth', async () => {
  const resumed = createPublicFilterCustody(pool);
  const samples: { count: number; bytes: number; rows: number }[] = [];
  try {
    for (const [scale, count] of [100, 500, 1000].entries()) {
      const n = await setup();
      const build = crypto.randomUUID();
      const generation = BigInt(scale + 1);
      const expected: unknown[] = [];
      const cost = { bytes: 0, rows: 0 };
      const charge = (result: { cost: { bytes: number; rows: number } }) => {
        cost.bytes += result.cost.bytes;
        cost.rows += result.cost.rows;
      };
      let rawCount = 0;
      let outputCount = 0;
      let after: readonly (string | number | null)[] | undefined;
      let interrupted = false;
      while (rawCount < count) {
        const end = Math.min(count, rawCount + 100);
        const expectedOutputCount = outputCount;
        const entries = [];
        for (let ordinal = rawCount; ordinal < end; ordinal++) {
          const selected = ordinal % 4 !== 0;
          const outputOrdinal = selected ? outputCount++ : null;
          const hit = { id: `${build}:${ordinal}`, sort: [ordinal] };
          const entry = {
            rawOrdinal: ordinal,
            outputOrdinal,
            payload: { hit, owner: { original: hit.id, terminal: `${build}:owner:${ordinal % 17}` } },
          };
          entries.push(entry);
          if (selected) expected.push(hit);
        }
        const nextAfter = [end - 1] as const;
        const request = {
          registration: n.registration,
          consumer: n.consumer,
          build,
          generation,
          expected: { rawCount, outputCount: expectedOutputCount, after },
          entries,
          after: nextAfter,
          rawExhausted: end === count && count < 1000,
        };
        // The producer loses its reply after the committed first segment.
        const first = await registry.appendPreparationSegment(request, context());
        expect(first.status).toBe('appended');
        if (first.status !== 'appended') throw new Error(first.status);
        charge(first);
        if (!interrupted) {
          const replay = await resumed.appendPreparationSegment(request, context());
          expect(replay.status).toBe('replayed');
          if (replay.status !== 'replayed') throw new Error(replay.status);
          charge(replay);
          const frontier = await resumed.readPreparationFrontier(
            { registration: n.registration, build, generation },
            context(),
          );
          expect(frontier.status).toBe('found');
          if (frontier.status !== 'found') throw new Error(frontier.reason);
          expect(frontier.frontier.rawCount).toBe(end);
          expect(frontier.frontier.outputCount).toBe(outputCount);
          expect(frontier.frontier.after).toEqual(nextAfter);
          interrupted = true;
        }
        rawCount = end;
        after = nextAfter;
      }
      const key = { partition: n.registration.partition, registration: n.registration.id, build, generation };
      const prior = await readPopulationTerminals(pool.query.bind(pool), key, count - 100, count - 56);
      expect(prior).toEqual(Array.from({ length: 44 }, (_, offset) => `${build}:owner:${(count - 100 + offset) % 17}`));
      expect(await readPopulationTerminals(pool.query.bind(pool), key, count - 1, count + 1)).toBeNull();
      if (count === 1000) {
        const boundary = {
          registration: n.registration,
          consumer: n.consumer,
          build,
          generation,
          expected: { rawCount, outputCount, after },
          after,
          rawExhausted: true,
        };
        const entries = [
          {
            rawOrdinal: rawCount,
            outputOrdinal: null,
            payload: { hit: { id: 'extra' }, owner: { original: 'extra', terminal: 'extra' } },
          },
        ];
        const ordinary = await resumed.appendPreparationSegment({ ...boundary, entries }, context());
        expect(ordinary.status).toBe('unready');
        const forged = await resumed.appendPreparationSegment(
          { ...boundary, entries, populationJob: crypto.randomUUID() },
          context(),
        );
        expect(forged.status).not.toBe('appended');
        await expect(
          pool.query(
            `INSERT INTO search.public_filter_preparation_segment
          (partition_no,registration,build,generation,raw_ordinal,output_ordinal,payload)
          VALUES($1,$2,$3,$4,1000,NULL,'{}')`,
            [n.registration.partition, n.registration.id, build, generation.toString()],
          ),
        ).rejects.toThrow();
        const exhausted = await resumed.appendPreparationSegment({ ...boundary, entries: [] }, context());
        expect(exhausted.status).toBe('appended');
      }
      const retained = await resumed.retainPreparedSegments(
        {
          registration: n.registration,
          covered: n.covered,
          build,
          generation,
          rawCount,
          outputCount,
          expiresAt: Date.now() + 60_000,
        },
        context(),
      );
      expect(retained.status).toBe('retained');
      if (retained.status !== 'retained') throw new Error(retained.reason);
      charge(retained);
      const completed = await resumed.completePreparationBuild(
        { queried: retained.queried, rawCount, outputCount },
        context(),
      );
      expect(completed.status).toBe('complete');
      if (completed.status !== 'complete') throw new Error(completed.status);
      charge(completed);
      const acquired = await resumed.acquire(retained.queried, context());
      expect(acquired.status).toBe('acquired');
      if (acquired.status !== 'acquired') throw new Error(acquired.reason);
      charge(acquired);
      try {
        const firstWindow = await resumed.readPreparedWindow(
          { queried: retained.queried, use: acquired.use, afterOutputOrdinal: 0, size: 13 },
          context(),
        );
        expect(firstWindow.status).toBe('ready');
        if (firstWindow.status !== 'ready') throw new Error('Prepared first window is unavailable');
        expect(firstWindow.hits).toEqual(expected.slice(0, 13));
        charge(firstWindow);
        const deepStart = Math.max(0, outputCount - 11);
        const deepWindow = await resumed.readPreparedWindow(
          { queried: retained.queried, use: acquired.use, afterOutputOrdinal: deepStart, size: 7 },
          context(),
        );
        expect(deepWindow.status).toBe('ready');
        if (deepWindow.status !== 'ready') throw new Error('Prepared deep window is unavailable');
        expect(deepWindow.hits).toEqual(expected.slice(deepStart, deepStart + 7));
        charge(deepWindow);
      } finally {
        const released = await resumed.release(acquired.use, context());
        expect(released.status).toBe('released');
        if (released.status !== 'released') throw new Error(released.reason);
        charge(released);
      }
      const stored = await pool.query<{ raw_count: number; output_count: number; rows: number }>(
        `SELECT p.raw_count,p.output_count,count(s.raw_ordinal)::integer AS rows
         FROM search.public_filter_prepared p
         LEFT JOIN search.public_filter_preparation_segment s
           ON (s.partition_no,s.registration,s.build,s.generation)=
              (p.partition_no,p.registration,p.build,p.generation)
         WHERE (p.partition_no,p.registration,p.build,p.generation)=($1,$2,$3,$4::numeric)
         GROUP BY p.raw_count,p.output_count`,
        [n.registration.partition, n.registration.id, build, generation.toString()],
      );
      expect(stored.rows).toEqual([{ raw_count: count, output_count: expected.length, rows: count }]);
      await resumed.closeObservation(retained.queried, search, context());
      await resumed.retire(n.registration, context());
      let erasureAfter: string | null = null;
      for (;;) {
        const erasure = await stepRetainedTargetErasure(
          pool,
          { partition: n.registration.partition, physicalTarget: n.physical.index, after: erasureAfter },
          search,
          context(),
        );
        if (erasure.state === 'pending') throw new Error(`Prepared fixture erasure held: ${erasure.reason}`);
        if (erasure.state === 'complete') break;
        erasureAfter = erasure.after;
      }
      samples.push({ count, ...cost });
    }
  } finally {
    await resumed.close();
  }
  expect(samples.map(({ count }) => count)).toEqual([100, 500, 1000]);
  expect(samples[2]!.bytes).toBeLessThan(samples[0]!.bytes * 18);
  expect(samples[2]!.rows).toBeLessThan(samples[0]!.rows * 18);
}, 120_000);

test('real migrated durable custody preserves immutable definition observation cut and each exact execution across process recovery and rejects tuple mutation unknown execution expiry closed or replaced registrations without borrowing live coverage', async () => {
  const n = await setup();
  expect(await registry.register(n.input, search, context())).toMatchObject({
    status: 'registered',
    registration: n.registration,
    consumerWork: null,
    cost: { engineRequests: 1, resultWrites: 0 },
  });
  const a = await append(n.queried);
  const b = await append(n.queried, [{ original: 'other-original', terminal: 'other-terminal' }]);
  const c = await append(n.queried, []);
  (n.input.definition.capture.after as (string | null)[])[1] = 'mutated';
  Object.assign(n.input.definition.source, { configuration: 'mutated' });
  const modulePath = new URL('../../src/search/public-filter-custody.ts', import.meta.url).pathname;
  const child = Bun.spawn(
    [
      process.execPath,
      '--eval',
      `
    import { Pool } from 'pg'; import { readPublicFilterConsumerCustody } from ${JSON.stringify(modulePath)};
    const pool = new Pool({connectionString: process.env.DATABASE_URL, max:1});
    const result = await readPublicFilterConsumerCustody(pool, JSON.parse(process.env.CUSTODY_REQUEST), {deadline:Date.now()+60000});
    console.log(JSON.stringify(result)); await pool.end();
  `,
    ],
    {
      env: { ...process.env, CUSTODY_REQUEST: JSON.stringify({ queried: n.queried, execution: a.id }) },
      stdout: 'pipe',
      stderr: 'pipe',
    },
  );
  const recoveredResult = JSON.parse(await new Response(child.stdout).text());
  expect(await child.exited).toBe(0);
  expect(recoveredResult.execution).toEqual(a);
  const recovered = createPublicFilterCustody(pool);
  for (const execution of [a, b, c]) {
    const joined = await readPublicFilterConsumerCustody(
      pool,
      { queried: n.queried, execution: execution.id },
      context(),
    );
    expect(joined.status).toBe('found');
    if (joined.status !== 'found') throw new Error(joined.reason);
    expect(joined.execution).toEqual(execution);
    expect(joined.covered).toEqual(n.covered);
    expect(joined.definition.capture.after).toEqual([null, 'key']);
    expect(joined.definition.source.configuration).toBe('native-boundary-fixture');
    expect(joined.cost.statements).toBe(1);
    expect(joined.cost.rows).toBeGreaterThan(0);
  }
  const diagnostic = await recovered.read({ queried: n.queried }, context());
  expect(diagnostic.status === 'found' && diagnostic.execution).toBeNull();
  expect(await recovered.read({ queried: n.queried, execution: crypto.randomUUID() }, context())).toMatchObject({
    status: 'unready',
    reason: 'execution_missing',
  });
  for (const queried of [
    { ...n.queried, consumer: { ...n.consumer, projectionGeneration: 'other' } },
    { ...n.queried, snapshot: { ...n.queried.snapshot, pit: 'invented' } },
    {
      ...n.queried,
      snapshot: {
        kind: 'prepared' as const,
        observation: n.queried.snapshot.observation,
        build: 'invented',
        generation: 1n,
      },
    },
  ])
    expect((await recovered.read({ queried }, context())).status).toBe('unready');
  const other = await setup();
  expect((await recovered.read({ queried: other.queried, execution: a.id }, context())).status).toBe('unready');
  expect((await recovered.register(n.input, search, context())).status).toBe('unready');
  const live = await recovered.openPit(
    { registration: n.registration, covered: cut(), keepAliveMs: 300_000 },
    search,
    context(),
  );
  expect(live.status).toBe('retained');
  expect((await recovered.read({ queried: n.queried }, context())).status).toBe('found');
  await recovered.closeObservation(n.queried, search, context());
  await recovered.closeObservation(n.queried, search, context());
  expect((await recovered.read({ queried: n.queried }, context())).status).toBe('unready');
  await append(other.queried);
  expect(live.status === 'retained' && (await recovered.read({ queried: live.queried }, context())).status).toBe(
    'found',
  );
  await recovered.retire(n.registration, context());
  expect(live.status === 'retained' && (await recovered.read({ queried: live.queried }, context())).status).toBe(
    'unready',
  );
  if (live.status === 'retained') await recovered.closeObservation(live.queried, search, context());
  const short = await registry.openPit(
    { registration: other.registration, covered: cut(), keepAliveMs: 1 },
    search,
    context(),
  );
  await Bun.sleep(10);
  expect(short.status === 'retained' && (await recovered.read({ queried: short.queried }, context())).status).toBe(
    'unready',
  );
  if (short.status === 'retained') await recovered.closeObservation(short.queried, search, context());
  if (other.queried.snapshot.kind !== 'pit') throw new Error('Expected native PIT');
  await search.request('DELETE', '/_search/point_in_time', { pit_id: [other.queried.snapshot.pit] });
  expect((await registry.renewPit(other.queried, 60000, search, context())).status).toBe('unready');
  expect((await recovered.read({ queried: other.queried }, context())).status).toBe('unready');
  await registry.closeObservation(other.queried, search, context());
  const old = await setup();
  await search.request('DELETE', `/${old.physical.index}`);
  await search.request('PUT', `/${old.physical.index}`, { settings: { number_of_shards: 1, number_of_replicas: 0 } });
  const replacement = await recovered.register(old.input, search, context());
  expect(replacement.status).toBe('registered');
  expect(replacement.status === 'registered' && replacement.consumer.incarnation).not.toBe(old.consumer.incarnation);
  expect((await recovered.read({ queried: old.queried }, context())).status).toBe('unready');
  await recovered.closeObservation(old.queried, search, context());
  await recovered.close();
  expect((await pool.query('SELECT 1')).rowCount).toBe(1);
}, 120_000);

test('native PIT lifecycle concurrent execution close and rollback retain exact owned references and original-terminal rows', async () => {
  const n = await setup();
  const acquired = await registry.acquire(n.queried, context());
  if (acquired.status !== 'acquired') throw new Error(acquired.reason);
  const close = registry.closeObservation(n.queried, search, { deadline: Date.now() + 90_000 });
  // close sets a durable admission barrier; existing in-flight work may commit before drain.
  while ((await registry.read({ queried: n.queried }, context())).status === 'found') await Bun.sleep(5);
  expect((await registry.acquire(n.queried, context())).status).toBe('unready');
  const execution = {
    id: crypto.randomUUID(),
    start: cut(),
    ownRows: [{ original: 'redirected', terminal: 'winner' }],
  };
  expect((await registry.appendExecution({ use: acquired.use, execution }, context())).status).toBe('appended');
  expect((await registry.appendExecution({ use: acquired.use, execution }, context())).status).toBe('appended');
  expect(
    (await registry.appendExecution({ use: acquired.use, execution: { ...execution, ownRows: [] } }, context())).status,
  ).toBe('unready');
  await registry.release(acquired.use, context());
  expect((await close).status).toBe('closed');
  const stored = await pool.query(
    'SELECT execution FROM search.public_filter_execution WHERE partition_no=7 AND observation=$1 AND id=$2',
    [n.queried.snapshot.observation, execution.id],
  );
  expect(stored.rows[0].execution).toBeString();
  const renew = await setup();
  let entered = 0;
  let both!: () => void;
  const reached = new Promise<void>((resolve) => {
    both = resolve;
  });
  const cleanup: boolean[] = [];
  const concurrentSearch: typeof search = {
    ...search,
    async request<T>(
      method: Parameters<typeof search.request>[0],
      path: string,
      body?: unknown,
      options?: Parameters<typeof search.request>[3],
    ) {
      if (path === '/_search') {
        if (++entered === 2) both();
        await reached;
      }
      const result = await search.request<T>(method, path, body, options);
      if (method === 'DELETE') {
        const { pits } = result.body as { pits: { successful: boolean }[] };
        cleanup.push(pits.length === 1 && pits[0]!.successful);
      }
      return result;
    },
  };
  const results = await Promise.all([
    registry.renewPit(renew.queried, 60_000, concurrentSearch, context()),
    registry.renewPit(renew.queried, 60_000, concurrentSearch, context()),
  ]);
  expect(results.filter((r) => r.status === 'retained')).toHaveLength(1);
  const winner = results.find((r) => r.status === 'retained');
  if (!winner || winner.status !== 'retained') throw new Error('No CAS winner');
  expect((await registry.read({ queried: winner.queried }, context())).status).toBe('found');
  expect(winner.queried.snapshot.observation).toBe(renew.queried.snapshot.observation);
  // Native SQL rollback cannot leak an execution or reference mutation into the durable view.
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query(
      "UPDATE search.public_filter_observation SET state='closed' WHERE partition_no=7 AND observation=$1",
      [winner.queried.snapshot.observation],
    );
    await client.query('ROLLBACK');
  } finally {
    client.release();
  }
  expect((await registry.read({ queried: winner.queried }, context())).status).toBe('found');
  await registry.closeObservation(winner.queried, search, context());
  await pool.query(
    `ALTER TABLE search.public_filter_observation ADD CONSTRAINT custody_test_rollback CHECK (registration <> '${renew.registration.id}') NOT VALID`,
  );
  try {
    const failed = await registry.openPit(
      { registration: renew.registration, covered: cut(), keepAliveMs: 60000 },
      concurrentSearch,
      context(),
    );
    expect(failed.status).toBe('unavailable');
    expect(failed.cost).toMatchObject({ statements: 7, engineRequests: 4 });
    expect(cleanup).toEqual([true]);
  } finally {
    await pool.query('ALTER TABLE search.public_filter_observation DROP CONSTRAINT custody_test_rollback');
  }
  const prepared = await registry.retainPrepared(
    {
      registration: renew.registration,
      covered: cut(),
      build: crypto.randomUUID(),
      generation: 9007199254740993n,
      rows: [{ original: 'a', terminal: 'b' }],
      expiresAt: Date.now() + 60_000,
    },
    context(),
  );
  expect(prepared.status).toBe('retained');
  if (prepared.status !== 'retained') throw new Error(prepared.reason);
  if (prepared.queried.snapshot.kind !== 'prepared') throw new Error('Expected prepared');
  expect((await append(prepared.queried)).ownRows).toEqual([{ original: 'original', terminal: 'terminal' }]);
  expect(
    (
      await registry.read(
        { queried: { ...prepared.queried, snapshot: { ...prepared.queried.snapshot, generation: 1n } } },
        context(),
      )
    ).status,
  ).toBe('unready');
  expect(
    (
      await registry.retainPrepared(
        {
          registration: renew.registration,
          covered: cut(),
          build: prepared.queried.snapshot.build,
          generation: prepared.queried.snapshot.generation,
          rows: [],
          expiresAt: Date.now() + 60000,
        },
        context(),
      )
    ).status,
  ).toBe('unready');
  const retained = await registry.read({ queried: prepared.queried }, context());
  expect(retained.status === 'found' && retained.queried).toEqual(prepared.queried);
  await registry.closeObservation(prepared.queried, search, context());
}, 120_000);

test('native page admission seeks the original observation as unrelated active pages grow', async () => {
  const { queried, registration } = await setup();
  const acquired = await registry.acquire(queried, context());
  if (acquired.status !== 'acquired') throw new Error(acquired.reason);
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    let previous = 0;
    for (const scale of [64, 512, 4096]) {
      const growth = await client.query(
        `WITH observations AS (
           INSERT INTO search.public_filter_observation
             (partition_no,observation,registration,queried,covered,expires_at,state)
           SELECT partition_no,partition_no||':'||gen_random_uuid(),registration,queried,covered,expires_at,'open'
           FROM search.public_filter_observation CROSS JOIN generate_series(1,$3::integer)
           WHERE (partition_no,observation)=($1,$2) RETURNING partition_no,observation,registration,expires_at
         ) INSERT INTO search.public_filter_coverage_page
             (partition_no,id,observation,registration,definition,consumer,deadline,boundary_consumed,ceiling,state,work)
           SELECT o.partition_no,gen_random_uuid(),o.observation,o.registration,r.definition,r.consumer,
             o.expires_at,0,63,'planned','{}'
           FROM observations o JOIN search.public_filter_registration r ON (r.partition_no,r.id)=(o.partition_no,o.registration)`,
        [registration.partition, queried.snapshot.observation, scale - previous],
      );
      expect(growth.rowCount).toBe(scale - previous);
      previous = scale;
      await client.query('ANALYZE search.public_filter_coverage_page, search.public_filter_observation');
      await client.query('SAVEPOINT original');
      const now = Date.now();
      const args = [
        registration.partition,
        queried.snapshot.observation,
        crypto.randomUUID(),
        acquired.use.token,
        now,
        now + 2_000,
        null,
        0,
        null,
        63,
        '{}',
      ];
      const output = await client.query('EXPLAIN (ANALYZE,BUFFERS,FORMAT JSON) ' + pageControls.plan(1), args);
      const plan = explainPlanEntries(output.rows[0]['QUERY PLAN'])[0]!.plan;
      expect(plan['Actual Rows']).toBe(1);
      const nodes = [...walkPlanTree(plan)].map(({ node }) => node);
      const probes = nodes.filter(
        (node) => node['Relation Name'] === 'public_filter_coverage_page' && node['Node Type'] !== 'ModifyTable',
      );
      expect(probes).toHaveLength(1);
      const probe = probes[0]!;
      if (scale >= 512) {
        expect(probe['Index Cond']).toContain('observation');
        expect(probe['Rows Removed by Filter'] ?? 0).toBe(0);
        expect(Number(probe['Shared Hit Blocks']) + Number(probe['Shared Read Blocks'])).toBeLessThanOrEqual(8);
      }
      expect(
        (await client.query(pageControls.plan(1), [...args.slice(0, 2), crypto.randomUUID(), ...args.slice(3)]))
          .rowCount,
      ).toBe(0);
      await client.query('ROLLBACK TO original');
    }
  } finally {
    try {
      await client.query('ROLLBACK');
    } finally {
      client.release();
      await registry.release(acquired.use, context());
      await registry.closeObservation(queried, search, context());
    }
  }
}, 120_000);

test('native keyed custody growth includes unrelated definitions observations and executions at 64/512/4096', async () => {
  const n = await setup();
  const execution = await append(n.queried);
  const db = await openGrowthDatabase();
  try {
    for (const axis of ['registration', 'observation', 'execution']) {
      const report = await checkGrowth(db, {
        name: `public-filter-custody-${axis}`,
        seededRelations: [
          'search.public_filter_target',
          'search.public_filter_registration',
          'search.public_filter_observation',
          'search.public_filter_execution',
        ],
        scales: [64, 512, 4096],
        indexProbes: 8,
        bounds: { statements: 'constant', rows: 'constant', blocks: 'logarithmic' },
        byteBounds: { requestBytes: 'constant', responseBytes: 'constant' },
        includeBackends: true,
        async grow(_db, scale) {
          if (axis === 'registration')
            await db.admin.query(
              `INSERT INTO search.public_filter_registration SELECT partition_no, md5(id || g), physical_target, consumer, definition, 'retired' FROM search.public_filter_registration CROSS JOIN generate_series(1,$1::int) g WHERE partition_no=7 AND id=$2 ON CONFLICT DO NOTHING`,
              [scale, n.registration.id],
            );
          if (axis === 'observation')
            await db.admin.query(
              `INSERT INTO search.public_filter_observation SELECT partition_no, '7:' || md5(observation || g), registration, queried, covered, expires_at, 'closed', revision, prepared_rows FROM search.public_filter_observation CROSS JOIN generate_series(1,$1::int) g WHERE partition_no=7 AND observation=$2 ON CONFLICT DO NOTHING`,
              [scale, n.queried.snapshot.observation],
            );
          if (axis === 'execution')
            await db.admin.query(
              `INSERT INTO search.public_filter_execution SELECT partition_no, observation, md5(id || g), execution FROM search.public_filter_execution CROSS JOIN generate_series(1,$1::int) g WHERE partition_no=7 AND observation=$2 AND id=$3 ON CONFLICT DO NOTHING`,
              [scale, n.queried.snapshot.observation, execution.id],
            );
        },
        async operation() {
          const result = await readPublicFilterConsumerCustody(
            db.pool,
            { queried: n.queried, execution: execution.id },
            context(),
          );
          expect(result.status).toBe('found');
        },
      });
      assertGrowthAccessPaths('public-filter-custody-keyed', report.samples, [
        'search.public_filter_registration',
        'search.public_filter_observation',
        'search.public_filter_execution',
      ]);
    }
    const measured = await capture(
      db,
      () => readPublicFilterConsumerCustody(db.pool, { queried: n.queried, execution: execution.id }, context()),
      { includeBackends: true },
    );
    const real = costOf(measured.capture);
    expect(real.statements).toBe(1);
    expect(real.rows).toBeLessThanOrEqual(64);
    expect(real.blocks).toBeLessThanOrEqual(48);
    expect(real.responseBytes!).toBeLessThanOrEqual(4 * 1024 * 1024);
  } finally {
    await db.close();
    await registry.closeObservation(n.queried, search, context());
  }
}, 600_000);

test('full expanded negative AST text keyset and configuration are copied before native I/O; compiler keys and immutable rebinding reject tampering', async () => {
  const physical = await target();
  const d = definition();
  const property = (id: string, qualifiers: string[] = []) => ({
    iri: `https://example.test/${id}`,
    labels: { en: id },
    mappings: [],
    datatype: 'wikibase-item' as const,
    multivalued: true,
    qualifiers,
    value: {},
  });
  Object.assign(d.meaning.release, {
    types: {
      'schema:Book': {
        iri: 'https://schema.org/Book',
        labels: { en: 'Book' },
        mappings: [],
        bases: [],
        properties: ['schema:author'],
        facets: ['schema:author'],
      },
    },
    properties: { 'schema:author': property('author', ['rezics:role']), 'rezics:role': property('role') },
  });
  Object.assign(d.meaning, { digest: releaseDigest(d.meaning.release) });
  const id = crypto.randomUUID();
  const ast = {
    or: [
      { type: { in: ['schema:Book'] } },
      {
        not: {
          statement: { property: 'schema:author', in: [id], qualifiers: [{ property: 'rezics:role', in: [id] }] },
        },
      },
    ],
  };
  const text = { kind: 'term' as const, value: 'original text' };
  Object.assign(d.capture, { filterDocument: ast, text });
  Object.assign(d, {
    dependencyKeys: [
      { kind: 'type' },
      { kind: 'property', property: 'schema:author' },
      { kind: 'property', property: 'rezics:role' },
      { kind: 'order', order: 'id' },
    ],
  });
  const expected = structuredClone(d);
  const input = { definition: d, physicalTarget: physical.index, consumerGeneration: '1', projectionGeneration: '1' };
  const pending = registry.register(input, search, context());
  ast.or[0]!.type!.in[0] = 'schema:Person';
  text.value = 'mutated';
  const registered = await pending;
  if (registered.status !== 'registered') throw new Error(registered.reason);
  const opened = await registry.openPit(
    { registration: registered.registration, covered: cut(), keepAliveMs: 60000 },
    search,
    context(),
  );
  if (opened.status !== 'retained') throw new Error(opened.reason);
  const found = await registry.read({ queried: opened.queried }, context());
  expect(found.status === 'found' && found.definition).toEqual(expected);
  expect(
    (
      await registry.register(
        { ...input, definition: { ...expected, capture: { ...expected.capture, size: 1 } } },
        search,
        context(),
      )
    ).status,
  ).toBe('unready');
  expect(() =>
    registry.register(
      { ...input, definition: { ...expected, dependencyKeys: [{ kind: 'order', order: 'id' }] } },
      search,
      context(),
    ),
  ).toThrow();
  expect(await registry.read({ queried: opened.queried }, { deadline: Date.now() - 1 })).toMatchObject({
    status: 'unavailable',
    reason: 'deadline',
    cost: { statements: 0, engineRequests: 0 },
  });
  expect(
    (
      await registry.closeObservation(
        { ...opened.queried, consumer: { ...opened.queried.consumer, readDefinition: 'other' } },
        search,
        context(),
      )
    ).status,
  ).toBe('unready');
  expect((await registry.read({ queried: opened.queried }, context())).status).toBe('found');
  await registry.closeObservation(opened.queried, search, context());
}, 120_000);

test('native close revalidates a held obsolete maximum after another factory releases the actual long last use', async () => {
  const n = await setup();
  const unrelated = await setup();
  const releaser = createPublicFilterCustody(pool);
  const leaseDeadline = Date.now() + 300_000;
  const acquired = await registry.acquire(n.queried, { deadline: leaseDeadline });
  if (acquired.status !== 'acquired') throw new Error(acquired.reason);
  let reached!: () => void;
  let deliver!: () => void;
  const maximumRead = new Promise<void>((resolve) => {
    reached = resolve;
  });
  const delivery = new Promise<void>((resolve) => {
    deliver = resolve;
  });
  let held = false;
  let referenceReads = 0;
  const db = await openGrowthDatabase();
  const heldPool: typeof db.pool = Object.create(db.pool);
  heldPool.connect = (async () => {
    const client = await db.pool.connect();
    const observed: typeof client = Object.create(client);
    let returned = false;
    observed.release = (error) => {
      if (!returned) {
        returned = true;
        client.release(error);
      }
    };
    observed.query = (async (query: import('pg').QueryConfig) => {
      const result = await client.query(query);
      if (query.text.includes('SELECT expires_at FROM search.public_filter_reference')) {
        referenceReads++;
        if (!held) {
          held = true;
          expect(Number(result.rows[0].expires_at)).toBe(leaseDeadline);
          // Delay the completed standalone read after giving back its real checkout.
          observed.release();
          reached();
          await delivery;
        }
      }
      return result;
    }) as typeof client.query;
    return observed;
  }) as typeof db.pool.connect;
  const closer = createPublicFilterCustody(heldPool);
  const deleted: unknown[] = [];
  const observedSearch: typeof search = {
    ...search,
    async request<T>(
      method: Parameters<typeof search.request>[0],
      path: string,
      body?: unknown,
      options?: Parameters<typeof search.request>[3],
    ) {
      if (method === 'DELETE') deleted.push(body);
      return search.request<T>(method, path, body, options);
    },
  };
  const deadline = Date.now() + 5_000;
  const measuredClose = capture(db, () => closer.closeObservation(n.queried, observedSearch, { deadline }), {
    includeBackends: true,
  });
  const closing = measuredClose.then((measured) => measured.value);
  try {
    await Promise.race([
      maximumRead,
      closing.then(() => {
        throw new Error('Close did not read the live reference');
      }),
    ]);
    expect((await registry.acquire(n.queried, context())).status).toBe('unready');
    expect((await releaser.release(acquired.use, context())).status).toBe('released');
    expect(
      (
        await pool.query('SELECT token FROM search.public_filter_reference WHERE partition_no=7 AND observation=$1', [
          n.queried.snapshot.observation,
        ])
      ).rowCount,
    ).toBe(0);
    deliver();
    const result = await closing;
    expect(result.status).toBe('closed');
    expect(Date.now()).toBeLessThan(deadline);
    expect(Date.now()).toBeLessThan(leaseDeadline);
    expect(referenceReads).toBeGreaterThanOrEqual(2);
    expect(result.cost.statements).toBeLessThanOrEqual(12);
    expect(result.cost.bytes).toBeLessThanOrEqual(4 * 1024 * 1024);
    expect(result.cost.engineRequests).toBe(1);
    const nativeClose = costOf((await measuredClose).capture);
    expect(nativeClose.statements).toBeLessThanOrEqual(12);
    expect(nativeClose.requestBytes! + nativeClose.responseBytes!).toBeLessThanOrEqual(4 * 1024 * 1024);
    if (n.queried.snapshot.kind !== 'pit') throw new Error('Expected native PIT');
    expect(deleted).toEqual([{ pit_id: [n.queried.snapshot.pit] }]);
    expect((await registry.read({ queried: unrelated.queried }, context())).status).toBe('found');
    await append(unrelated.queried);
  } finally {
    deliver();
    await closing;
    await closer.close();
    await db.close();
    await releaser.close();
    await registry.closeObservation(n.queried, search, context());
    await registry.closeObservation(unrelated.queried, search, context());
  }
}, 120_000);

test('asset close fences once with its own live token and refuses a different token before deletion', async () => {
  const n = await setup('-discovery-g1', 0);
  const acquired = await registry.acquire(n.queried, context());
  if (acquired.status !== 'acquired') throw new Error(acquired.reason);
  const stages: string[] = [];
  const close = (token: string) =>
    registry.closeObservation(n.queried, search, context(), { ...acquired.use, token }, undefined, undefined, {
      released(cost) {
        stages.push('released');
        expect(cost).toMatchObject({ statements: 1, inputKeys: 5, dependencyPoints: 3, resultWrites: 2 });
      },
      stage: (stage) => stages.push(stage),
    });
  try {
    expect(await close(crypto.randomUUID())).toMatchObject({
      status: 'unready',
      reason: 'observation_lost',
      cost: { engineRequests: 0 },
    });
    expect(stages).toEqual(['barrier']);
    stages.length = 0;
    expect((await close(acquired.use.token)).status).toBe('closed');
    expect(stages).toEqual(['barrier', 'released', 'inventory', 'delete', 'settlement', 'closed']);
  } finally {
    await registry.release(acquired.use, context());
    await registry.closeObservation(n.queried, search, context());
  }
});

test('live uses forbid native deletion, expired uses drain, and a deadline or lost close delivery recovers only its owned PIT', async () => {
  const n = await setup();
  const unrelated = await setup();
  const acquired = await registry.acquire(n.queried, { deadline: Date.now() + 60_000 });
  if (acquired.status !== 'acquired') throw new Error(acquired.reason);
  const closed = await registry.closeObservation(n.queried, search, { deadline: Date.now() + 250 });
  expect(closed).toMatchObject({ status: 'unavailable', reason: 'deadline', cost: { engineRequests: 0 } });
  expect(closed.cost.statements).toBeLessThanOrEqual(12);
  if (n.queried.snapshot.kind !== 'pit') throw new Error('Expected native PIT');
  const probe = await search.request<{ _shards: { failed: number } }>('POST', '/_search', {
    size: 0,
    pit: { id: n.queried.snapshot.pit, keep_alive: '1m' },
  });
  expect(probe.body._shards.failed).toBe(0);
  expect((await registry.acquire(n.queried, context())).status).toBe('unready');
  expect((await registry.release(acquired.use, context())).status).toBe('released');
  const recovered = createPublicFilterCustody(pool);
  let lostDelivery = false;
  const lossySearch: typeof search = {
    ...search,
    async request<T>(
      method: Parameters<typeof search.request>[0],
      path: string,
      body?: unknown,
      options?: Parameters<typeof search.request>[3],
    ) {
      const result = await search.request<T>(method, path, body, options);
      if (method === 'DELETE' && !lostDelivery) {
        lostDelivery = true;
        throw new Error('Injected loss after actual native close');
      }
      return result;
    },
  };
  try {
    expect(await recovered.closeObservation(n.queried, lossySearch, context())).toMatchObject({
      status: 'unavailable',
      reason: 'owner_unavailable',
    });
    const retried = await recovered.closeObservation(n.queried, search, context());
    expect(retried.status).toBe('closed');
    expect(retried.cost.statements).toBeLessThanOrEqual(4);
    const expired = await registry.acquire(unrelated.queried, { deadline: Date.now() + 200 });
    if (expired.status !== 'acquired') throw new Error(expired.reason);
    // This is the separate expiry positive, not the early-release control above.
    const draining = await recovered.closeObservation(unrelated.queried, search, context());
    expect(draining.status).toBe('closed');
    expect(draining.cost.statements).toBeLessThanOrEqual(12);
    expect(
      (
        await pool.query('SELECT token FROM search.public_filter_reference WHERE partition_no=7 AND observation=$1', [
          unrelated.queried.snapshot.observation,
        ])
      ).rowCount,
    ).toBe(0);
  } finally {
    await recovered.close();
    await registry.closeObservation(n.queried, search, context());
    await registry.closeObservation(unrelated.queried, search, context());
  }
}, 120_000);

// A real admitted catalogue at the release authority's byte boundary, retaining the entire bundled grammar.
// Extra released reference properties carry native schemas and descriptions, not a fixture-only empty release.
function wideRelease() {
  const release = structuredClone(bundledRelease);
  release.catalogue = { ...release.catalogue, version: crypto.randomUUID() };
  release.prefixes.custody = 'https://example.test/custody/';
  const book = release.types['schema:Book']!;
  book.properties = [...book.properties, 'custody:reference0'].sort();
  book.facets = [...book.facets, 'custody:reference0'].sort();
  let bytes = Buffer.byteLength(JSON.stringify(release));
  let last = '';
  for (let index = 0; index < RELEASE_LIMITS.properties; index++) {
    const key = `custody:reference${index}`;
    const property = {
      iri: `https://example.test/custody/reference${index}`,
      labels: { en: `Catalogue reference ${index}` },
      mappings: [],
      datatype: 'wikibase-item' as const,
      multivalued: true,
      targets: ['schema:CreativeWork'],
      qualifiers: ['wdt:P3831'],
      value: structuredClone(release.properties['schema:publisher']!.value),
      descriptions: {
        en: (
          `Reference ${index} identifies the related catalogue work. The role qualifier records ` +
          'the association independently from its target; filters preserve this association and the released value schema. '
        ).repeat(7),
      },
    };
    const added = Buffer.byteLength(JSON.stringify(key)) + Buffer.byteLength(JSON.stringify(property)) + 2;
    if (bytes + added > RELEASE_LIMITS.bytes) {
      expect(releaseAdmission({ ...release, properties: { ...release.properties, [key]: property } })).toContainEqual({
        pointer: '',
        code: 'limit',
      });
      break;
    }
    release.properties[key] = property;
    last = key;
    bytes += added;
  }
  expect(bytes).toBe(Buffer.byteLength(JSON.stringify(release)));
  expect(bytes).toBeGreaterThan(RELEASE_LIMITS.bytes - 2_000);
  expect(bytes).toBeLessThanOrEqual(4 * 1024 * 1024);
  expect(validateRelease(release)).toEqual([]);
  return { release, last, bytes };
}

test('accepted native wide release capture and cold keyed recovery retain full immutable meaning and grammar within original byte allowances', async () => {
  const { release, last } = wideRelease();
  // Publish through real authorization and the ordinary immutable release command, not custody fixture rows.
  const access = await createRealAccess(pool, { publisher: newId(0) }, ['definitions:publish', 'definitions:read']);
  await access.grant({ route: 0, id: GLOBAL_CONTEXT }, 'publisher', 'definitions:publish');
  await access.grant({ route: 0, id: GLOBAL_CONTEXT }, 'publisher', 'gate:definition_publication');
  const kernel = createKernel({
    pool,
    access: access.access,
    writeRate: access.writeRate,
    routeKey: new Uint8Array(32).fill(8),
  });
  const published = await kernel.handle(
    new Request('http://kernel.test/v1/definitions/releases', {
      method: 'POST',
      headers: {
        authorization: `Bearer ${access.bearer('publisher')}`,
        'idempotency-key': `"${crypto.randomUUID()}"`,
        'content-type': 'application/json',
      },
      body: JSON.stringify({ release }),
    }),
  );
  expect(published.status).toBe(201);
  const identity = (await published.json()) as { digest: string };
  expect(identity.digest).toBe(releaseDigest(release));
  const { readRelease } = composeSearchNativePorts();
  const installed = await readRelease(pool, identity.digest);
  if (!installed) throw new Error('Published release is missing');
  const captureInput = { filterDocument: undefined, text: undefined, sort: 'id', size: 1 } as const;
  const accepted = { release: installed, digest: identity.digest };
  const compiled = compilePublicFilterConsumerCapture(captureInput, accepted);
  expect(compiled.meaning.release).toBe(installed);
  expect(compiled.meaning).not.toBe(accepted);
  expect(Object.isFrozen(compiled.meaning)).toBe(true);
  const copied = compilePublicFilterConsumerCapture(captureInput, { release, digest: identity.digest });
  expect(copied.meaning.release).not.toBe(release);
  expect(() => compilePublicFilterConsumerCapture(captureInput, { ...accepted, digest: 'invalid' })).toThrow(
    'Capture requires an exact accepted release',
  );
  const physical = await target();
  const d = definition();
  const subject = crypto.randomUUID();
  const meaning = { release, digest: identity.digest };
  const filterDocument = {
    and: [
      { type: { in: ['schema:Book'] } },
      { not: { statement: { property: 'schema:author', in: [subject] } } },
      {
        statement: {
          property: 'custody:reference0',
          in: [subject],
          qualifiers: [{ property: 'wdt:P3831', in: [subject] }],
        },
      },
    ],
  };
  const definitionInput: CustodyDefinition = {
    ...d,
    meaning,
    capture: { ...d.capture, filterDocument, text: { kind: 'term', value: 'wide native catalogue' } },
    dependencyKeys: [
      { kind: 'type' },
      { kind: 'order', order: 'id' },
      { kind: 'property', property: 'schema:author' },
      { kind: 'property', property: 'wdt:P3831' },
      { kind: 'property', property: 'custody:reference0' },
    ],
  };
  const expected = structuredClone(definitionInput);
  const db = await openGrowthDatabase();
  const custody = createPublicFilterCustody(db.pool);
  let retained: Parameters<typeof registry.read>[0] | undefined;
  try {
    const captureOperation = await capture(
      db,
      () =>
        custody.register(
          {
            definition: definitionInput,
            physicalTarget: physical.index,
            consumerGeneration: 'wide',
            projectionGeneration: '1',
          },
          search,
          context(),
        ),
      { includeBackends: true },
    );
    const registered = captureOperation.value;
    if (registered.status !== 'registered') throw new Error(registered.reason);
    const nativeCapture = costOf(captureOperation.capture);
    expect(registered.cost.bytes).toBeLessThanOrEqual(4 * 1024 * 1024);
    expect(nativeCapture.requestBytes! + nativeCapture.responseBytes!).toBeLessThanOrEqual(4 * 1024 * 1024);
    expect(registered.cost.statements).toBeLessThanOrEqual(12);
    expect(captureOperation.capture.statements.some((sql) => sql.includes('semantic.definition_release'))).toBe(true);
    const stored = await pool.query(
      'SELECT octet_length(definition) AS bytes FROM search.public_filter_registration WHERE partition_no=$1 AND id=$2',
      [registered.registration.partition, registered.registration.id],
    );
    expect(stored.rows[0].bytes).toBeLessThanOrEqual(1024 * 1024);
    const opened = await custody.openPit(
      { registration: registered.registration, covered: cut(), keepAliveMs: 300_000 },
      search,
      context(),
    );
    if (opened.status !== 'retained') throw new Error(opened.reason);
    const execution = await append(opened.queried);
    retained = { queried: opened.queried, execution: execution.id };
    // Mutating the complete input cannot replace either the authority or any retained AST/key/capture field.
    definitionInput.meaning.release.properties[last]!.labels.en = 'mutated';
    const joined = await capture(db, () => custody.read(retained!, context()), { includeBackends: true });
    if (joined.value.status !== 'found') throw new Error(joined.value.reason);
    const reference = { authority: 'semantic.readRelease' as const, digest: identity.digest };
    expect(joined.value.definition).toEqual({ ...expected, meaning: { ...expected.meaning, release: reference } });
    expect(joined.value.execution).toEqual(execution);
    expect(joined.value.cost.bytes).toBeLessThanOrEqual(4 * 1024 * 1024);
    const nativeJoin = costOf(joined.capture);
    expect(nativeJoin.requestBytes! + nativeJoin.responseBytes!).toBeLessThanOrEqual(4 * 1024 * 1024);
    expect(nativeJoin.rows).toBeLessThanOrEqual(64);
    expect(nativeJoin.blocks).toBeLessThanOrEqual(48);
    expect(joined.capture.statements.some((sql) => sql.includes('semantic.definition_release'))).toBe(true);
    await custody.close();
    const modulePath = new URL('../../src/search/public-filter-custody.ts', import.meta.url).pathname;
    const child = Bun.spawn(
      [
        process.execPath,
        '--eval',
        `
      import { Pool } from 'pg';
      import { readPublicFilterConsumerCustody } from ${JSON.stringify(modulePath)};
      const pool = new Pool({connectionString: process.env.DATABASE_URL, max:1});
      const result = await readPublicFilterConsumerCustody(pool, JSON.parse(process.env.CUSTODY_REQUEST), {deadline:Date.now()+60000});
      console.log(JSON.stringify(result)); await pool.end();
    `,
      ],
      {
        env: { ...process.env, CUSTODY_REQUEST: JSON.stringify(retained) },
        stdout: 'pipe',
        stderr: 'pipe',
      },
    );
    const [stdout, stderr, exit] = await Promise.all([
      new Response(child.stdout).text(),
      new Response(child.stderr).text(),
      child.exited,
    ]);
    expect({ exit, stderr }).toEqual({ exit: 0, stderr: '' });
    const recovered = JSON.parse(stdout);
    expect(recovered.status).toBe('found');
    expect(recovered.definition).toEqual(joined.value.definition);
    expect(recovered.execution).toEqual(execution);
    expect(recovered.cost.statements).toBeGreaterThanOrEqual(2);
    expect(recovered.cost.statements).toBeLessThanOrEqual(12);
    expect(recovered.cost.bytes).toBeLessThanOrEqual(4 * 1024 * 1024);
    // The reference still locates the complete original admitted meaning, including unused grammar.
    const authority = await pool.query('SELECT body FROM semantic.definition_release WHERE route=0 AND digest=$1', [
      identity.digest,
    ]);
    expect(authority.rows[0].body).toEqual(expected.meaning.release);
    expect(releaseDigest(authority.rows[0].body)).toBe(reference.digest);
    expect((await registry.read({ queried: opened.queried, execution: crypto.randomUUID() }, context())).status).toBe(
      'unready',
    );
  } finally {
    if (retained) await registry.closeObservation(retained.queried, search, context());
    await custody.close();
    await db.close();
  }
}, 600_000);

test('a mixed search handoff leaves one recoverable owner across a CAS miss, race and retry', async () => {
  const { registration, queried } = await setup();
  const home = registration.partition;
  const observation = queried.snapshot.observation;
  const bootstrap = crypto.randomUUID();
  const original = 'original PIT work';
  await pool.query(
    'UPDATE search.public_filter_registration SET consumer_work=$3,consumer_bootstrap=$4 WHERE (partition_no,id)=($1,$2)',
    [home, registration.id, original, bootstrap],
  );
  const owner = async () => (await pool.query(
    `SELECT r.consumer_work AS registration,o.consumer_work AS observation,o.consumer_bootstrap AS bootstrap
       FROM search.public_filter_registration r JOIN search.public_filter_observation o
         ON (o.partition_no,o.registration)=(r.partition_no,r.id)
       WHERE (r.partition_no,r.id,o.observation)=($1,$2,$3)`,
    [home, registration.id, observation],
  )).rows[0];
  const transfer = (prior: string, originalBootstrap: string, target: string, next: string) =>
    pool.query(pageControls.transfer(1), [home, registration.id, prior, originalBootstrap, target, next]);
  try {
    for (const [prior, cut, target] of [
      ['stale work', bootstrap, observation],
      [original, crypto.randomUUID(), observation],
      [original, bootstrap, 'another observation'],
    ] as const) {
      expect((await transfer(prior, cut, target, 'wrong owner')).rowCount).toBe(0);
      expect(await owner()).toEqual({ registration: original, observation: null, bootstrap: null });
    }
    const candidates = ['adopted A', 'adopted B'];
    const raced = await Promise.all(candidates.map((next) => transfer(original, bootstrap, observation, next)));
    expect(raced.map((result) => result.rowCount).sort()).toEqual([0, 1]);
    const winner = candidates[raced.findIndex((result) => result.rowCount === 1)]!;
    expect((await transfer(original, bootstrap, observation, 'retry after lost reply')).rowCount).toBe(0);
    expect(await owner()).toEqual({ registration: null, observation: winner, bootstrap });
  } finally {
    await registry.closeObservation(queried, search, context());
  }
});

test('the last page revision seals exactly the completed tail and its original raw prefix once', async () => {
  const { queried } = await setup();
  const acquired = await registry.acquire(queried, context());
  if (acquired.status !== 'acquired') throw new Error('Expected a native page lease');
  const client = await pool.connect();
  const page = crypto.randomUUID();
  const tail = crypto.randomUUID();
  const observation = queried.snapshot.observation;
  const deadline = context().deadline;
  const seal = (execution: string, consumed: number | null) =>
    client.query(pageControls.seal(1), [7, page, execution, deadline, '{}', consumed]);
  try {
    await client.query('BEGIN');
    await client.query(pageControls.plan(1), [
      7,
      observation,
      page,
      acquired.use.token,
      Date.now(),
      deadline,
      null,
      0,
      null,
      20,
      '{}',
    ]);
    await client.query(
      "UPDATE search.public_filter_coverage_page SET state='open',revision=revision+1 WHERE partition_no=7 AND id=$1",
      [page],
    );
    await client.query(
      `UPDATE search.public_filter_coverage_page SET pending=$2,rounds=1,charged=2,revision=revision+1
       WHERE partition_no=7 AND id=$1`,
      [page, tail],
    );
    await client.query(
      `INSERT INTO search.public_filter_execution(partition_no,observation,id,execution,page_id,page_ordinal,
        page_consumed,page_size,page_status,page_engine_started) VALUES(7,$1,$2,'{}',$3,1,0,2,'dispatched',false)`,
      [observation, tail, page],
    );
    expect((await seal(tail, 0)).rowCount).toBe(0);
    const window = { raw: ['first', 'second'] };
    expect(
      (
        await client.query(pageControls.complete(1), [
          7,
          page,
          tail,
          '{}',
          JSON.stringify(window),
          0,
          '{}',
          window.raw.length,
        ])
      ).rowCount,
    ).toBe(1);
    expect((await seal(tail, null)).rowCount).toBe(0);
    expect((await seal(crypto.randomUUID(), 1)).rowCount).toBe(0);
    expect((await seal(tail, -1)).rowCount).toBe(0);
    expect((await seal(tail, 3)).rowCount).toBe(0);
    await client.query('SAVEPOINT invalid_prefix');
    await expect(
      client.query(
        `UPDATE search.public_filter_coverage_page SET state='sealed',tail_consumed=3,revision=revision+1
         WHERE partition_no=7 AND id=$1`,
        [page],
      ),
    ).rejects.toThrow('Invalid native page transition');
    await client.query('ROLLBACK TO SAVEPOINT invalid_prefix');
    expect((await seal(tail, 1)).rowCount).toBe(1);
    expect((await seal(tail, 1)).rowCount).toBe(0);
    expect(
      (
        await client.query(
          'SELECT state,tail_consumed FROM search.public_filter_coverage_page WHERE partition_no=7 AND id=$1',
          [page],
        )
      ).rows,
    ).toEqual([{ state: 'sealed', tail_consumed: 1 }]);
  } finally {
    await client.query('ROLLBACK');
    client.release();
    await registry.release(acquired.use, context());
    await registry.closeObservation(queried, search, context());
  }
});

test('a committed native page reservation grants one external dispatch only after its original work comparison', async () => {
  for (const scenario of ['engine', 'retained', 'stale'] as const) {
    const { queried } = await setup();
    const lease = await registry.acquire(queried, context(), true);
    if (lease.status !== 'acquired') throw new Error('Expected an original observation lease');
    const obs = queried.snapshot.observation;
    const page = crypto.randomUUID();
    const execution = crypto.randomUUID();
    const work = {
      inputKeys: 18,
      candidates: 0,
      accessPoints: 0,
      dependencyPoints: 8,
      engineSearches: 0,
      engineIteratorSteps: 0,
      outputSlots: 0,
      resultWrites: 0,
      frontierWrites: 1,
      statements: 1,
      rows: 8,
      bytes: 2048,
      engineRequests: 0,
    };
    const legacyWork = JSON.stringify(tree(work, 'value'));
    const compactWork = encodePageWork({ ...work, inputKeys: 49, statements: 2 });
    const conn = await pool.connect();
    const read = () =>
      pool.query(
        `SELECT p.charged, e.page_engine_started FROM search.public_filter_execution e
       JOIN search.public_filter_coverage_page p ON (p.partition_no,p.id)=(e.partition_no,e.page_id)
       WHERE (e.partition_no,e.observation,e.id)=(7,$1,$2)`,
        [obs, execution],
      );
    try {
      await conn.query('BEGIN');
      const deadline = context().deadline;
      const planned = await conn.query(pageControls.plan(1), [
        7,
        obs,
        page,
        lease.use.token,
        Date.now(),
        deadline,
        null,
        0,
        null,
        100,
        legacyWork,
      ]);
      expect(planned.rowCount).toBe(1);
      await conn.query(
        "UPDATE search.public_filter_coverage_page SET state='open',revision=revision+1 WHERE partition_no=7 AND id=$1",
        [page],
      );
      const params = [
        7,
        page,
        obs,
        lease.use.token,
        Date.now(),
        execution,
        null,
        0,
        20,
        '{}',
        compactWork,
        scenario === 'stale' ? 'other work' : lease.consumerWork,
        'funded',
        obs,
        1,
        20,
        scenario !== 'retained',
      ];
      const reserved = await conn.query(pageControls.reserve(1), params);
      expect(reserved.rowCount).toBe(scenario === 'stale' ? 0 : 1);
      expect((await read()).rowCount).toBe(0);
      await conn.query('COMMIT');
      expect((await read()).rows).toEqual([{ charged: 20, page_engine_started: scenario === 'engine' }]);
      const persisted = await conn.query(
        'SELECT work FROM search.public_filter_coverage_page WHERE (partition_no,id)=(7,$1)',
        [page],
      );
      expect(persisted.rows).toEqual([{ work: compactWork }]);
      await expect(
        conn.query(
          `UPDATE search.public_filter_coverage_page SET state='failed',revision=revision+1,work=$2
           WHERE (partition_no,id)=(7,$1)`,
          [page, encodePageWork(work)],
        ),
      ).rejects.toThrow('Native page work cannot refund reservations');
      expect((await conn.query(pageControls.reserve(1), params)).rowCount).toBe(0);
      expect((await read()).rows).toEqual([{ charged: 20, page_engine_started: scenario === 'engine' }]);
      if (scenario === 'engine') {
        await conn.query('BEGIN');
        await conn.query(
          'SELECT observation FROM search.public_filter_observation WHERE (partition_no,observation)=(7,$1) FOR UPDATE',
          [obs],
        );
        const result = [7, page, execution, '{}', '{"raw":[]}', 20, compactWork, 0];
        const combined: NativeReadQueryConfig = {
          ...completeBookContinuationWindow,
          values: [...result, obs, 'funded', 'completed', obs],
          query_timeout: 2_000,
        };
        const busy = await pool.query(combined);
        expect(busy.rows).toEqual([{ id: page, saved: false, owner_busy: true }]);
        const child: NativeReadQueryConfig = { text: pageControls.complete(1), values: result, query_timeout: 2_000 };
        const completed = await pool.query(child);
        expect(completed.rows).toEqual([{ id: page }]);
        expect((await read()).rows).toEqual([{ charged: 0, page_engine_started: true }]);
        await conn.query('ROLLBACK');
      }
    } finally {
      await conn.query('ROLLBACK');
      conn.release();
      await registry.release(lease.use, context());
    }
  }
});

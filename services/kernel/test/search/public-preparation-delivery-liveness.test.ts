import { afterAll, expect, test } from 'bun:test';
import { bundledRelease } from '@rezics/definitions/bundled';
import { createPool } from '../../src/database/pool.ts';
import { createPublicPreparation, type PublicPreparationOptions } from '../../src/search/public-preparation.ts';
import { discoveryIndexName, subjectIndexName } from '../../src/search/indices.ts';
import { activeRelease, bootstrapRelease } from '../../src/semantic/definitions.ts';
import {
  createPublicPreparationStore,
  type PopulationFrontier,
  type PreparationRecord,
} from '../../src/search/public-preparation-store.ts';
import type { DefaultPublicFilterRuntime } from '../../src/search/public-runtime.ts';
import type { PublicFilterConsumerJob } from '../../src/search/public-filter-consumer-contract.ts';
import type { OpenSearch } from '../../src/search/opensearch.ts';
import type { PublicFilterCost } from '../../src/semantic/public-filter-source-contract.ts';

const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl) throw new Error('DATABASE_URL must name the migrated test database');

const pool = createPool(databaseUrl);
const prefixes = new Set<string>();
const cost: PublicFilterCost = {
  inputKeys: 0,
  candidates: 0,
  accessPoints: 0,
  dependencyPoints: 0,
  engineSearches: 0,
  engineIteratorSteps: 0,
  outputSlots: 0,
  resultWrites: 0,
  frontierWrites: 0,
};

afterAll(async () => {
  const owned = [...prefixes];
  if (owned.length > 0)
    await pool.query('DELETE FROM search.public_preparation WHERE partition_no = 0 AND prefix = ANY($1::text[])', [
      owned,
    ]);
  await pool.end();
});

function prefix(): string {
  const value = `pl-${crypto.randomUUID().slice(0, 8)}-`;
  prefixes.add(value);
  return value;
}

function repairJob(): PublicFilterConsumerJob {
  return {
    consumer: {
      physicalTarget: 'idx',
      incarnation: 'inc',
      consumerGeneration: '1',
      projectionGeneration: '1',
      meaningDigest: 'm',
      readDefinition: 'r',
    },
    job: crypto.randomUUID(),
  };
}

function population(key = '1'): PopulationFrontier {
  return {
    kind: 'population',
    key,
    generation: 1,
    uuid: crypto.randomUUID(),
    meaning: 'digest',
    publication: null,
    partition: 0,
    epoch: null,
    through: null,
    after: null,
    phase: 'scan',
    pending: null,
  };
}

async function read(owner: string, id: string) {
  const result = await pool.query<PreparationRecord & { kind: string; lease_until: string; due_at: string }>(
    `SELECT id, revision::text, kind, locator, expires_at::text, lease_until::text, due_at::text
     FROM search.public_preparation WHERE partition_no = 0 AND prefix = $1 AND id = $2`,
    [owner, id],
  );
  return result.rows[0] ?? null;
}

function preparation(
  owner: string,
  repair: DefaultPublicFilterRuntime['repair'] = async (job) => ({ status: 'settled', job, cost }),
  retireExpiredInput?: DefaultPublicFilterRuntime['retireExpiredInput'],
) {
  return createPublicPreparation({
    pool,
    prefix: owner,
    search: {} as OpenSearch,
    source: {} as PublicPreparationOptions['source'],
    listing: {} as PublicPreparationOptions['listing'],
    runtime: { repair, retireExpiredInput } as DefaultPublicFilterRuntime,
  });
}

test('retaining a live repair preserves its original identity and other prefixes', async () => {
  const owner = prefix();
  const isolated = prefix();
  const job = repairJob();
  const isolatedJob = repairJob();
  const frontier = population();
  let settled = 0;
  const active = preparation(owner, async (received) => {
    settled += 1;
    return { status: 'settled', job: received, cost };
  });
  const store = createPublicPreparationStore(pool, owner);
  const other = createPublicPreparationStore(pool, isolated);
  const repairId = await store.retain({ kind: 'repair', key: JSON.stringify(job), job }, Date.now() + 86_400_000);
  const populationId = await store.retain(frontier, Date.now() + 86_400_000);
  const otherId = await other.retain(
    { kind: 'repair', key: JSON.stringify(isolatedJob), job: isolatedJob },
    Date.now() + 86_400_000,
  );
  const repairBefore = await read(owner, repairId);
  const version = async () =>
    (await pool.query('SELECT xmin::text FROM search.public_preparation WHERE partition_no=0 AND id=$1', [repairId]))
      .rows[0].xmin;
  const retainedVersion = await version();
  expect(await store.retain({ kind: 'repair', key: JSON.stringify(job), job }, Date.now() + 86_400_000)).toBe(repairId);
  expect(await version()).toBe(retainedVersion);
  const populationBefore = await read(owner, populationId);
  const otherBefore = await read(isolated, otherId);
  expect(repairBefore?.kind).toBe('repair');
  expect(populationBefore?.kind).toBe('population');
  expect(await read(owner, repairId)).toEqual(repairBefore);
  expect(await read(owner, populationId)).toEqual(populationBefore);
  expect(await read(isolated, otherId)).toEqual(otherBefore);
  const claimed = await store.claim(populationId, populationBefore!.revision, Date.now() + 30_000);
  expect(await active.run()).toBe(true);
  expect(await active.run()).toBe(false);
  expect(await read(isolated, otherId)).toEqual(otherBefore);
  expect(settled).toBe(1);
  expect(await read(owner, repairId)).toBeNull();
  expect(claimed?.locator).toEqual(frontier);
  await store.advance(claimed!, { ...frontier, phase: 'replay' });
  expect((await read(owner, populationId))?.locator).toMatchObject({ kind: 'population', phase: 'replay' });
});

test('settled Book facet work survives a repeat visit during delivery and a worker restart', async () => {
  const owner = prefix();
  const job = {
    consumer: { ...repairJob().consumer, physicalTarget: subjectIndexName(owner, 1) },
    job: `0:bootstrap:${encodeURIComponent(`0:${crypto.randomUUID()}`)}`,
  };
  const store = createPublicPreparationStore(pool, owner);
  const retain = (input: PublicFilterConsumerJob = job) =>
    store.retain({ kind: 'repair', key: JSON.stringify(input), job: input }, Date.now() + 86_400_000);
  const id = await retain();
  const first = (await read(owner, id))!;
  const calls: (string | undefined)[] = [];
  const current = preparation(owner, async (received, _context, property) => {
    calls.push(property);
    expect(received).toEqual(job);
    if (!property) return { status: 'settled', job, cost, bookFacet: 'schema:keywords' };
    const leased = await read(owner, id);
    const { physicalTarget, ...consumer } = received.consumer;
    expect(await retain({ job: received.job, consumer: { ...consumer, physicalTarget } })).toBe(id);
    expect(await read(owner, id)).toEqual(leased);
    return { status: 'progress', job, cost };
  });
  await current.run(id, first.revision);
  await current.stop();
  const waiting = (await read(owner, id))!;
  expect(waiting.locator).toMatchObject({ bookFacet: 'schema:keywords', job });
  expect(waiting.expires_at).toBe(first.expires_at);
  expect(await retain()).toBe(id);
  expect(await read(owner, id)).toEqual(waiting);
  expect(calls).toEqual([undefined, 'schema:keywords']);
  const restarted = preparation(owner, async (received, _context, property) => {
    calls.push(property);
    expect(received).toEqual(job);
    return { status: 'settled', job, cost };
  });
  await restarted.run(id, first.revision);
  expect(await read(owner, id)).toEqual(waiting);
  await restarted.run(id, waiting.revision);
  await restarted.stop();
  expect(calls).toEqual([undefined, 'schema:keywords', 'schema:keywords']);
  expect(await read(owner, id)).toBeNull();
});

test('a restarted repair backs off unchanged results and resumes bounded work immediately on progress', async () => {
  const owner = prefix();
  const store = createPublicPreparationStore(pool, owner);
  const job = repairJob();
  const id = await store.retain({ kind: 'repair', key: JSON.stringify(job), job }, Date.now() + 60_000);
  const stalled: DefaultPublicFilterRuntime['repair'] = async () => ({
    status: 'unready',
    reason: 'source_pending',
    cost,
  });
  for (const delayMs of [1000, 2000]) {
    const runtime = preparation(owner, stalled);
    await runtime.run(id, (await read(owner, id))!.revision);
    await runtime.stop();
    const record = (await read(owner, id))!;
    expect(record.locator.retry).toEqual({ reason: 'source_pending', delayMs });
    expect(Number(record.due_at)).toBeGreaterThan(Date.now());
    await pool.query('UPDATE search.public_preparation SET due_at=0 WHERE partition_no=0 AND id=$1', [id]);
  }
  let pages = 0;
  const resumed = preparation(owner, async () => ({ status: ++pages === 3 ? 'settled' : 'progress', job, cost }));
  await resumed.run(id, (await read(owner, id))!.revision);
  await resumed.stop();
  expect(pages).toBe(3);
  expect(await read(owner, id)).toBeNull();
});

test.each(['mixed', 'prepared'] as const)(
  'verified %s repair keeps one lease until a retry needs its own revision',
  async (kind) => {
    const owner = prefix();
    const store = createPublicPreparationStore(pool, owner);
    const seed = repairJob();
    const job =
      kind === 'mixed'
        ? { ...seed, consumer: { ...seed.consumer, physicalTarget: owner + 'discovery-g1' } }
        : { ...seed, job: '0:bootstrap:0%3A' + crypto.randomUUID() };
    const id = await store.retain({ kind: 'repair', key: JSON.stringify(job), job }, Date.now() + 60_000);
    const original = (await read(owner, id))!;
    const revisions: string[] = [];
    const worker = preparation(owner, async () => {
      const lease = (await read(owner, id))!;
      revisions.push(lease.revision);
      expect(Number(lease.lease_until)).toBeGreaterThan(Date.now());
      if (revisions.length === 5) return { status: 'unready', reason: 'source_pending', cost };
      return { status: 'progress', job, cost, ...(kind === 'prepared' && { preparationAdvanced: true as const }) };
    });
    try {
      await worker.run(id, original.revision);
      const retry = (await read(owner, id))!;
      expect(revisions).toHaveLength(5);
      expect(new Set(revisions).size).toBe(1);
      expect(retry.revision).not.toBe(revisions[0]!);
      expect(retry.lease_until).toBe('0');
      expect(retry.locator.retry).toEqual({ reason: 'source_pending', delayMs: 1000 });
      await worker.run(id, original.revision);
      expect(revisions).toHaveLength(5);
    } finally {
      await worker.stop();
    }
  },
);

test('a committed Type page holds the original lease for four turns and yields to a new delivery', async () => {
  const owner = prefix();
  const store = createPublicPreparationStore(pool, owner);
  const seed = repairJob();
  const job = {
    consumer: { ...seed.consumer, physicalTarget: owner + 'subjects-g1' },
    job: '0:' + crypto.randomUUID(),
  };
  const id = await store.retain({ kind: 'repair', key: JSON.stringify(job), job }, Date.now() + 60_000);
  const original = (await read(owner, id))!;
  const revisions: string[] = [];
  const worker = preparation(owner, async () => {
    revisions.push((await read(owner, id))!.revision);
    return { status: 'progress', job, typeFacetPage: true, cost };
  });
  try {
    await worker.run(id, original.revision);
  } finally {
    await worker.stop();
  }
  expect(revisions).toHaveLength(4);
  expect(new Set(revisions).size).toBe(1);
  const next = (await read(owner, id))!;
  expect(next.lease_until).toBe('0');
  expect(next.revision).not.toBe(revisions[0]!);
  const resumed = preparation(owner);
  try {
    await resumed.run(id, original.revision);
    expect((await read(owner, id))!.revision).toBe(next.revision);
    await resumed.run(id, next.revision);
    expect(await read(owner, id)).toBeNull();
  } finally {
    await resumed.stop();
  }
});

test('a retired physical generation ends the retained repair delivery', async () => {
  const owner = prefix();
  const store = createPublicPreparationStore(pool, owner);
  const job = repairJob();
  const id = await store.retain({ kind: 'repair', key: JSON.stringify(job), job }, Date.now() + 60_000);
  const { revision } = (await read(owner, id))!;
  const runtime = preparation(owner, async () => ({ status: 'retired' }));
  try {
    await runtime.run(id, revision);
    expect(await read(owner, id)).toBeNull();
    expect(await store.claim(id, revision, Date.now() + 30_000)).toBeNull();
  } finally {
    await runtime.stop();
  }
});

test('due discovery recovers a ready enrollment successor after an interrupted delivery', async () => {
  const owner = prefix();
  const store = createPublicPreparationStore(pool, owner);
  const frontier = population('enrollment');
  const id = await store.retain(frontier, Date.now() + 86_400_000);
  const original = (await read(owner, id))!;
  const claim = (await store.claim(id, original.revision, Date.now() + 30_000))!;
  const revision = await store.advance(claim, { ...frontier, phase: 'activate' }, 0, Date.now() + 30_000);
  expect(revision).not.toBeNull();
  const restarted = createPublicPreparationStore(pool, owner);
  const recovered = await restarted.claimDue(Date.now() + 30_000);
  expect(recovered).toMatchObject({ id, locator: { phase: 'activate' } });
  expect(BigInt(recovered!.revision)).toBe(BigInt(revision!) + 1n);
  expect(await store.claim(id, revision!, Date.now() + 30_000)).toBeNull();
});

test('a ready stock population crosses the fourth turn and hands off its first blocked drain', async () => {
  const owner = prefix();
  const frontier = { ...population(), publication: crypto.randomUUID(), phase: 'native' as const };
  const index = subjectIndexName(owner, frontier.generation);
  const store = createPublicPreparationStore(pool, owner);
  const id = await store.retain(frontier, Date.now() + 86_400_000);
  const initial = (await read(owner, id))!;
  const deadlines: number[] = [];
  let checks = 0;
  let steps = 0;
  let drains = 0;
  const publication: Pick<DefaultPublicFilterRuntime['publication'], 'step' | 'activate'> = {
    async step(job, context) {
      expect(job.job).toBe(frontier.publication);
      deadlines.push(context.deadline);
      return { status: ++steps === 4 ? 'reconciled' : 'progress', job, cost, allowColdContinuation: true };
    },
    async activate(job, context) {
      expect(job.job).toBe(frontier.publication);
      deadlines.push(context.deadline);
      return {
        status: 'preparing',
        next: 'activate',
        advanced: ++drains === 1,
        job,
        cost,
        allowColdContinuation: true,
      };
    },
  };
  const active = createPublicPreparation({
    pool,
    prefix: owner,
    search: {
      async request(_method: string, path: string) {
        expect(path).toBe(`/${index}/_settings`);
        checks++;
        return { status: 200, body: { [index]: { settings: { index: { uuid: frontier.uuid } } } } };
      },
    } as unknown as OpenSearch,
    source: {} as PublicPreparationOptions['source'],
    listing: {} as PublicPreparationOptions['listing'],
    runtime: { publication } as DefaultPublicFilterRuntime,
  });
  try {
    await pool.query(
      `INSERT INTO search.generation_publication(job,physical_target,consumer,prefix,generation,family,
        native_incarnation,activated_at,kinds,source_home,binding)
       VALUES($1,$2,'{}',$3,1,'subjects',$4,'fixture',ARRAY['schema:Book'],0,'{}')`,
      [frontier.publication, index, owner, frontier.uuid],
    );
    await active.run(id, initial.revision);
    expect([steps, drains, checks]).toEqual([4, 2, 6]);
    expect(new Set(deadlines).size).toBe(1);
    const waiting = (await read(owner, id))!;
    expect(BigInt(waiting.revision) - BigInt(initial.revision)).toBe(12n);
    expect(waiting).toMatchObject({
      lease_until: '0',
      locator: { phase: 'activate', retry: { reason: 'activation:activate', delayMs: 1000 } },
    });
    await active.run(id, initial.revision);
    expect(await read(owner, id)).toEqual(waiting);
    expect(checks).toBe(6);
  } finally {
    await active.stop();
    await pool.query('DELETE FROM search.generation_publication WHERE partition_no=0 AND job=$1', [
      frontier.publication,
    ]);
  }
});

test('native delivery survives pre-claim shutdown and never consumes a delayed successor early', async () => {
  const owner = prefix();
  const store = createPublicPreparationStore(pool, owner);
  const job = repairJob();
  const id = await store.retain({ kind: 'repair', key: JSON.stringify(job), job }, Date.now() + 86_400_000);
  const prior = await read(owner, id);
  const stopped = preparation(owner);
  await stopped.pause();
  expect(await stopped.run()).toBe(false);
  await stopped.stop();
  expect(await stopped.run()).toBe(false);
  expect(await read(owner, id)).toEqual(prior);

  const held = await store.claimDue(Date.now() + 30_000);
  expect(held?.id).toBe(id);
  await store.advance(held!, held!.locator, 60_000);
  const delayed = await read(owner, id);
  const restarted = preparation(owner);
  expect(await restarted.run()).toBe(false);
  expect(await read(owner, id)).toEqual(delayed);
  await pool.query('UPDATE search.public_preparation SET due_at=0 WHERE partition_no=0 AND id=$1', [id]);
  const owners = await Promise.all([restarted.run(), restarted.run()]);
  expect(owners.filter(Boolean)).toHaveLength(1);
  expect(await read(owner, id)).toBeNull();
  expect(
    (
      await pool.query('SELECT 1 FROM dbos.workflow_status WHERE workflow_uuid LIKE $1 LIMIT 1', [
        'search.publicPreparation:' + id + ':%',
      ])
    ).rows,
  ).toEqual([]);
  await restarted.stop();
});

test('expired claims recover once and a stale claimed revision cannot overwrite the newer frontier', async () => {
  const owner = prefix();
  const store = createPublicPreparationStore(pool, owner);
  const frontier = population('recover');
  const id = await store.retain(frontier, Date.now() + 86_400_000);
  const original = await read(owner, id);
  const claimed = await store.claim(id, original!.revision, Date.now() + 30_000);
  expect(claimed).not.toBeNull();
  await pool.query(
    `UPDATE search.public_preparation SET lease_until = $4
     WHERE partition_no = 0 AND prefix = $1 AND id = $2 AND revision = $3`,
    [owner, id, claimed!.revision, Date.now() - 1],
  );
  const live = await store.claimDue(Date.now() + 30_000);
  expect(live?.id).toBe(id);
  expect(BigInt(live!.revision)).toBe(BigInt(claimed!.revision) + 1n);
  expect(await store.claimDue(Date.now() + 30_000)).toBeNull();
  await store.advance(claimed!, { ...frontier, phase: 'replay' });
  expect((await read(owner, id))?.locator).toEqual(frontier);
  await store.advance(live!, { ...frontier, phase: 'native' });
  expect((await read(owner, id))?.locator).toMatchObject({ phase: 'native' });
  const current = { ...frontier, meaning: 'current-release' };
  expect(await store.retain(current, Date.now() + 86_400_000)).toBe(id);
  const rebound = await read(owner, id);
  expect(rebound?.locator).toEqual(current);
  expect(Number(rebound!.revision)).toBeGreaterThan(Number(live!.revision));
  await store.advance(live!, { ...frontier, phase: 'replay' });
  expect((await read(owner, id))?.locator).toEqual(current);
  const admitted = await store.claim(id, rebound!.revision, Date.now() + 30_000);
  await store.advance(admitted!, { ...current, publication: 'native-publication' });
  const pinned = await read(owner, id);
  await store.retain({ ...current, meaning: 'later-release' }, Date.now() + 86_400_000);
  expect((await read(owner, id))?.locator).toEqual(pinned?.locator);
});

test('stale unpublished population advances to the active native release before preparation', async () => {
  await bootstrapRelease(pool, bundledRelease);
  const owner = prefix();
  const frontier = { ...population('active-release-change'), meaning: 'stale-release' };
  const store = createPublicPreparationStore(pool, owner);
  const id = await store.retain(frontier, Date.now() + 86_400_000);
  const release = await activeRelease(pool);
  expect(release).not.toBeNull();

  const index = subjectIndexName(owner, frontier.generation);
  const search = {
    async request(_method: string, path: string) {
      if (path.endsWith('/_mapping')) return { status: 200, body: { [index]: { mappings: { properties: {} } } } };
      if (path.endsWith('/_settings'))
        return { status: 200, body: { [index]: { settings: { index: { uuid: frontier.uuid } } } } };
      throw new Error(`Unexpected Search request ${path}`);
    },
  } as unknown as OpenSearch;
  const preparation = createPublicPreparation({
    pool,
    prefix: owner,
    search,
    source: {} as PublicPreparationOptions['source'],
    listing: {} as PublicPreparationOptions['listing'],
    runtime: {
      async preparePublication() {
        throw new Error('A stale release must not register native preparation');
      },
    } as unknown as DefaultPublicFilterRuntime,
  });

  try {
    await preparation.run(id, (await read(owner, id))!.revision);
    const current = await read(owner, id);
    expect(current?.locator).toMatchObject({ meaning: release!.digest, publication: null, phase: 'native' });
    expect(Number(current!.revision)).toBeGreaterThan(1);
  } finally {
    await preparation.stop();
  }
});

test('Book publication queues its original repair once and skips fresh enrollment', async () => {
  const owner = prefix();
  const target = { prefix: owner, generation: 2, uuid: 'original-uuid', incarnation: crypto.randomUUID() };
  const seed = repairJob();
  const physicalTarget = discoveryIndexName(owner, target.generation);
  const job = {
    ...seed,
    consumer: { ...seed.consumer, physicalTarget, incarnation: target.uuid },
  };
  const runtime: Pick<DefaultPublicFilterRuntime, 'publishBookView' | 'prepareDefaultHome'> = {
    async publishBookView(candidate) {
      expect(candidate).toEqual(target);
      return { status: 'repair', job };
    },
    async prepareDefaultHome() {
      throw new Error('An identified original Book repair must not trigger a fresh enrollment');
    },
  };
  const active = createPublicPreparation({
    pool,
    prefix: owner,
    search: {} as OpenSearch,
    source: {} as PublicPreparationOptions['source'],
    listing: {} as PublicPreparationOptions['listing'],
    runtime: runtime as DefaultPublicFilterRuntime,
  });

  try {
    expect(await active.publishBookView(target, Date.now() + 30_000)).toBe(false);
    await active.prepareDefaultHome(target, Date.now() + 30_000, 'book-filters');

    const { rows } = await pool.query<{ id: string; locator: PreparationRecord['locator'] }>(
      'SELECT id,locator FROM search.public_preparation WHERE partition_no=0 AND prefix=$1',
      [owner],
    );
    expect(rows.map(({ locator }) => locator)).toEqual([
      { kind: 'repair', key: JSON.stringify([physicalTarget, job.job]), job },
    ]);
  } finally {
    await active.stop();
  }
});

test('Book settlement retries publication and reopens its original repair under the same revision lineage', async () => {
  const owner = prefix();
  const target = { prefix: owner, generation: 1, uuid: 'engine-copy', incarnation: crypto.randomUUID() };
  const seed = repairJob();
  const job = {
    ...seed,
    consumer: { ...seed.consumer, physicalTarget: discoveryIndexName(owner, 1), incarnation: target.uuid },
  };
  const store = createPublicPreparationStore(pool, owner);
  const id = await store.retain({ kind: 'repair', key: JSON.stringify(job), job }, Date.now() + 60_000);
  const settlement = { releaseDigest: 'm', registration: 'book-registration', bootstrap: crypto.randomUUID() };
  const calls: string[] = [];
  let publications = 0;
  const runtime: Pick<DefaultPublicFilterRuntime, 'repair' | 'publishBookView'> = {
    async repair(original) {
      expect(original).toEqual(job);
      calls.push('repair');
      return { status: 'settled', job, cost, bookView: { target, settlement } };
    },
    async publishBookView(current, _context, original) {
      expect(current).toEqual(target);
      expect(original).toEqual(settlement);
      calls.push('publish');
      publications++;
      if (publications === 1) return { status: 'waiting' };
      if (publications === 2) return { status: 'repair', job };
      return { status: 'published' };
    },
  };
  const active = createPublicPreparation({
    pool,
    prefix: owner,
    search: {} as OpenSearch,
    source: {} as PublicPreparationOptions['source'],
    listing: {} as PublicPreparationOptions['listing'],
    runtime: runtime as DefaultPublicFilterRuntime,
  });
  const makeDue = () =>
    pool.query('UPDATE search.public_preparation SET due_at=0 WHERE partition_no=0 AND prefix=$1 AND id=$2', [
      owner,
      id,
    ]);
  try {
    await active.run(id, (await read(owner, id))!.revision);
    expect(calls).toEqual(['repair', 'publish']);
    const waiting = (await read(owner, id))!;
    expect(waiting).toMatchObject({
      lease_until: '0',
      locator: {
        job,
        bookView: { target, settlement, retryUntil: Number(waiting.expires_at) },
        retry: { reason: 'book-publication' },
      },
    });

    await makeDue();
    await active.run(id, waiting.revision);
    const repair = (await read(owner, id))!;
    expect(repair.locator).toEqual({
      kind: 'repair',
      key: JSON.stringify([job.consumer.physicalTarget, job.job]),
      job,
      retry: { reason: 'book-checkpoint', delayMs: 1000 },
    });
    await makeDue();
    await active.run(id, repair.revision);
    expect(calls).toEqual(['repair', 'publish', 'publish', 'repair', 'publish']);
    expect(await read(owner, id)).toBeNull();
  } finally {
    await active.stop();
  }
});

test('an ordinary expired locator is dropped on claim without repair or population work', async () => {
  const owner = prefix();
  const job = repairJob();
  const store = createPublicPreparationStore(pool, owner);
  const active = preparation(owner, async () => {
    throw new Error('expired locators must not call repair');
  });
  const id = await store.retain({ kind: 'repair', key: JSON.stringify(job), job }, Date.now() - 1);
  const record = await read(owner, id);
  await active.run(id, record!.revision);
  expect(await read(owner, id)).toBeNull();
});

test('an expired Subject delivery drains its own partial input across revisions without resuming scoring', async () => {
  const owner = prefix();
  const job = {
    consumer: { ...repairJob().consumer, physicalTarget: subjectIndexName(owner, 1) },
    job: `0:bootstrap:0%3A${crypto.randomUUID()}`,
  };
  const store = createPublicPreparationStore(pool, owner);
  const until = Date.now() - 1;
  const id = await store.retain({ kind: 'repair', key: JSON.stringify(job), job }, until);
  let calls = 0;
  const active = preparation(
    owner,
    async () => {
      throw new Error('an expired literal cannot start another scoring step');
    },
    async (original) => {
      expect(original).toEqual(job);
      return ++calls === 1 ? 'drain' : 'done';
    },
  );
  try {
    const first = (await read(owner, id))!;
    await active.run(id, first.revision);
    const remaining = (await read(owner, id))!;
    expect(Number(remaining.expires_at)).toBe(until);
    await active.run(id, first.revision);
    expect(calls).toBe(1);
    await active.run(id, remaining.revision);
    expect(calls).toBe(2);
    expect(await read(owner, id)).toBeNull();
  } finally {
    await active.stop();
  }
});

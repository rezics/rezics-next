import { afterAll, expect, test } from 'bun:test';
import { createPool } from '../../src/database/pool.ts';
import { withBookBindingSteps } from '../../src/request/book-binding-steps.ts';
import { closeExhaustedBookFirstWindow, singlePageControls } from '../../src/search/book-page-controls.ts';
import { lockHomeOrderRead } from '../../src/search/home-order-lock.ts';
import {
  closeFencedBookLease,
  createPublicFilterCustody,
  drainExpiredServingPits,
  stepRetainedObservationErasure,
} from '../../src/search/public-filter-custody.ts';
import {
  claimDuePublicClose,
  readPublicClose,
  retainBookRankWindowExpiry,
  retainPublicClose,
} from '../../src/search/public-preparation-store.ts';
import { createPublicPreparation, type PublicPreparationOptions } from '../../src/search/public-preparation.ts';
import { insertSegmentRows } from '../../src/search/public-filter-preparation-segment.ts';
import { encode, tree } from '../../src/search/public-filter-codec.ts';
import type { PublicFilterQueriedObservation } from '../../src/search/public-filter-consumer-contract.ts';
import type { OpenSearch } from '../../src/search/opensearch.ts';

const url = process.env.DATABASE_URL;
if (!url) throw new Error('DATABASE_URL must name the migrated test database');
const pool = createPool(url);
const custody = createPublicFilterCustody(pool);
afterAll(async () => {
  await custody.close();
  await pool.end();
});

test('a restarted Book expiry worker scrubs only its independently adopted prepared window', async () => {
  const f = await seed();
  const build = crypto.randomUUID();
  const observation = `0:${build}`;
  const queried: PublicFilterQueriedObservation = {
    consumer: f.first.consumer,
    snapshot: { kind: 'prepared', observation, build, generation: 1n },
  };
  const client = await pool.connect();
  const expires = Date.now() + 2000;
  try {
    await client.query('BEGIN');
    await client.query(
      `INSERT INTO search.public_filter_prepared
       (partition_no,registration,build,generation,rows,segment_state,raw_count,output_count,raw_exhausted)
       VALUES(0,$1,$2,1,$3,'complete',1,1,true)`,
      [f.registration, build, encode([])],
    );
    await client.query(
      `INSERT INTO search.public_filter_observation
       (partition_no,observation,registration,queried,covered,expires_at,state,prepared_build,prepared_generation)
       VALUES(0,$1,$2,$3,$4,$5,'open',$6,1)`,
      [observation, f.registration, encode(queried), encode({ observation }), expires, build],
    );
    expect(
      await insertSegmentRows(
        (statement, values) => client.query(statement, values),
        { partition: 0, registration: f.registration, build, generation: 1n },
        [
          {
            rawOrdinal: 0,
            outputOrdinal: 0,
            payload: { hit: { rank: 1 }, owner: { original: 'book', terminal: 'book' } },
          },
        ],
      ),
    ).toBe(1);
    expect(await retainBookRankWindowExpiry(client, f.prefix, queried, f.registration, expires + 1)).toBe(false);
    expect(await retainBookRankWindowExpiry(client, f.prefix, queried, f.registration, expires)).toBe(true);
    expect(await retainBookRankWindowExpiry(client, f.prefix, queried, f.registration, expires)).toBe(true);
    expect((await client.query('COMMIT')).command).toBe('COMMIT');
  } finally {
    await client.query('ROLLBACK');
    client.release();
  }
  expect(await claimDuePublicClose(pool, f.prefix, f.context.deadline)).toBeUndefined();
  const worker = createPublicPreparation({
    pool,
    prefix: f.prefix,
    work: {} as PublicPreparationOptions['work'],
    search: {} as OpenSearch,
    source: {} as PublicPreparationOptions['source'],
    listing: {} as PublicPreparationOptions['listing'],
    runtime: {} as PublicPreparationOptions['runtime'],
  });
  try {
    await Bun.sleep(Math.max(0, expires - Date.now() + 20));
    await worker.discover();
    const pending = () => pool.query('SELECT 1 FROM search.public_preparation WHERE prefix=$1', ['close:' + f.prefix]);
    const wait = Date.now() + 3000;
    while ((await pending()).rowCount && Date.now() < wait) await Bun.sleep(20);
    expect((await pending()).rowCount).toBe(0);
    expect(
      (await pool.query('SELECT 1 FROM search.public_filter_observation WHERE observation=$1', [observation])).rowCount,
    ).toBe(0);
    expect((await pool.query('SELECT 1 FROM search.public_filter_prepared WHERE build=$1', [build])).rowCount).toBe(0);
    expect(
      (await pool.query('SELECT 1 FROM search.public_filter_preparation_segment WHERE build=$1', [build])).rowCount,
    ).toBe(0);
    expect(await f.state()).toEqual({ search: 'open', source: 'adopted', owned: 1 });
  } finally {
    await worker.stop();
  }
});

async function seed(hasClaim = false) {
  const bootstrap = crypto.randomUUID();
  const readDefinition = crypto.randomUUID();
  const source = crypto.randomUUID();
  const configuration = crypto.randomUUID();
  const prefix = 'close-' + bootstrap + '-';
  const physicalTarget = prefix + 'discovery-g1';
  const registration = crypto.randomUUID().replaceAll('-', '').repeat(2);
  const observation = '0:' + bootstrap;
  const context = { deadline: Date.now() + 20_000 };
  const first: PublicFilterQueriedObservation = {
    snapshot: { kind: 'pit', observation, pit: 'pit0' },
    consumer: {
      physicalTarget,
      incarnation: 'fixture',
      consumerGeneration: 'consumer',
      projectionGeneration: readDefinition,
      meaningDigest: 'release',
      readDefinition,
    },
  };
  await pool.query(
    "INSERT INTO semantic.public_filter_source(partition_no,source_id,configuration,route_digest,owner_epoch,family) SELECT 0,$1,$2,$3,epoch,'global-subject-v1' FROM core.partition WHERE partition_no=0",
    [source, configuration, bootstrap.replaceAll('-', '').repeat(2)],
  );
  await pool.query(
    "INSERT INTO semantic.public_filter_read_definition(partition_no,read_definition,source_id,configuration,release_digest,capture_digest,capture,dependency_keys) VALUES(0,$1,$2,$3,'release','capture',$4,'[]')",
    [readDefinition, source, configuration, encode({})],
  );
  await pool.query(
    "INSERT INTO semantic.public_filter_bootstrap(partition_no,bootstrap,read_definition,request_key,consumer,snapshot_kind,native_snapshot,owner_epoch,source_position,state,queried,coverage_generation,coverage_publication) SELECT 0,$1,$2,'pit:'||$1::uuid::text||':'||$5::uuid::text,$4,'pit',pg_current_snapshot(),epoch,position,'adopted',$3,3,$5 FROM core.partition WHERE partition_no=0",
    [bootstrap, readDefinition, observation, JSON.stringify(tree(first.consumer, 'value')), crypto.randomUUID()],
  );
  await pool.query(
    'INSERT INTO search.public_filter_target(partition_no,physical_target,incarnation) VALUES(0,$1,$2)',
    [physicalTarget, first.consumer.incarnation],
  );
  await pool.query(
    "INSERT INTO search.public_filter_registration(partition_no,id,physical_target,consumer,definition,state) VALUES(0,$1,$2,$3,'fixture','active')",
    [registration, physicalTarget, encode(first.consumer)],
  );
  await pool.query(
    "INSERT INTO search.public_filter_observation(partition_no,observation,registration,queried,covered,expires_at,state,consumer_work,consumer_bootstrap) VALUES(0,$1,$2,$3,$4,$5,'open','work',$1)",
    [observation, registration, encode(first), encode({ observation }), context.deadline],
  );
  await pool.query("INSERT INTO search.public_filter_pit VALUES(0,$1,'root','pit0','owned')", [observation]);
  if (hasClaim)
    await pool.query(
      "INSERT INTO search.public_filter_pit_claim(partition_no,bootstrap,registration,deadline,target_prefix,retry_after,state) VALUES(0,$1,$2,$3,$4,$3,'handed')",
      [bootstrap, registration, context.deadline, prefix],
    );
  const state = async () =>
    (
      await pool.query(
        "SELECT o.state AS search,b.state AS source,(SELECT count(*)::integer FROM search.public_filter_pit p WHERE (p.partition_no,p.observation)=(o.partition_no,o.observation) AND p.state='owned') AS owned FROM search.public_filter_observation o CROSS JOIN semantic.public_filter_bootstrap b WHERE (o.partition_no,o.observation)=(0,$1) AND (b.partition_no,b.bootstrap)=(0,$2)",
        [observation, bootstrap],
      )
    ).rows[0];
  const reference = async (q: PublicFilterQueriedObservation) => {
    const acquired = await custody.acquire(q, context);
    if (acquired.status !== 'acquired') throw new Error(acquired.reason);
    return acquired.use;
  };
  return { context, first, prefix, registration, reference, state };
}

test('request expiry retires an attached mixed window and its execution only after exact PIT closure', async () => {
  const f = await seed();
  const observation = f.first.snapshot.observation;
  const use = await f.reference(f.first);
  const execution = { id: crypto.randomUUID(), start: { observation }, ownRows: [] };
  expect((await custody.appendExecution({ use, execution }, f.context)).status).toBe('appended');
  let attempts = 0;
  const engine: OpenSearch = {
    async request<T>(method: string, path: string, body: unknown) {
      expect([method, path, body]).toEqual(['DELETE', '/_search/point_in_time', { pit_id: ['pit0'] }]);
      return { status: 200, body: { pits: [{ pit_id: 'pit0', successful: ++attempts > 1 }] } as T };
    },
    async bulk() {
      throw new Error('Retirement cannot dispatch a writer');
    },
  };
  const drain = () => drainExpiredServingPits(pool, engine, f.prefix, f.context);
  await drain();
  expect(await f.state()).toEqual({ search: 'open', source: 'adopted', owned: 1 });
  const due = () =>
    pool.query(
      'UPDATE search.public_filter_observation SET expires_at=$2,window_retry_after=NULL WHERE (partition_no,observation)=(0,$1)',
      [observation, Date.now() - 1],
    );
  await due();
  await drainExpiredServingPits(pool, engine, 'another-', f.context);
  expect(await f.state()).toEqual({ search: 'open', source: 'adopted', owned: 1 });
  await drain();
  expect(attempts).toBe(0);
  expect(await f.state()).toEqual({ search: 'closing', source: 'adopted', owned: 1 });
  await custody.release(use, f.context);
  await due();
  await drain();
  expect(attempts).toBe(1);
  expect(await f.state()).toEqual({ search: 'closing', source: 'adopted', owned: 1 });
  await due();
  await drain();
  await drain();
  expect(attempts).toBe(2);
  const result = await pool.query(
    `SELECT
       (SELECT count(*) FROM search.public_filter_observation WHERE observation=$1)
       +(SELECT count(*) FROM search.public_filter_pit WHERE observation=$1)
       +(SELECT count(*) FROM search.public_filter_execution WHERE observation=$1)
       +(SELECT count(*) FROM semantic.public_filter_bootstrap WHERE (partition_no,bootstrap)=(0,$2)) AS remaining,
       EXISTS (SELECT FROM search.public_filter_registration WHERE (partition_no,id,state)=(0,$3,'active')) AS reusable`,
    [observation, observation.slice(2), f.registration],
  );
  expect(result.rows).toEqual([{ remaining: '0', reusable: true }]);
}, 30_000);

test('retiring a Book request reference on FINAL leaves its cursor and sibling reference live', async () => {
  const f = await seed();
  const use = await f.reference(f.first);
  const sibling = await f.reference(f.first);
  const references = async () =>
    (
      await pool.query<{ token: string }>(
        'SELECT token::text FROM search.public_filter_reference WHERE (partition_no,observation)=(0,$1) ORDER BY token',
        [use.observation],
      )
    ).rows.map(({ token }) => token);
  const client = await pool.connect();
  try {
    await client.query('BEGIN ISOLATION LEVEL REPEATABLE READ');
    expect(await custody.releaseBookReference(use, client, f.context)).toMatchObject({ status: 'released' });
    expect(await references()).toEqual([sibling.token, use.token].sort());
    await client.query('ROLLBACK');
    expect(await references()).toEqual([sibling.token, use.token].sort());
    await client.query('BEGIN ISOLATION LEVEL REPEATABLE READ');
    const released = await custody.releaseBookReference(use, client, f.context);
    if (released.status !== 'released') throw new Error(released.reason);
    await client.query('COMMIT');
    expect(await custody.notifyBookReferenceReleased(use, f.context)).toMatchObject({
      status: 'released',
      cost: { statements: 0 },
    });
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
  expect(await references()).toEqual([sibling.token]);
  expect(await custody.release(use, f.context)).toMatchObject({ status: 'released' });
  expect(await f.state()).toEqual({ search: 'open', source: 'adopted', owned: 1 });
  const resumed = await f.reference(f.first);
  expect(await references()).toEqual([resumed.token, sibling.token].sort());
  expect(await custody.release(resumed, f.context)).toMatchObject({ status: 'released' });
  const deleted = Promise.withResolvers<void>();
  const engine: OpenSearch = {
    async request<T>() {
      deleted.resolve();
      return { status: 200, body: { pits: [{ pit_id: 'pit0', successful: true }] } as T };
    },
    async bulk() {
      throw new Error('Closing a retained PIT cannot send a bulk write');
    },
  };
  const closing = custody.closeObservation(f.first, engine, f.context);
  for (let attempt = 0; attempt < 200 && (await f.state()).search === 'open'; attempt++) await Bun.sleep(5);
  expect((await f.state()).search).toBe('closing');
  const retiring = await pool.connect();
  try {
    await retiring.query('BEGIN ISOLATION LEVEL REPEATABLE READ');
    const released = await custody.releaseBookReference(sibling, retiring, f.context);
    if (released.status !== 'released') throw new Error(released.reason);
    expect((await references()).length).toBe(1);
    await retiring.query('COMMIT');
    expect(await custody.notifyBookReferenceReleased(sibling, f.context)).toMatchObject({ status: 'released' });
  } catch (error) {
    await retiring.query('ROLLBACK');
    throw error;
  } finally {
    retiring.release();
  }
  const woke = await Promise.race([deleted.promise.then(() => true), Bun.sleep(2000).then(() => false)]);
  expect(woke).toBe(true);
  expect(await closing).toMatchObject({ status: 'closed' });
}, 30_000);

test('an exhausted independent Book PIT closes all rotations and the exact Source cut together', async () => {
  const f = await seed();
  const firstUse = await f.reference(f.first);
  let queried = f.first;
  let rotationKeys = 0;
  for (const pit of ['pit1', 'pit2', 'pit3']) {
    const retained = await custody.retainPit({ queried, pit, use: firstUse }, f.context);
    if (retained.status !== 'retained') throw new Error(retained.reason);
    queried = retained.queried;
    rotationKeys += retained.cost.inputKeys;
  }
  expect(rotationKeys).toBe(24);
  expect(await custody.release(firstUse, f.context)).toMatchObject({ status: 'released', cost: { inputKeys: 3 } });
  expect(await f.state()).toEqual({ search: 'open', source: 'adopted', owned: 4 });

  const use = await f.reference(queried);
  const batches: string[][] = [];
  const engine: OpenSearch = {
    async request<T>(method: string, path: string, body: unknown) {
      expect([method, path]).toEqual(['DELETE', '/_search/point_in_time']);
      const ids = (body as { pit_id: string[] }).pit_id;
      batches.push([...ids].sort());
      const pits = ids.toReversed().map((pit_id) => ({ pit_id, successful: batches.length > 1 || pit_id !== 'pit2' }));
      if (batches.length === 2) pits[0] = pits[1]!;
      return {
        status: 200,
        body: { pits } as T,
      };
    },
    async bulk() {
      throw new Error('Unexpected engine write');
    },
  };
  expect(await custody.closeObservation(f.first, engine, f.context)).toMatchObject({
    status: 'unready',
    reason: 'observation_lost',
  });
  expect(batches).toHaveLength(0);
  expect(await custody.closeObservation(queried, engine, f.context, use, true)).toMatchObject({
    status: 'unavailable',
  });
  expect(await f.state()).toEqual({ search: 'closing', source: 'adopted', owned: 4 });
  expect(await custody.closeObservation(queried, engine, f.context, use, true)).toMatchObject({
    status: 'unavailable',
  });
  expect(await f.state()).toEqual({ search: 'closing', source: 'adopted', owned: 4 });
  expect(await custody.closeObservation(queried, engine, f.context, use, true)).toMatchObject({
    status: 'closed',
    sourceRetired: true,
    cost: { inputKeys: 20, statements: 3, engineRequests: 1 },
  });
  expect(await f.state()).toEqual({ search: 'closed', source: 'aborted', owned: 0 });
  expect(await custody.closeObservation(queried, engine, f.context, use, true)).toMatchObject({ status: 'closed' });
  expect(batches).toEqual(Array.from({ length: 3 }, () => ['pit0', 'pit1', 'pit2', 'pit3']));

  const unchanged = await seed();
  const unchangedUse = await unchanged.reference(unchanged.first);
  expect(await custody.closeObservation(unchanged.first, engine, unchanged.context, unchangedUse, true)).toMatchObject({
    status: 'closed',
    sourceRetired: true,
    cost: { inputKeys: 17, statements: 3, engineRequests: 1 },
  });
  expect(await unchanged.state()).toEqual({ search: 'closed', source: 'aborted', owned: 0 });

  const stillClaimed = await seed(true);
  const claimUse = await stillClaimed.reference(stillClaimed.first);
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    expect(await custody.fenceExhaustedBook(stillClaimed.first, claimUse, client, stillClaimed.context)).toMatchObject({
      status: 'fenced',
    });
    expect(
      await retainPublicClose(pool, stillClaimed.prefix, stillClaimed.first, stillClaimed.context.deadline, client),
    ).toEqual({ status: 'changed' });
  } finally {
    await client.query('ROLLBACK');
    client.release();
  }
  const closed = await custody.closeObservation(stillClaimed.first, engine, stillClaimed.context, claimUse, true);
  expect(closed.status).toBe('closed');
  expect('sourceRetired' in closed).toBe(false);
  expect(await stillClaimed.state()).toEqual({ search: 'closed', source: 'adopted', owned: 0 });
}, 30_000);

test('the fenced PIT inventory waits for a published Home reader and checks outstanding engine tasks', async () => {
  const f = await seed(true);
  const observation = f.first.snapshot.observation;
  await pool.query(
    `UPDATE search.public_filter_pit_claim SET home_published_at=$2,home_release_head=1
     WHERE (partition_no,bootstrap)=(0,substring($1 from 3)::uuid)`,
    [observation, Date.now()],
  );

  const requests: string[] = [];
  const engine: OpenSearch = {
    async request<T>(method: string, path: string) {
      requests.push(`${method} ${path}`);
      const body = method === 'DELETE' ? { pits: [{ pit_id: 'pit0', successful: true }] } : { tasks: [] };
      return { status: 200, body: body as T };
    },
    async bulk() {
      throw new Error('Unexpected engine write');
    },
  };
  const holder = await pool.connect();
  try {
    await holder.query('BEGIN READ ONLY');
    expect((await holder.query(lockHomeOrderRead, [observation])).rows[0]?.locked).toBe(true);
    expect(await custody.closeObservation(f.first, engine, f.context)).toMatchObject({
      status: 'unavailable',
      reason: 'deadline',
    });
    expect(requests).toEqual([]);
    expect(await f.state()).toEqual({ search: 'closing', source: 'adopted', owned: 1 });
  } finally {
    await holder.query('ROLLBACK').finally(() => holder.release());
  }

  expect(await custody.closeObservation(f.first, engine, f.context)).toMatchObject({
    status: 'closed',
    cost: { statements: 3, engineRequests: 2 },
  });
  expect(requests).toEqual(['DELETE /_search/point_in_time', 'GET /_tasks']);
  expect(await f.state()).toEqual({ search: 'closed', source: 'adopted', owned: 0 });
}, 30_000);

test('a restarted Book closer settles the durable FINAL lease and its original Source', async () => {
  const f = await seed();
  const use = await f.reference(f.first);
  const receiptRows = () =>
    pool.query(
      `SELECT revision FROM search.public_preparation
       WHERE partition_no=0 AND prefix=$1 AND kind='close' AND locator->>'observation'=$2`,
      ['close:' + f.prefix, use.observation],
    );
  const client = await pool.connect();
  const retain = async () => {
    expect(await custody.fenceExhaustedBook(f.first, use, client, f.context)).toMatchObject({ status: 'fenced' });
    expect(await retainPublicClose(pool, f.prefix, f.first, f.context.deadline, client)).toMatchObject({
      status: 'claimed',
    });
  };
  try {
    await client.query('BEGIN ISOLATION LEVEL REPEATABLE READ');
    await retain();
    expect((await receiptRows()).rowCount).toBe(0);
    await client.query('ROLLBACK');
    expect((await receiptRows()).rowCount).toBe(0);
    expect(await f.state()).toEqual({ search: 'open', source: 'adopted', owned: 1 });
    await client.query('BEGIN ISOLATION LEVEL REPEATABLE READ');
    await retain();
    await client.query('COMMIT');
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
  expect(await claimDuePublicClose(pool, f.prefix, f.context.deadline)).toBeUndefined();
  const expireLease = () =>
    pool.query(
      `UPDATE search.public_preparation SET due_at=0,lease_until=0
       WHERE partition_no=0 AND prefix=$1 AND kind='close' AND locator->>'observation'=$2`,
      ['close:' + f.prefix, use.observation],
    );
  await expireLease();
  expect(await claimDuePublicClose(pool, f.prefix + 'foreign-', f.context.deadline)).toBeUndefined();
  const pickedUp = await claimDuePublicClose(pool, f.prefix, f.context.deadline);
  if (!pickedUp) throw new Error('Expected the original Book lease after the serving owner was lost');
  expect(pickedUp.locator.book).toBe(true);
  const original = await readPublicClose(pool, pickedUp.locator, f.context.deadline);
  expect(original).toEqual(f.first);
  if (!original) throw new Error('Missing original tuple');
  expect(await readPublicClose(pool, { ...pickedUp.locator, key: 'foreign' }, f.context.deadline)).toBeNull();

  let deletes = 0;
  const engine: OpenSearch = {
    async request<T>() {
      deletes++;
      return { status: 200, body: { pits: [{ pit_id: 'pit0', successful: true }] } as T };
    },
    async bulk() {
      throw new Error('Unexpected engine bulk');
    },
  };
  // A different owner can complete the native close before the recovery lease runs.
  expect(await custody.closeObservation(original, engine, f.context)).toMatchObject({ status: 'closed' });
  expect(await f.state()).toEqual({ search: 'closed', source: 'adopted', owned: 0 });
  // Failure disposal can also start the Source abort after losing the FINAL reply.
  await pool.query(
    "UPDATE semantic.public_filter_bootstrap SET state='aborting' WHERE partition_no=0 AND bootstrap=$1",
    [use.observation.slice(2)],
  );
  expect(await f.state()).toEqual({ search: 'closed', source: 'aborting', owned: 0 });
  const copy = {
    partition: 0,
    registration: f.registration,
    observation: use.observation,
    incarnation: f.first.consumer.incarnation,
  };
  expect(await stepRetainedObservationErasure(pool, copy, engine, f.context)).toMatchObject({ state: 'more' });
  expect(await stepRetainedObservationErasure(pool, copy, engine, f.context)).toMatchObject({
    state: 'pending',
    reason: 'in-use',
  });
  const restarted = createPublicFilterCustody(pool);
  try {
    expect(await readPublicClose(pool, pickedUp.locator, f.context.deadline)).toEqual(original);
    expect(await closeFencedBookLease(restarted, original, engine, f.context)).toMatchObject({ engineRequests: 0 });
    expect(await f.state()).toEqual({ search: 'closed', source: 'aborted', owned: 0 });
    await expireLease();
    const replay = await claimDuePublicClose(pool, f.prefix, f.context.deadline);
    if (!replay) throw new Error('Expected replay after settlement without acknowledgement');
    await pickedUp.complete();
    expect((await receiptRows()).rowCount).toBe(1);
    expect(await closeFencedBookLease(restarted, original, engine, f.context)).toMatchObject({ engineRequests: 0 });
    expect(deletes).toBe(1);
    await replay.complete();
    expect((await receiptRows()).rowCount).toBe(0);
    expect(await stepRetainedObservationErasure(pool, copy, engine, f.context)).toMatchObject({ state: 'removed' });
  } finally {
    await restarted.close();
  }
}, 30_000);

test('Book FINAL can commit the close fence before a fresh reference drain', async () => {
  const f = await seed(true);
  const use = await f.reference(f.first);
  const sibling = await f.reference(f.first);
  await pool.query(
    'UPDATE search.public_filter_observation SET book_rank_copy_cut=\'{"scope":true}\' WHERE (partition_no,observation)=(0,$1)',
    [use.observation],
  );
  const deleted: unknown[] = [];
  const engine: OpenSearch = {
    async request<T>(method: string, path: string, body: unknown) {
      expect([method, path]).toEqual(['DELETE', '/_search/point_in_time']);
      deleted.push(body);
      const ids = (body as { pit_id: string[] }).pit_id;
      return { status: 200, body: { pits: ids.map((pit_id) => ({ pit_id, successful: true })) } as T };
    },
    async bulk() {
      throw new Error('Unexpected engine bulk');
    },
  };
  const drain = (context = f.context) => custody.closeObservation(f.first, engine, context, use, true, true);
  const references = async () =>
    (
      await pool.query<{ token: string }>(
        'SELECT token::text FROM search.public_filter_reference WHERE (partition_no,observation)=(0,$1) ORDER BY token',
        [use.observation],
      )
    ).rows.map(({ token }) => token);
  const receipts = () =>
    pool.query(
      "SELECT locator,revision,due_at,lease_until FROM search.public_preparation WHERE kind='close' AND locator->>'observation'=$1",
      [use.observation],
    );

  const client = await pool.connect();
  const fence = async () => {
    // The linked Source test exercises the real seal and finished transition.
    // Here the committed close must survive loss of its serving owner.
    const page = crypto.randomUUID();
    const execution = crypto.randomUUID();
    const now = Date.now();
    await client.query(singlePageControls.plan.text, [
      0,
      use.observation,
      page,
      use.token,
      now,
      f.context.deadline,
      null,
      0,
      null,
      1,
      '{}',
    ]);
    await client.query(
      "UPDATE search.public_filter_coverage_page SET state='open',revision=revision+1 WHERE (partition_no,id)=(0,$1)",
      [page],
    );
    await client.query(singlePageControls.reserve.text, [
      0,
      page,
      use.observation,
      use.token,
      now,
      execution,
      null,
      0,
      1,
      '{}',
      '{}',
      'work',
      'work',
      use.observation,
      1,
      1,
      false,
    ]);
    await client.query(singlePageControls.complete.text, [0, page, execution, '{}', '{}', 1, '{}', 0]);
    await client.query(singlePageControls.seal.text, [0, page, execution, f.context.deadline, '{}', 0]);
    await client.query(
      "UPDATE search.public_filter_coverage_page SET state='finished',revision=revision+1 WHERE (partition_no,id)=(0,$1)",
      [page],
    );
    const {
      rows: [held],
    } = await client.query<{ xid: string; xmin: string }>(
      `WITH claim AS MATERIALIZED (
         SELECT partition_no,registration FROM search.public_filter_pit_claim
         WHERE (partition_no,bootstrap)=(0,substr($1::text,3)::uuid) AND state='handed' FOR UPDATE
       )
       SELECT pg_current_xact_id()::text AS xid,o.xmin::text AS xmin
       FROM claim c JOIN search.public_filter_observation o USING(partition_no,registration)
       WHERE o.observation=$1 AND o.state='open' FOR NO KEY UPDATE OF o`,
      [use.observation],
    );
    expect(held).toBeDefined();
    expect(
      (
        await client.query(closeExhaustedBookFirstWindow.text, [
          0,
          page,
          execution,
          use.observation,
          f.registration,
          encode(f.first),
          use.token,
          held!.xid,
          held!.xmin,
          'completed',
        ])
      ).rows,
    ).toEqual([{ id: page }]);
  };
  let lease: Awaited<ReturnType<typeof retainPublicClose>> | undefined;
  let rotation: ReturnType<typeof custody.retainPit> | undefined;
  try {
    await client.query('BEGIN ISOLATION LEVEL REPEATABLE READ');
    try {
      await fence();
      expect(await retainPublicClose(pool, f.prefix, f.first, f.context.deadline, client)).toMatchObject({
        status: 'claimed',
      });
      expect(await drain()).toMatchObject({ status: 'unready', reason: 'observation_lost' });
      expect(await f.state()).toEqual({ search: 'open', source: 'adopted', owned: 1 });
      expect((await receipts()).rowCount).toBe(0);
    } finally {
      await client.query('ROLLBACK');
    }
    expect(await references()).toEqual([use.token, sibling.token].sort());
    await client.query('BEGIN ISOLATION LEVEL REPEATABLE READ');
    try {
      await fence();
      lease = await retainPublicClose(pool, f.prefix, f.first, f.context.deadline, client);
      const {
        rows: [owner],
      } = await client.query<{ pid: number }>('SELECT pg_backend_pid() AS pid');
      rotation = custody.retainPit({ queried: f.first, pit: 'late-pit', use: sibling }, f.context);
      const waitUntil = Date.now() + 2_000;
      for (;;) {
        const waiting = await pool.query(
          "SELECT FROM pg_stat_activity WHERE $1=ANY(pg_blocking_pids(pid)) AND query LIKE '%SET queried=$8,revision=revision+1%'",
          [owner!.pid],
        );
        if (waiting.rowCount) break;
        if (Date.now() >= waitUntil) throw new Error('Expected the sibling rotation to wait on FINAL');
        await Bun.sleep(10);
      }
      await client.query('COMMIT');
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    }
  } finally {
    client.release();
  }
  expect(await rotation).toMatchObject({ status: 'unready', reason: 'observation_lost' });
  const grouped = await withBookBindingSteps(
    (step, offer) =>
      step === 'successor' ? offer.read([offer.input], offer.deadline).then(([result]) => result) : undefined,
    () => custody.retainPit({ queried: f.first, pit: 'grouped-late-pit', use: sibling }, f.context),
  );
  expect(grouped).toMatchObject({ status: 'unready', reason: 'observation_lost' });
  expect(await references()).toEqual([sibling.token]);
  expect(await f.state()).toEqual({ search: 'closing', source: 'adopted', owned: 3 });
  if (lease?.status !== 'claimed') throw new Error('Expected durable Book close custody');
  const retained = (await receipts()).rows;
  expect(retained).toMatchObject([{ locator: { book: true, observation: use.observation } }]);
  const repeat = await pool.connect();
  try {
    expect(await retainPublicClose(pool, f.prefix, f.first, f.context.deadline, repeat)).toEqual({
      status: 'retained',
    });
  } finally {
    repeat.release();
  }
  expect((await receipts()).rows).toEqual(retained);
  await pool.query(
    "UPDATE search.public_preparation SET due_at=0,lease_until=0 WHERE kind='close' AND locator->>'observation'=$1",
    [use.observation],
  );
  const recovered = await claimDuePublicClose(pool, f.prefix, f.context.deadline);
  if (!recovered) throw new Error('Expected the original Book close lease after restart');
  expect(await readPublicClose(pool, recovered.locator, f.context.deadline)).toEqual(f.first);
  expect(await custody.acquire(f.first, f.context)).toMatchObject({ status: 'unready', reason: 'observation_lost' });
  await expect(closeFencedBookLease(custody, f.first, engine, { deadline: Date.now() + 250 })).rejects.toMatchObject({
    reason: 'deadline',
  });
  expect(deleted).toEqual([]);
  expect(await custody.release(sibling, f.context)).toMatchObject({ status: 'released' });
  expect(await closeFencedBookLease(custody, f.first, engine, f.context)).toMatchObject({
    statements: 2,
    engineRequests: 1,
  });
  expect(deleted).toEqual([{ pit_id: expect.arrayContaining(['pit0', 'late-pit', 'grouped-late-pit']) }]);
  expect(await f.state()).toEqual({ search: 'closed', source: 'aborted', owned: 0 });
  await recovered.complete();
  expect((await receipts()).rowCount).toBe(0);
}, 30_000);

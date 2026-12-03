import { afterAll, expect, test } from 'bun:test';
import { createPool } from '../../src/database/pool.ts';
import { createPublicFilterCustody } from '../../src/search/public-filter-custody.ts';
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

async function seed(hasClaim = false) {
  const bootstrap = crypto.randomUUID();
  const readDefinition = crypto.randomUUID();
  const source = crypto.randomUUID();
  const configuration = crypto.randomUUID();
  const prefix = 'close-' + bootstrap + '-';
  const physicalTarget = prefix + 'discovery-g1';
  const registration = crypto.randomUUID();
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
    "INSERT INTO semantic.public_filter_read_definition(partition_no,read_definition,source_id,configuration,release_digest,capture_digest,capture,dependency_keys) VALUES(0,$1,$2,$3,'release','capture','capture','[]')",
    [readDefinition, source, configuration],
  );
  await pool.query(
    "INSERT INTO semantic.public_filter_bootstrap(partition_no,bootstrap,read_definition,request_key,consumer,snapshot_kind,native_snapshot,owner_epoch,source_position,state,queried,coverage_generation,coverage_publication) SELECT 0,$1,$2,$3,$4,'pit',pg_current_snapshot(),epoch,position,'adopted',$3,3,$5 FROM core.partition WHERE partition_no=0",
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
  return { context, first, reference, state };
}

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
  const closed = await custody.closeObservation(stillClaimed.first, engine, stillClaimed.context, claimUse, true);
  expect(closed.status).toBe('closed');
  expect('sourceRetired' in closed).toBe(false);
  expect(await stillClaimed.state()).toEqual({ search: 'closed', source: 'adopted', owned: 0 });
}, 30_000);

test('Book FINAL can commit the close fence before a fresh reference drain', async () => {
  const f = await seed();
  const use = await f.reference(f.first);
  const sibling = await f.reference(f.first);
  const deleted: unknown[] = [];
  const engine: OpenSearch = {
    async request<T>(method: string, path: string, body: unknown) {
      expect([method, path]).toEqual(['DELETE', '/_search/point_in_time']);
      deleted.push(body);
      return { status: 200, body: { pits: [{ pit_id: 'pit0', successful: true }] } as T };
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

  const client = await pool.connect();
  try {
    await client.query('BEGIN ISOLATION LEVEL REPEATABLE READ');
    try {
      expect(await custody.fenceExhaustedBook(f.first, use, client, f.context)).toMatchObject({
        status: 'fenced',
        cost: { statements: 1 },
      });
      expect(await drain()).toMatchObject({ status: 'unready', reason: 'observation_lost' });
      expect(await f.state()).toEqual({ search: 'open', source: 'adopted', owned: 1 });
    } finally {
      await client.query('ROLLBACK');
    }
    expect(await references()).toEqual([use.token, sibling.token].sort());
    await client.query('BEGIN ISOLATION LEVEL REPEATABLE READ');
    try {
      expect(await custody.fenceExhaustedBook(f.first, use, client, f.context)).toMatchObject({ status: 'fenced' });
      await client.query('COMMIT');
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    }
  } finally {
    client.release();
  }
  expect(await references()).toEqual([sibling.token]);
  expect(await f.state()).toEqual({ search: 'closing', source: 'adopted', owned: 1 });
  expect(await custody.acquire(f.first, f.context)).toMatchObject({ status: 'unready', reason: 'observation_lost' });
  expect(await drain({ deadline: Date.now() + 250 })).toMatchObject({ status: 'unavailable', reason: 'deadline' });
  expect(deleted).toEqual([]);
  expect(await custody.release(sibling, f.context)).toMatchObject({ status: 'released' });
  expect(await drain()).toMatchObject({
    status: 'closed',
    sourceRetired: true,
    cost: { statements: 2, engineRequests: 1 },
  });
  expect(deleted).toEqual([{ pit_id: ['pit0'] }]);
  expect(await f.state()).toEqual({ search: 'closed', source: 'aborted', owned: 0 });
}, 30_000);

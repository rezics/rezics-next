import { test } from 'bun:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { bundledDigest, bundledRelease } from '@rezics/definitions/bundled';
import { createPool } from '../../src/database/pool.ts';
import { newId } from '../../src/route/route.ts';
import { createPublicFilterCustody } from '../../src/search/public-filter-custody.ts';
import { encode } from '../../src/search/public-filter-codec.ts';
import { retainDiscoveryCopyIntent } from '../../src/search/discovery-copy-intent.ts';
import { compileDiscoveryConsumerCapture } from '../../src/search/discovery-filter.ts';
import type { DiscoveryConsumerCaptureInput } from '../../src/search/discovery.ts';
import type { OpenSearch } from '../../src/search/opensearch.ts';

test('the admitted Book UUID replays only an exact registration and PIT opening still checks the live index', async () => {
  const pool = createPool(process.env.DATABASE_URL!);
  const custody = createPublicFilterCustody(pool);
  const input = {
    physicalTarget: `book-register-${crypto.randomUUID().slice(0, 8)}-discovery-g1`,
    consumerGeneration: 'fixture',
    projectionGeneration: 'fixture',
    bookReplayIncarnation: 'expected-native-uuid',
  };
  const meaning = { digest: bundledDigest, release: bundledRelease };
  const capture: DiscoveryConsumerCaptureInput = {
    representation: 'discovery-v1',
    comparator: 'mixed-public-v1',
    filterDocument: { type: { in: ['schema:Book'] } },
    text: undefined,
    sort: 'id',
    size: 2,
    pageSize: 1,
  };
  const definition = {
    source: { id: crypto.randomUUID(), partition: 0, epoch: 1, configuration: crypto.randomUUID() },
    readDefinition: crypto.randomUUID(),
    meaning,
    capture,
    dependencyKeys: compileDiscoveryConsumerCapture(capture, meaning, undefined).dependencyKeys,
  };
  let engineUuid = input.bookReplayIncarnation;
  let checks = 0;
  const engine: OpenSearch = {
    async request<T>(method: string, path: string) {
      assert.equal(method, 'GET');
      assert.equal(path, `/${input.physicalTarget}/_settings`);
      checks++;
      return { status: 200, body: { [input.physicalTarget]: { settings: { index: { uuid: engineUuid } } } } as T };
    },
    async bulk() {
      throw new Error('Unexpected engine bulk');
    },
  };
  const context = () => ({ deadline: Date.now() + 15_000 });
  try {
    const first = await custody.register({ ...input, definition }, engine, context());
    assert.equal(first.status, 'registered', JSON.stringify(first));
    assert.equal(checks, 1);
    if (first.status !== 'registered') throw new Error('Expected a native registration');

    const repeated = await custody.register({ ...input, definition }, engine, context());
    assert.equal(repeated.status, 'registered');
    assert.equal(checks, 1, 'the same registered definition must reuse the already observed UUID');
    assert.equal(repeated.cost.frontierWrites, 0);

    engineUuid = 'replacement-uuid';
    const opened = await custody.openPit(
      {
        registration: first.registration,
        covered: { observation: 'fixture' },
        keepAliveMs: 30_000,
      },
      engine,
      context(),
    );
    assert.ok('reason' in opened && opened.reason === 'binding_mismatch');
    assert.equal(checks, 2, 'the changed index must refuse before a physical PIT is opened');

    const miss = await custody.register(
      { ...input, definition: { ...definition, readDefinition: crypto.randomUUID() } },
      engine,
      context(),
    );
    assert.ok('reason' in miss && miss.reason === 'binding_mismatch');
    assert.equal(checks, 3);
    const stored = await pool.query(
      `SELECT t.incarnation,r.id FROM search.public_filter_target t
      JOIN search.public_filter_registration r USING (partition_no,physical_target)
      WHERE (t.partition_no,t.physical_target)=(0,$1)`,
      [input.physicalTarget],
    );
    assert.deepEqual(stored.rows, [{ incarnation: input.bookReplayIncarnation, id: first.registration.id }]);
  } finally {
    await custody.close();
    await pool.end();
  }
});

test('the native PIT opener retains only a bracketed managed Book copy cut', async () => {
  const pool = createPool(process.env.DATABASE_URL!);
  const custody = createPublicFilterCustody(pool);
  const q = (sql: string, ...args: unknown[]) => pool.query(sql, args);
  const target = {
    prefix: `pit-copy-cut-${crypto.randomUUID().slice(0, 8)}-`,
    generation: 1,
    uuid: 'test-index-uuid',
    incarnation: crypto.randomUUID(),
  };
  const physical = target.prefix + 'discovery-g1';
  const reg = createHash('sha256').update(physical).digest('hex');
  const definition = crypto.randomUUID();
  const source = crypto.randomUUID();
  const publication = crypto.randomUUID();
  const meaning = 'sha256:' + 'a'.repeat(64);
  const consumer = {
    physicalTarget: physical,
    incarnation: target.uuid,
    readDefinition: definition,
    consumerGeneration: 'fixture',
    projectionGeneration: definition,
    meaningDigest: meaning,
    catalogue: null,
  };
  const context = () => ({ deadline: Date.now() + 20_000 });
  const book = { route: 16, id: newId(16), kind: 'schema:Book' };
  const intent = (position: bigint) =>
    retainDiscoveryCopyIntent(pool, book, target, {
      position,
      revision: 0n,
      deleted: false,
      repair: false,
    });
  const settle = () =>
    q(
      `UPDATE search.discovery_copy SET settled=true WHERE
    (route,source_id,prefix,generation,kind)=($1,$2,$3,$4,$5)`,
      book.route,
      book.id,
      target.prefix,
      target.generation,
      book.kind,
    );
  const readCut = (observation: string) =>
    q(
      `SELECT book_rank_copy_cut AS cut FROM search.public_filter_observation
    WHERE (partition_no,observation)=(0,$1)`,
      observation,
    ).then(({ rows }) => rows[0]?.cut);
  const seedClaim = async () => {
    const id = crypto.randomUUID();
    await q(
      `INSERT INTO semantic.public_filter_bootstrap(partition_no,bootstrap,read_definition,request_key,consumer,
      snapshot_kind,native_snapshot,owner_epoch,source_position,state,coverage_generation,coverage_publication)
      VALUES(0,$1,$2,$3,$4,'pit',pg_current_snapshot(),1,0,'begun',1,$5)`,
      id,
      definition,
      'pit:' + id,
      encode(consumer),
      publication,
    );
    await q(
      `INSERT INTO search.public_filter_pit_claim(partition_no,registration,bootstrap,deadline,target_prefix,retry_after)
      VALUES(0,$1,$2,$3,$4,$3)`,
      reg,
      id,
      Date.now() + 40_000,
      target.prefix,
    );
    return { id, observation: '0:' + id };
  };
  const fail = async (): Promise<never> => {
    throw new Error('Unexpected engine bulk');
  };
  const open = async (track: boolean, duringOpen?: () => Promise<unknown>) => {
    const claim = await seedClaim();
    let calls = 0;
    let granted = false;
    const engine: OpenSearch = {
      bulk: fail,
      async request<T>(method: string, path: string) {
        calls++;
        if (method === 'GET' && path === '/' + physical + '/_settings')
          return { status: 200, body: { [physical]: { settings: { index: { uuid: target.uuid } } } } as T };
        assert.equal(method, 'POST');
        assert.equal(path, '/' + physical + '/_search/point_in_time?keep_alive=30000ms');
        assert.equal(granted, true);
        await duringOpen?.();
        return { status: 200, body: { pit_id: 'fixture-' + claim.id, _shards: { failed: 0 } } as T };
      },
    };
    const result = await custody.openPit(
      {
        registration: { partition: 0, id: reg },
        claim: claim.observation,
        covered: { observation: claim.observation },
        keepAliveMs: 30_000,
        ...(track && { retainBookRankCopyCut: true as const }),
      },
      engine,
      context(),
      async () => {
        await q(
          "UPDATE search.public_filter_pit_claim SET state='opening',consumer_work='initial' WHERE bootstrap=$1",
          claim.id,
        );
        return () => {
          granted = true;
        };
      },
    );
    if (result.status !== 'retained') throw new Error(JSON.stringify(result));
    assert.equal(calls, 3);
    assert.equal((await readCut(claim.observation)) !== undefined, true);
    return { result, cut: await readCut(claim.observation) };
  };
  try {
    await q(
      `INSERT INTO search.discovery_generation(prefix,generation,index_uuid,incarnation,state,kinds)
      VALUES ($1,1,$2,$3,'active',ARRAY['schema:Book','account'])`,
      target.prefix,
      target.uuid,
      target.incarnation,
    );
    await q(
      'INSERT INTO search.public_filter_target(partition_no,physical_target,incarnation) VALUES(0,$1,$2)',
      physical,
      target.uuid,
    );
    await q(
      `INSERT INTO search.public_filter_registration(partition_no,id,physical_target,consumer,definition,state)
      VALUES(0,$1,$2,$3,'fixture','active')`,
      reg,
      physical,
      encode(consumer),
    );
    await q(
      `INSERT INTO semantic.public_filter_source(partition_no,source_id,configuration,route_digest,owner_epoch,family)
      VALUES(0,$1,$2,'fixture',1,'global-subject-v1')`,
      source,
      crypto.randomUUID(),
    );
    await q(
      `INSERT INTO semantic.public_filter_read_definition(partition_no,read_definition,source_id,configuration,
      release_digest,capture_digest,capture,dependency_keys,coverage_keys)
      SELECT 0,$1,source_id,configuration,$2,$3,'fixture','[]',ARRAY['["type"]']
      FROM semantic.public_filter_source WHERE (partition_no,source_id)=(0,$4)`,
      definition,
      meaning,
      'a'.repeat(64),
      source,
    );
    const ordinary = await open(false);
    assert.equal(ordinary.cut, null);
    const stable = await open(true);
    assert.equal(stable.cut.allocation, target.incarnation);
    assert.deepEqual(stable.cut.lanes, ['0', '0', '0', '0']);
    assert.equal(stable.result.cost.statements, ordinary.result.cost.statements);
    assert.equal(stable.result.cost.inputKeys - ordinary.result.cost.inputKeys, 18);
    const moved = await open(true, async () => {
      await intent(1n);
      await settle();
    });
    assert.equal(moved.cut, null);
    await intent(2n);
    const pending = await open(true, settle);
    assert.equal(pending.cut, null);
    const current = await open(true);
    assert.deepEqual(current.cut.lanes, ['0', '4', '0', '0']);
    const lease = await custody.acquire(stable.result.queried, context());
    if (lease.status !== 'acquired') throw new Error(JSON.stringify(lease));
    const successor = await custody.retainPit(
      { queried: stable.result.queried, use: lease.use, pit: 'rotated-pit' },
      context(),
    );
    if (successor.status !== 'retained') throw new Error(JSON.stringify(successor));
    assert.equal(successor.queried.snapshot.observation, stable.result.queried.snapshot.observation);
    assert.deepEqual(await readCut(successor.queried.snapshot.observation), stable.cut);
    await custody.release(lease.use, context());
  } finally {
    await custody.close();
    await pool.end();
  }
});

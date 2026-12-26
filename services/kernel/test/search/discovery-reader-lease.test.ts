import { afterAll, expect, test } from 'bun:test';
import { createPool } from '../../src/database/pool.ts';
import { singlePageControls } from '../../src/search/book-page-controls.ts';
import type { OpenSearch } from '../../src/search/opensearch.ts';
import { encode, tree } from '../../src/search/public-filter-codec.ts';
import type { PublicFilterQueriedObservation } from '../../src/search/public-filter-consumer-contract.ts';
import {
  createPublicFilterCustody,
  drainExpiredServingPits,
  retireServingPitClaim,
  stepRetainedObservationErasure,
} from '../../src/search/public-filter-custody.ts';
import { observeSql } from '../content/support/sql-observer.ts';

const url = process.env.DATABASE_URL;
if (!url) throw new Error('DATABASE_URL must name the migrated test database');
const pool = createPool(url);
const custody = createPublicFilterCustody(pool);
const context = () => ({ deadline: Date.now() + 15_000 });
afterAll(async () => {
  await custody.close();
  await pool.end();
});

// As in discovery-book-pit-close, seed the Source boundary directly. All reader
// admission, ownership changes, page receipts and retirement use production SQL.
async function fixture() {
  const source = crypto.randomUUID();
  const configuration = crypto.randomUUID();
  const readDefinition = crypto.randomUUID();
  const prefix = 'lease-' + source + '-';
  const physicalTarget = prefix + 'discovery-g1';
  const registration = crypto.randomUUID().replaceAll('-', '').repeat(2);
  const consumer = {
    physicalTarget,
    incarnation: 'fixture',
    consumerGeneration: 'consumer',
    projectionGeneration: readDefinition,
    meaningDigest: 'release',
    readDefinition,
    catalogue: null,
  };
  await pool.query(
    `INSERT INTO semantic.public_filter_source(partition_no,source_id,configuration,route_digest,owner_epoch,family)
     SELECT 0,$1,$2,$3,epoch,'global-subject-v1' FROM core.partition WHERE partition_no=0`,
    [source, configuration, source.replaceAll('-', '').repeat(2)],
  );
  await pool.query(
    `INSERT INTO semantic.public_filter_read_definition
       (partition_no,read_definition,source_id,configuration,release_digest,capture_digest,capture,dependency_keys)
     VALUES(0,$1,$2,$3,'release','capture',$4,'[]')`,
    [readDefinition, source, configuration, encode({})],
  );
  await pool.query(
    'INSERT INTO search.public_filter_target(partition_no,physical_target,incarnation) VALUES(0,$1,$2)',
    [physicalTarget, consumer.incarnation],
  );
  await pool.query(
    `INSERT INTO search.public_filter_registration(partition_no,id,physical_target,consumer,definition,state)
     VALUES(0,$1,$2,$3,'fixture','active')`,
    [registration, physicalTarget, encode(consumer)],
  );

  const native = {
    opens: 0,
    probes: [] as string[],
    deletes: [] as string[],
    same: true,
    onProbe: (): void | Promise<void> => {},
    onDelete: async () => {},
  };
  const engine: OpenSearch = {
    discoveryReaderLease: true,
    async request<T>(...[method, path, body, options]: Parameters<OpenSearch['request']>) {
      const ok = (value: unknown) => ({ status: 200, body: value as T });
      if (method === 'GET' && path === '/' + physicalTarget + '/_settings')
        return ok({ [physicalTarget]: { settings: { index: { uuid: consumer.incarnation } } } });
      if (method === 'POST' && path === '/' + physicalTarget + '/_search/point_in_time?keep_alive=300000ms')
        return ok({ pit_id: prefix + ++native.opens, _shards: { total: 1, successful: 1, failed: 0, skipped: 0 } });
      if (method === 'POST' && path === '/_rezics_discovery_pit/' + physicalTarget) {
        if (options?.query?.index_uuid !== consumer.incarnation || options.query.keep_alive_ms !== '300000')
          throw new Error('Wrong physical identity or lease');
        const { pit_id } = body as { pit_id: string };
        native.probes.push(pit_id);
        await native.onProbe();
        return ok(native.same ? { same: true, pit_id, live_uuid: consumer.incarnation } : { same: false });
      }
      if (method === 'DELETE' && path === '/_search/point_in_time') {
        const { pit_id: ids } = body as { pit_id: string[] };
        native.deletes.push(...ids);
        await native.onDelete();
        return ok({ pits: ids.map((pit_id) => ({ pit_id, successful: true })) });
      }
      throw new Error('Unexpected engine request ' + method + ' ' + path);
    },
    async bulk() {
      throw new Error('Unexpected bulk');
    },
  };

  async function attempt() {
    const bootstrap = crypto.randomUUID();
    const observation = '0:' + bootstrap;
    const ctx = context();
    await pool.query(
      `INSERT INTO semantic.public_filter_bootstrap
         (partition_no,bootstrap,read_definition,request_key,consumer,snapshot_kind,native_snapshot,
          owner_epoch,source_position,state,coverage_generation,coverage_publication)
       SELECT 0,$1,$2,'pit:'||substr($3::text,3)||':'||$5::uuid::text,$4,'pit',pg_current_snapshot(),epoch,position,'begun',3,$5
       FROM core.partition WHERE partition_no=0`,
      [bootstrap, readDefinition, observation, JSON.stringify(tree(consumer, 'value')), crypto.randomUUID()],
    );
    await pool.query(
      `INSERT INTO search.public_filter_pit_claim
         (partition_no,bootstrap,registration,deadline,target_prefix,retry_after,state,consumer_work)
       VALUES(0,$1,$2,$3,$4,$3,'opening','initial')`,
      [bootstrap, registration, ctx.deadline, prefix],
    );
    const result = await custody.openPit(
      {
        registration: { partition: 0, id: registration },
        covered: { observation },
        claim: observation,
        keepAliveMs: 300_000,
      },
      engine,
      ctx,
      async () => () => {},
      { previous: 'initial', discoveryReader: true, retained: encode },
    );
    return { result, observation };
  }

  async function open() {
    const { result, observation } = await attempt();
    if (result.status !== 'retained') throw new Error(result.reason);
    const q = result.queried;
    if (q.snapshot.kind !== 'pit') throw new Error('Expected physical PIT');
    expect(q.snapshot.observation).toBe(observation);
    const held = await pool.query(
      `SELECT c.deadline<c.member_until AND c.member_until=o.expires_at AND p.reader_until=o.expires_at AS retained
       FROM search.public_filter_observation o JOIN search.public_filter_pit p USING(partition_no,observation)
       JOIN search.public_filter_pit_claim c ON (c.partition_no,c.bootstrap)=(o.partition_no,$1)
       WHERE o.partition_no=0 AND o.observation=$2 AND c.state='retained' AND p.state='owned'`,
      [observation.slice(2), observation],
    );
    expect(held.rows).toEqual([{ retained: true }]);
    await expectNoReferences();
    return { q, observation, pit: q.snapshot.pit };
  }

  // Check before retirement can wait for and silently consume a leaked sponsor token.
  async function expectNoReferences() {
    const refs = await pool.query(
      `SELECT 1 FROM search.public_filter_reference f
       JOIN search.public_filter_observation o USING(partition_no,observation)
       WHERE (o.partition_no,o.registration)=(0,$1)`,
      [registration],
    );
    expect(refs.rowCount).toBe(0);
  }

  async function retire(bootstrap: string) {
    await expectNoReferences();
    await retireServingPitClaim(pool, engine, prefix, context(), { registration, bootstrap });
    await expectRetired(bootstrap, 'closed');
  }
  return { prefix, registration, engine, native, attempt, open, retire };
}

async function expectRetired(observation: string, state: 'closed' | null) {
  const result = await pool.query(
    `SELECT b.state AS source,c.state AS claim,o.state AS observation
     FROM semantic.public_filter_bootstrap b LEFT JOIN search.public_filter_pit_claim c USING(partition_no,bootstrap)
     LEFT JOIN search.public_filter_observation o ON (o.partition_no,o.observation)=(b.partition_no,$2)
     WHERE (b.partition_no,b.bootstrap)=(0,$1)`,
    [observation.slice(2), observation],
  );
  expect(result.rows).toEqual([{ source: 'aborted', claim: null, observation: state }]);
}

async function reference(q: PublicFilterQueriedObservation, execution?: string) {
  const acquired = await custody.acquire(q, context(), true, execution);
  if (acquired.status !== 'acquired') throw new Error(acquired.reason);
  return acquired;
}

async function firstWindow(q: PublicFilterQueriedObservation, registration: string) {
  const { observation } = q.snapshot;
  await pool.query(
    `WITH adopted AS (
       UPDATE semantic.public_filter_bootstrap SET state='adopted',queried=$1
       WHERE (partition_no,bootstrap)=(0,$2) AND state='begun' RETURNING bootstrap
     ), handed AS (
       UPDATE search.public_filter_pit_claim c SET state='handed',consumer_work=NULL FROM adopted a
       WHERE c.partition_no=0 AND c.bootstrap=a.bootstrap AND c.state='retained' RETURNING c.bootstrap
     ) UPDATE search.public_filter_observation SET consumer_work='work',consumer_bootstrap=$1
       WHERE partition_no=0 AND observation=$1 AND EXISTS (SELECT FROM handed)`,
    [observation, observation.slice(2)],
  );
  const { use } = await reference(q);
  const page = crypto.randomUUID();
  const execution = crypto.randomUUID();
  const window = encode({ execution, observation });
  const now = Date.now();
  const deadline = now + 10_000;
  try {
    await pool.query(singlePageControls.plan.text, [
      0, observation, page, use.token, now, deadline, null, 0, null, 1, '{}',
    ]);
    await pool.query(
      "UPDATE search.public_filter_coverage_page SET state='open',revision=revision+1 WHERE (partition_no,id)=(0,$1)",
      [page],
    );
    await pool.query(singlePageControls.reserve.text, [
      0, page, observation, use.token, now, execution, null, 0, 1, '{}', '{}', 'work', 'work', observation, 1, 1, true,
    ]);
    const done = await pool.query(singlePageControls.completeFirstWindow.text, [
      0, page, execution, '{}', window, 0, '{}', 1, registration, observation, 'work', 'done', Date.now(),
    ]);
    expect(done.rows).toEqual([{ id: page, saved: true }]);
    await pool.query(singlePageControls.seal.text, [0, page, execution, deadline, '{}', 1]);
    await pool.query(
      "UPDATE search.public_filter_coverage_page SET state='finished',revision=revision+1 WHERE (partition_no,id)=(0,$1)",
      [page],
    );
    const scheduled = await pool.query(
      `SELECT deadline=member_until AND retry_after=member_until AS scheduled
       FROM search.public_filter_pit_claim WHERE (partition_no,bootstrap)=(0,$1) AND state='handed'`,
      [observation.slice(2)],
    );
    expect(scheduled.rows).toEqual([{ scheduled: true }]);
    return { execution, window };
  } finally {
    await custody.release(use, context());
  }
}

async function replay(q: PublicFilterQueriedObservation, execution: string, expected: string | null) {
  const acquired = await reference(q, execution);
  try {
    expect(acquired).toMatchObject({ consumerWork: 'done', previousWindow: expected });
  } finally {
    await custody.release(acquired.use, context());
  }
}

test('closing the original transfers its reader while sibling cursor history remains private and replayable', async () => {
  const f = await fixture();
  const a = await f.open();
  const first = await firstWindow(a.q, f.registration);
  const b = await f.open();
  const second = await firstWindow(b.q, f.registration);
  expect(a.observation).not.toBe(b.observation);
  expect(a.pit).toBe(b.pit);
  expect(f.native).toMatchObject({ opens: 1, probes: [a.pit], deletes: [] });
  await replay(a.q, first.execution, first.window);
  await replay(a.q, second.execution, null);
  await replay(b.q, first.execution, null);
  await f.retire(a.observation);
  expect(f.native.deletes).toEqual([]);
  expect(await custody.acquire(a.q, context())).toMatchObject({ reason: 'observation_lost' });
  await replay(b.q, second.execution, second.window);
  await f.retire(b.observation);
  const rows = await pool.query(
    `SELECT observation,state,reader_until=0 AS stopped FROM search.public_filter_pit
     WHERE partition_no=0 AND observation=ANY($1::text[]) ORDER BY observation=$2 DESC`,
    [[a.observation, b.observation], a.observation],
  );
  expect(rows.rows).toEqual([
    { observation: a.observation, state: 'transferred', stopped: true },
    { observation: b.observation, state: 'released', stopped: true },
  ]);
  expect(f.native.deletes).toEqual([b.pit]);
}, 30_000);

test('an expired closed cursor releases its Source and page without retiring a shared live reader', async () => {
  const f = await fixture();
  const a = await f.open();
  await firstWindow(a.q, f.registration);
  const b = await f.open();
  const live = await firstWindow(b.q, f.registration);
  await f.retire(a.observation);
  await pool.query(
    'UPDATE search.public_filter_observation SET expires_at=$2 WHERE (partition_no,observation)=(0,$1)',
    [a.observation, Date.now() - 1],
  );
  await drainExpiredServingPits(pool, f.engine, f.prefix, context());
  const gone = await pool.query(
    `SELECT FROM search.public_filter_observation WHERE (partition_no,observation)=(0,$1)
     UNION ALL SELECT FROM search.public_filter_coverage_page WHERE (partition_no,observation)=(0,$1)
     UNION ALL SELECT FROM search.public_filter_execution WHERE (partition_no,observation)=(0,$1)
     UNION ALL SELECT FROM semantic.public_filter_bootstrap WHERE (partition_no,bootstrap)=(0,$2)`,
    [a.observation, a.observation.slice(2)],
  );
  expect(gone.rowCount).toBe(0);
  expect(f.native.deletes).toEqual([]);
  await replay(b.q, live.execution, live.window);
  await f.retire(b.observation);
  expect(f.native.deletes).toEqual([b.pit]);
}, 30_000);

test('erasure fences a busy sibling, then removes its scheduled claim and Source without deleting the original', async () => {
  const f = await fixture();
  const a = await f.open();
  const first = await firstWindow(a.q, f.registration);
  const b = await f.open();
  await firstWindow(b.q, f.registration);
  const copy = {
    partition: 0,
    registration: f.registration,
    observation: b.observation,
    incarnation: b.q.consumer.incarnation,
  };
  const erase = () => stepRetainedObservationErasure(pool, copy, f.engine, context());
  const { use } = await reference(b.q);
  try {
    expect(await erase()).toMatchObject({ state: 'pending', reason: 'in-use' });
    expect(await custody.acquire(b.q, context())).toMatchObject({ reason: 'observation_lost' });
  } finally {
    await custody.release(use, context());
  }
  let step = await erase();
  for (let i = 0; i < 8 && step.state === 'more'; i++) step = await erase();
  expect(step.state).toBe('removed');
  await expectRetired(b.observation, null);
  expect(f.native.deletes).toEqual([]);
  await replay(a.q, first.execution, first.window);
  await f.retire(a.observation);
  expect(f.native.deletes).toEqual([a.pit]);
}, 30_000);

test('a probe admitted before erasure cannot enroll a new member after the donor is fenced', async () => {
  const f = await fixture();
  const donor = await f.open();
  await firstWindow(donor.q, f.registration);
  const erase = () =>
    stepRetainedObservationErasure(
      pool,
      {
        partition: 0,
        registration: f.registration,
        observation: donor.observation,
        incarnation: donor.q.consumer.incarnation,
      },
      f.engine,
      context(),
    );
  const entered = Promise.withResolvers<void>();
  const resume = Promise.withResolvers<void>();
  f.native.onProbe = async () => {
    entered.resolve();
    await resume.promise;
  };
  const joining = f.attempt();
  try {
    await Promise.race([
      entered.promise,
      joining.then(() => {
        throw new Error('Expected a reserved native comparison');
      }),
    ]);
    expect(await erase()).toMatchObject({ state: 'pending', reason: 'in-use' });
    expect(await custody.acquire(donor.q, context())).toMatchObject({ reason: 'observation_lost' });
    expect(f.native.deletes).toEqual([]);
  } finally {
    resume.resolve();
  }
  const { result, observation } = await joining;
  expect(result).toMatchObject({ status: 'unready', reason: 'observation_lost' });
  await expectRetired(observation, null);
  expect(f.native).toMatchObject({ opens: 1, probes: [donor.pit], deletes: [] });

  let step = await erase();
  for (let i = 0; i < 8 && step.state === 'more'; i++) step = await erase();
  expect(step.state).toBe('removed');
  await expectRetired(donor.observation, null);
  expect(f.native.deletes).toEqual([donor.pit]);
}, 30_000);

test('a changed reader opens separately and a lost last DELETE keeps admission fenced through retry', async () => {
  const f = await fixture();
  const a = await f.open();
  f.native.same = false;
  const b = await f.open();
  expect(b.pit).not.toBe(a.pit);
  expect(f.native.probes).toEqual([a.pit]);
  await f.retire(a.observation);
  expect(f.native.deletes).toEqual([a.pit]);

  const entered = Promise.withResolvers<void>();
  const resume = Promise.withResolvers<void>();
  f.native.same = true;
  f.native.onDelete = async () => {
    entered.resolve();
    await resume.promise;
    throw new Error('Lost native delete receipt');
  };
  const closing = custody.closeObservation(b.q, f.engine, context());
  let fresh: Awaited<ReturnType<typeof f.open>>;
  try {
    await Promise.race([
      entered.promise,
      closing.then(() => {
        throw new Error('Expected native DELETE');
      }),
    ]);
    expect(await custody.acquire(b.q, context())).toMatchObject({ reason: 'observation_lost' });
    fresh = await f.open();
    expect(fresh.pit).not.toBe(b.pit);
    expect(f.native).toMatchObject({ opens: 3, probes: [a.pit] });
  } finally {
    resume.resolve();
    f.native.onDelete = async () => {};
  }
  expect(await closing).toMatchObject({ status: 'unavailable' });
  await f.retire(b.observation);
  await f.retire(fresh.observation);
  expect(f.native.deletes).toEqual([a.pit, b.pit, b.pit, fresh.pit]);
}, 30_000);

test('a lost comparison releases only the donor reference and does not dispatch another open', async () => {
  const f = await fixture();
  const a = await f.open();
  const first = await firstWindow(a.q, f.registration);
  f.native.onProbe = () => {
    throw new Error('Lost comparison');
  };
  const { result, observation } = await f.attempt();
  expect(result.status).toBe('unavailable');
  await expectRetired(observation, null);
  expect(f.native).toMatchObject({ opens: 1, probes: [a.pit], deletes: [] });
  await replay(a.q, first.execution, first.window);
  await f.retire(a.observation);
  expect(f.native.deletes).toEqual([a.pit]);
}, 30_000);

test('a lost joining COMMIT transfers the persisted member back without deleting the live donor', async () => {
  const f = await fixture();
  const a = await f.open();
  const first = await firstWindow(a.q, f.registration);
  const trace = observeSql(pool);
  try {
    f.native.onProbe = () =>
      trace.armFault({ match: { statement: 'COMMIT' }, boundary: 'after', error: new Error('Lost retention COMMIT') });
    const { result, observation } = await f.attempt();
    expect(result.status).toBe('unavailable');
    const recovered = await pool.query(
      `SELECT o.state,p.state AS member FROM search.public_filter_observation o
       JOIN search.public_filter_pit p USING(partition_no,observation)
       WHERE (o.partition_no,o.observation)=(0,$1)`,
      [observation],
    );
    expect(recovered.rows).toEqual([{ state: 'closed', member: 'transferred' }]);
    expect(f.native).toMatchObject({ opens: 1, probes: [a.pit], deletes: [] });
    await f.retire(observation);
  } finally {
    await trace.close();
  }
  await replay(a.q, first.execution, first.window);
  await f.retire(a.observation);
  expect(f.native.deletes).toEqual([a.pit]);
}, 30_000);

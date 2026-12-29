import { expect, test } from 'bun:test';
import { randomUUID } from 'node:crypto';
import { systemClock } from '../../src/clock.ts';
import { createPublicFilterConsumerOperations } from '../../src/search/public-filter-consumer.ts';
import { createOpenSearch } from '../../src/search/opensearch.ts';
import { subjectConsumer } from '../../src/search/consumer-name.ts';
import { publicFilterSource } from '../../src/semantic/public-filter-source.ts';
import { createPublicFilterSourceBinding } from '../../src/semantic/public-filter-source-binding.ts';
import {
  createPublicFilterCustody,
  readPublicFilterConsumerCustody,
  readPublicFilterRepairSettlement,
  withPublicFilterRepairAllowance,
  decodePublicFilterNativeState,
} from '../../src/search/public-filter-custody.ts';
import type {
  PublicFilterConsumerJob,
  PublicFilterQueriedObservation,
} from '../../src/search/public-filter-consumer-contract.ts';
import type { NativePublicFilterRepairSettlement } from '../../src/search/public-filter-custody-contract.ts';
import { fixture, statement, home } from '../semantic/support/public-filter-source.ts';
import { createPublicFilterConsumerFixture } from './support/public-filter-consumer.ts';

const context = () => ({ deadline: Date.now() + 60_000 });
// A record locator alone is never caller-constructible native settlement evidence.
// @ts-expect-error The private producer brand is owned only by the canonical custody type module.
const forged: NativePublicFilterRepairSettlement = { id: randomUUID() };
void forged;

async function setup(populate = true) {
  // Every physical target must start from its own original Source population.
  // Earlier writers would turn the empty-window case into a second repair.
  const f = await fixture({ isolated: true });
  const source = publicFilterSource(f.config);
  let author: string | undefined;
  let book: string | undefined;
  if (populate) {
    author = await f.create();
    book = await f.create('schema:Book', { 'schema:author': [statement('schema:author', author)] });
  }
  const url = process.env.OPENSEARCH_URL;
  if (!url) throw new Error('OPENSEARCH_URL must name the configured native engine');
  const search = createOpenSearch(url);
  const native = await createPublicFilterConsumerFixture({
    pool: f.db.pool,
    source,
    binding: createPublicFilterSourceBinding(f.db.pool, f.config.routeKey, f.config.access),
    search,
    clock: systemClock,
    context: context(),
    meaning: f.meaning,
  });
  async function capture() {
    const plan = { sort: 'id' as const, size: 20, text: undefined, filterDocument: { type: { in: ['schema:Book'] } } };
    const opening = await native.operations.capture({ plan, snapshot: 'pit' }, context());
    if (opening.status === 'captured') return opening;
    if (opening.status !== 'preparing') throw new Error(`Native capture ${opening.status}`);
    // The worker keeps the original locator through enrollment, the private
    // PIT handoff, the complete repair chain and all receiver acknowledgements.
    for (let step = 0; step < 20_000; step++) {
      const result = await native.operations.repairStep(opening.repair, context());
      if (result.status === 'progress') continue;
      if ('reason' in result) throw new Error(`Native capture repair ${result.status}/${result.reason}`);
      const current = await native.operations.capture({ plan, snapshot: 'pit' }, context());
      if (current.status !== 'captured') throw new Error(`Native capture after settlement ${current.status}`);
      return current;
    }
    throw new Error('Finite native bootstrap did not capture');
  }
  return {
    f,
    source,
    author,
    book,
    search,
    native,
    capture,
    // An independent receiver verification is a maintenance turn. As in
    // repairStep, every native input funds its own bounded row and point work.
    read: (queried: PublicFilterQueriedObservation, execution: string, spentInputs = 0) =>
      withPublicFilterRepairAllowance(
        {
          inputKeys: spentInputs,
          candidates: 0,
          accessPoints: 0,
          dependencyPoints: 0,
          engineSearches: 0,
          engineIteratorSteps: 0,
          outputSlots: 0,
          resultWrites: 0,
          frontierWrites: 0,
          rows: 0,
          bytes: 0,
          engineRequests: 0,
          statements: 0,
        },
        () => readPublicFilterRepairSettlement(f.db.pool, { queried, execution }, context()),
        true,
      ),
    async close() {
      try {
        await native.close();
      } finally {
        await f.close();
      }
    },
  };
}
type Native = Awaited<ReturnType<typeof setup>>;

test('an unpublished PIT keeps its original repair job across capture retries', async () => {
  const n = await setup(false);
  const plan = { sort: 'id' as const, size: 20, text: undefined, filterDocument: { type: { in: ['schema:Book'] } } };
  const first = await createPublicFilterConsumerOperations({
    pool: n.f.db.pool,
    source: n.source,
    binding: createPublicFilterSourceBinding(n.f.db.pool, n.f.config.routeKey, n.f.config.access),
    search: n.native.transport,
    clock: systemClock,
    context: context(),
    physicalTarget: n.native.physicalTarget,
    meaning: n.f.meaning,
  });
  try {
    const opening = await first.capture({ plan, snapshot: 'pit' }, context());
    if (opening.status !== 'preparing') throw new Error('Expected a new unpublished registration');
    const { repair } = opening;
    expect(repair.job).toStartWith('0:bootstrap:');
    const bootstrap = decodeURIComponent(repair.job.slice('0:bootstrap:'.length));
    expect(await first.capture({ plan, snapshot: 'prepared' }, context())).toMatchObject({
      status: 'preparing',
      repair,
    });
    // Locate the transfer by the actual registration, independently of the
    // wake-up identity that another request will hand to the scheduler.
    for (let step = 0; step <= 4096; step++) {
      const worker = await first.repairStep(repair, context());
      expect(worker.status).toBe('progress');
      const original = await n.f.db.pool.query<{ queried: string }>(
        `SELECT o.queried FROM search.public_filter_registration r
         JOIN search.public_filter_observation o
           ON (o.partition_no,o.registration,o.consumer_bootstrap)=(r.partition_no,r.id,r.consumer_bootstrap)
         WHERE r.partition_no=0 AND r.consumer_bootstrap=$1 AND o.state='open'
           AND r.consumer_work IS NULL AND o.consumer_work IS NOT NULL`,
        [bootstrap],
      );
      if (!original.rowCount) continue;
      expect(original.rowCount).toBe(1);
      // A new request must recover the same job after its opener closes.
      await first.close(context());
      const competing = await n.native.operations.capture({ plan, snapshot: 'prepared' }, context());
      expect(competing).toMatchObject({ status: 'preparing', repair });
      expect(worker).toMatchObject({ job: repair });
      const retained = await n.f.db.pool.query(
        'SELECT id FROM search.public_filter_registration WHERE partition_no=0 AND consumer_bootstrap=$1 AND consumer_work IS NULL',
        [bootstrap],
      );
      expect(retained.rowCount).toBe(1);
      for (let retry = 0; retry < 2; retry++) {
        const next = await n.native.operations.capture({ plan, snapshot: 'pit' }, context());
        expect(next).toMatchObject({ status: 'preparing', repair });
        await n.native.operations.repairStep(repair, context());
      }
      const queried = decodePublicFilterNativeState<PublicFilterQueriedObservation>(original.rows[0]!.queried);
      const closed = await createPublicFilterCustody(n.f.db.pool).closeObservation(queried, n.search, context());
      expect(closed.status).toBe('closed');
      const replacement = await n.native.operations.capture({ plan, snapshot: 'prepared' }, context());
      expect(replacement.status).toBe('preparing');
      if (replacement.status !== 'preparing') throw new Error('Expected a new preparation after PIT closure');
      expect(replacement.repair.job).not.toBe(repair.job);
      expect(replacement.repair.job).toContain(':bootstrap:');
      const previous = await n.f.db.pool.query(
        'SELECT id FROM search.public_filter_registration WHERE partition_no=0 AND consumer_bootstrap=$1',
        [bootstrap],
      );
      expect(previous.rowCount).toBe(0);
      return;
    }
    throw new Error('Original bootstrap did not transfer to its Search observation');
  } finally {
    try {
      await first.close(context());
    } finally {
      await n.close();
    }
  }
}, 120_000);

async function execute(n: Native) {
  const captured = await n.capture();
  // Reopen the original observation before the standalone page consumes its own lease.
  const status = await n.native.operations.readStatus({ queried: captured.queried }, context());
  expect(status.status).toBe('observed');
  expect(status.cost.inputKeys).toBeGreaterThan(0);
  expect(status.cost.inputKeys).toBeLessThanOrEqual(1000);
  expect(status.cost.candidates).toBe(0);
  const query = await n.native.operations.query(captured.queried, context());
  expect(query.status).toBe('queried');
  if (query.status !== 'queried') throw new Error(`Native query ${query.status}`);
  const retained = await readPublicFilterConsumerCustody(
    n.f.db.pool,
    { queried: query.queried, execution: query.execution },
    context(),
  );
  expect(retained.status).toBe('found');
  if (retained.status !== 'found' || !retained.execution) throw new Error('Missing actual native execution');
  return { captured, query, retained };
}

async function finish(
  n: Native,
  job: PublicFilterConsumerJob,
  queried: PublicFilterQueriedObservation,
  execution: string,
) {
  // Source owns a scalar frontier across its finite native homes. This is executable runtime work,
  // never an empty-page/count/lease shortcut or a fabricated Source receipt in this Search test.
  for (let step = 0; step < 20_000; step++) {
    const result = await n.native.operations.repairStep(job, context());
    if (result.status === 'progress') continue;
    const settled = await n.read(queried, execution);
    if (settled.status === 'settled') return settled;
    throw new Error(
      `Native repair could not close: ${result.status}/${settled.status}/${settled.reason}/${JSON.stringify(settled.cost)}`,
    );
  }
  throw new Error('Finite native repair did not close its retained Source window');
}

async function untilDispatch(n: Native, job: PublicFilterConsumerJob, reached: Promise<unknown>) {
  // The existing fixture holds a real engine request. Preserve that handle instead of polling a process.
  let entered = false;
  void reached.then(() => {
    entered = true;
  });
  let pending: Promise<unknown> | undefined;
  for (let step = 0; step < 20_000; step++) {
    pending = n.native.operations.repairStep(job, context());
    const next = await Promise.race([reached.then(() => 'dispatch' as const), pending]);
    if (next === 'dispatch' || entered) return pending;
    expect((next as { status: string }).status).toBe('progress');
  }
  throw new Error('Actual native repair never dispatched');
}

test('native repair settlement guards late dispatch, lost wait_for response, original execution and final writer fence', async () => {
  const n = await setup();
  try {
    const { captured, query, retained } = await execute(n);
    expect((await n.read(query.queried, query.execution)).status).not.toBe('settled');
    const gate = n.native.arm('refresh', 'disconnect_after');
    const dispatch = untilDispatch(n, captured.repair, gate.reached);
    try {
      expect(
        await Promise.race([
          gate.reached,
          dispatch.then(() => {
            throw new Error('Repair ended before the native completion hold');
          }),
        ]),
      ).toEqual({ kind: 'bulk_wait_for', stage: 'after_response' });
      // Engine visibility has happened, but producer custody has not received native completion.
      expect((await n.read(query.queried, query.execution)).status).not.toBe('settled');
      const uncertain = await n.f.db.pool.query(
        `SELECT writer_token,dispatch_state FROM search.identity_writer
        WHERE physical_target=$1 AND dispatch_state='dispatched'`,
        [n.native.physicalTarget],
      );
      expect(uncertain.rows.length).toBeGreaterThan(0);
      expect(uncertain.rows.every((row) => row.writer_token !== null)).toBe(true);
    } finally {
      gate.release();
    }
    await dispatch;
    // Recover only the retained locator, action and own-home native version after the lost response.
    const settled = await finish(n, captured.repair, query.queried, query.execution);
    expect(settled.execution).toEqual(retained.execution!);
    expect(settled.queried).toEqual(query.queried);
    expect(settled.definition).toEqual(retained.definition);
    expect(settled.settlement.id).toBeString();
    expect(
      await readPublicFilterConsumerCustody(
        n.f.db.pool,
        { queried: query.queried, execution: query.execution },
        context(),
      ),
    ).toMatchObject({ covered: retained.covered });
    expect((await n.read(query.queried, randomUUID())).status).not.toBe('settled');
    expect(
      (
        await n.read(
          { ...query.queried, consumer: { ...query.queried.consumer, projectionGeneration: 'unretained-generation' } },
          query.execution,
        )
      ).status,
    ).not.toBe('settled');

    // A genuine ordinary writer enrollment is a final fence even though the previous repair was visible.
    const { createSearchWriterGuard } = await import('../../src/search/writer-guard.ts');
    const { createRatedSubjectSource } = await import('../../src/search/rated-source.ts');
    const { subjectListingSource } = await import('../../src/library/listing-counts.ts');
    const match = /^(.*)subjects-g([1-9][0-9]*)$/.exec(n.native.physicalTarget)!;
    const writer = createSearchWriterGuard({
      pool: n.f.db.pool,
      search: n.native.transport,
      index: n.native.physicalTarget,
      consumer: subjectConsumer(match[1]!, Number(match[2])),
      source: createRatedSubjectSource(n.f.db.pool, n.f.config.routeKey).source,
      listing: subjectListingSource(n.f.db.pool),
    });
    const pending = n.native.arm('write');
    const late = writer.write(home(n.book!), [n.book!], 0n);
    try {
      await Promise.race([
        pending.reached,
        late.then(() => {
          throw new Error('Ordinary writer ended before the native dispatch hold');
        }),
      ]);
      expect((await n.read(query.queried, query.execution)).status).not.toBe('settled');
    } finally {
      pending.release();
    }
    await late;
    // Changed current winner/enrollment cannot inherit the old repair's settlement.
    expect((await n.read(query.queried, query.execution)).status).not.toBe('settled');
  } finally {
    await n.close();
  }
}, 600_000);

test('native settlement refuses uncertain writes before send and refuses physical replacement after recovery', async () => {
  const n = await setup();
  try {
    const { captured, query } = await execute(n);
    const gate = n.native.arm('write', 'disconnect_before');
    const pending = untilDispatch(n, captured.repair, gate.reached);
    try {
      expect(
        await Promise.race([
          gate.reached,
          pending.then(() => {
            throw new Error('Repair ended before the native dispatch hold');
          }),
        ]),
      ).toEqual({ kind: 'bulk_wait_for', stage: 'before_send' });
      expect((await n.read(query.queried, query.execution)).status).not.toBe('settled');
    } finally {
      gate.release();
    }
    await pending;
    expect((await n.read(query.queried, query.execution)).status).not.toBe('settled');
    await finish(n, captured.repair, query.queried, query.execution);
    await n.native.recreate();
    expect((await n.read(query.queried, query.execution)).status).not.toBe('settled');
  } finally {
    await n.close();
  }
}, 600_000);

test('zero repair effects require a retained complete Source window and native final fence under the original cut', async () => {
  const n = await setup(false);
  try {
    const { captured, query, retained } = await execute(n);
    expect(query.result.hits).toEqual([]);
    // The actual empty fetched response is insufficient; Source window closure is still missing.
    expect((await n.read(query.queried, query.execution)).status).not.toBe('settled');
    const settled = await finish(n, captured.repair, query.queried, query.execution);
    expect(settled.execution).toEqual(retained.execution!);
    const effects = await n.f.db.pool.query(
      'SELECT 1 FROM search.public_filter_repair_effect WHERE (partition_no,observation,execution)=($1,$2,$3) LIMIT 1',
      [Number(query.queried.snapshot.observation.split(':')[0]), query.queried.snapshot.observation, query.execution],
    );
    expect(effects.rowCount).toBe(0);
    const last = (
      await n.f.db.pool.query(
        `SELECT intent FROM search.public_filter_repair_page
      WHERE partition_no=$1 AND observation=$2 AND execution=$3 ORDER BY ordinal DESC LIMIT 1`,
        [Number(query.queried.snapshot.observation.split(':')[0]), query.queried.snapshot.observation, query.execution],
      )
    ).rows[0];
    const intent = decodePublicFilterNativeState<{ sourceStep: string; predecessor: string | null }>(last.intent);
    const step = (
      await n.f.db.pool.query(
        `SELECT complete,predecessor::text FROM semantic.public_filter_repair_step
      WHERE partition_no=0 AND bootstrap=$1 AND execution=$2 AND step=$3`,
        [retained.covered.observation.slice(2), query.execution, intent.sourceStep],
      )
    ).rows[0];
    expect(step).toEqual({ complete: true, predecessor: intent.predecessor });
    expect((await n.read(query.queried, query.execution, 1000)).status).toBe('unavailable');
    const second = await n.read(query.queried, query.execution);
    expect(second.status).toBe('settled');
    if (second.status === 'settled') expect(second.settlement.id).toBe(settled.settlement.id);
    // A live Source revision can move faster than the time needed to link
    // a complete population. Retain only linkage under its own evidence.
    const verificationKey = [
      Number(query.queried.snapshot.observation.split(':')[0]),
      query.queried.snapshot.observation,
      query.execution,
    ];
    const proof = async () =>
      (
        await n.f.db.pool.query(
          `SELECT revision::int,evidence_revision::int,progress
           FROM search.public_filter_repair_verification WHERE (partition_no,observation,execution)=($1,$2,$3)`,
          verificationKey,
        )
      ).rows[0]!;
    const before = await proof();
    expect(before.progress).not.toBeNull();
    // A change in the highest physical writer lane must reopen the winner
    // pass even when the candidate set is empty and Source is unchanged.
    const physical = query.queried.consumer.physicalTarget;
    const lanes = await n.f.db.pool.query(
      'SELECT lane FROM search.public_filter_repair_authority WHERE physical_target=$1 ORDER BY lane',
      [physical],
    );
    expect(lanes.rows.map(({ lane }) => lane)).toEqual(Array.from({ length: 16 }, (_, i) => i));
    await n.f.db.pool.query('SELECT search.advance_public_filter_repair_authority($1,4095)', [physical]);
    const reopened = await n.read(query.queried, query.execution);
    expect(reopened.status).toBe('settled');
    expect(reopened.cost.frontierWrites).toBeGreaterThan(second.cost.frontierWrites);
    const changed = await proof();
    expect(changed.revision).toBe(before.revision);
    expect(changed.progress).not.toBe(before.progress);
    await n.f.db.pool.query("SELECT search.advance_public_filter_repair_authority('@source',0)");
    const moved = await n.read(query.queried, query.execution);
    expect(moved.status).toBe('settled');
    expect(moved.cost.engineRequests).toBeGreaterThan(0);
    const after = await proof();
    expect(after.revision).toBeGreaterThan(before.revision);
    expect(after.evidence_revision).toBe(before.evidence_revision);
    // Even a rewritten identical page must retire the entire linkage proof.
    await n.f.db.pool.query(
      `UPDATE search.public_filter_repair_page SET intent=intent
         WHERE (partition_no,observation,execution,ordinal)=($1,$2,$3,0)`,
      verificationKey,
    );
    const invalidated = await proof();
    expect(invalidated.evidence_revision).toBeGreaterThan(after.evidence_revision);
    expect(invalidated.progress).toBeNull();
    // Custody meters its own connection. A full replay writes exactly
    // one extra link frontier for each group of up to 32 retained pages.
    const pages = (
      await n.f.db.pool.query(
        'SELECT count(*)::int AS n FROM search.public_filter_repair_page WHERE (partition_no,observation,execution)=($1,$2,$3)',
        verificationKey,
      )
    ).rows[0]!.n;
    expect(pages).toBeGreaterThan(0);
    let writes = 0;
    for (let turns = 0; turns < 128; turns++) {
      const reread = await n.read(query.queried, query.execution);
      writes += reread.cost.frontierWrites;
      if (reread.status === 'settled') break;
      if (turns === 127) throw new Error('Rewritten page did not recover');
    }
    expect(writes - moved.cost.frontierWrites).toBe(Math.ceil(pages / 32));
    // A genuinely newer capture cannot replace the old immutable bootstrap cut.
    const newer = await n.capture();
    expect(newer.queried.snapshot.observation).not.toBe(query.queried.snapshot.observation);
    expect(
      await readPublicFilterConsumerCustody(
        n.f.db.pool,
        { queried: query.queried, execution: query.execution },
        context(),
      ),
    ).toMatchObject({ covered: retained.covered });
    const use = await n.read(query.queried, query.execution);
    expect(use.status).toBe('settled');
    if (use.status !== 'settled') throw new Error('Historical repair: ' + use.reason + ' ' + JSON.stringify(use.cost));
    expect(use.settlement.id).toBe(settled.settlement.id);
    expect(use.execution).toEqual(retained.execution!);
    expect(use.cost.engineRequests).toBeGreaterThan(0);
  } finally {
    await n.close();
  }
}, 600_000);

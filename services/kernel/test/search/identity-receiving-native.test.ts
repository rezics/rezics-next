import { afterAll, beforeAll, expect, test } from 'bun:test';
import { createHash, randomUUID } from 'node:crypto';
import { createLifecycleInternals } from '../../src/access/lifecycle.ts';
import { runCommand } from '../../src/command/command.ts';
import { systemClock } from '../../src/clock.ts';
import { composeSemanticAdapters } from '../../src/composition/semantic.ts';
import { composeSearchNativePorts } from '../../src/composition/search-native.ts';
import { subjectListingSource } from '../../src/library/listing-counts.ts';
import {
  PublicFilterSourceDefinitionError,
  readNativePublicFilterSourceDefinition,
  type IdentitySourceSupportReaderFactory,
} from '../../src/semantic/index.ts';
import { createSearchSourceBindingAdapter } from '../../src/search/source-binding-adapter.ts';
import { discoveryConsumer } from '../../src/search/consumer-name.ts';
import { subjectSource } from '../../src/semantic/search-source.ts';
import { createDiscoveryProjection, nativeDiscoveryRegistry } from '../../src/search/account-discovery.ts';
import { allocateDiscovery, advanceDiscovery, discoveryGenerations } from '../../src/search/generations.ts';
import { discoveryDocumentId } from '../../src/search/discovery-documents.ts';
import { discoveryIndexName, discoveryIndexUuid } from '../../src/search/indices.ts';
import { readAccountDiscoveryBindings } from '../../src/search/native-bindings.ts';
import { newId, partitionOf, routeOf } from '../../src/route/route.ts';
import { stepIdentityEpochAdmission } from '../../src/semantic/identity-epoch-admission.ts';
import { stepIdentityEpochMapping } from '../../src/semantic/identity-epoch-mapping.ts';
import type {
  IdentityJobRef,
  IdentityStepProgress,
} from '../../src/semantic/identity-adapters/identity-epoch-contract.ts';
import { identityEpochStore as store, identityJobPartition } from '../../src/semantic/identity-adapters/index.ts';
import { createSubjectIndex, subjectAlias, subjectIndexName } from '../../src/search/indices.ts';
import { createOpenSearch, type OpenSearch } from '../../src/search/opensearch.ts';
import { subjectConsumer } from '../../src/search/consumer-name.ts';
import { subjectPartition } from '../../src/search/source.ts';
import { createSearchIdentityEpochParticipant } from '../../src/search/identity-epoch-participant.ts';
import { createSearchIdentityReceivingNative } from '../../src/search/identity-receiving-native.ts';
import { createSearchWriterGuard } from '../../src/search/writer-guard.ts';
import { digest, epochFixture, release, type EpochFixture } from '../semantic/support/identity-epoch.ts';
import { interruptNativeStatement, libraryCutoverInput } from '../semantic/support/identity-epoch-cutover.ts';
import { admitTestRankBuild } from './support/type-collection-rank-build.ts';
import {
  createSearchIdentityReceivingStep,
  runSearchIdentityReceivingStep,
} from './support/identity-receiving-runtime.ts';

// Native production composition only. These cases are authored for integrated acceptance;
// the minimal workspace compiler is not evidence that this suite has run or passed.
const url = process.env.OPENSEARCH_URL;
if (!url) throw new Error('OPENSEARCH_URL must name the check node');
const search = createOpenSearch(url);
const prefix = `receiving-${randomUUID().slice(0, 8)}-`;
const index = subjectIndexName(prefix, 1);
const routeKey = crypto.getRandomValues(new Uint8Array(32));
let projectionPrefix: string | undefined;
let projectionGeneration: number | undefined;
let f: EpochFixture;
let created = false;

beforeAll(async () => {
  f = await epochFixture();
  await createSubjectIndex(search, prefix, 1);
  created = true;
  await search.request('POST', '/_aliases', { actions: [{ add: { index, alias: subjectAlias(prefix) } }] });
});
afterAll(async () => {
  try {
    if (projectionPrefix) {
      if (projectionGeneration !== undefined)
        await search
          .request('DELETE', `/${discoveryIndexName(projectionPrefix, projectionGeneration)}`)
          .catch(() => undefined);
      await f?.admin.query('DELETE FROM search.discovery_copy WHERE prefix=$1', [projectionPrefix]);
      await f?.admin.query('DELETE FROM search.discovery_population WHERE prefix=$1', [projectionPrefix]);
      await f?.admin.query('DELETE FROM search.discovery_generation WHERE prefix=$1', [projectionPrefix]);
      if (projectionGeneration !== undefined)
        await f?.admin.query('DELETE FROM core.consumer_checkpoint WHERE consumer=$1', [
          discoveryConsumer(projectionPrefix, projectionGeneration),
        ]);
    }
    if (created) await search.request('DELETE', `/${index}`);
  } finally {
    await f?.close();
  }
});

test('each Search native instance builds its Source reader from its supplied application tuple', () => {
  composeSemanticAdapters();
  composeSearchNativePorts();
  const configured: Parameters<IdentitySourceSupportReaderFactory>[0][] = [];
  const factory: IdentitySourceSupportReaderFactory = (input) => {
    configured.push(input);
    return {
      readPage: async () => {
        throw new Error('Reader invocation is outside this construction case');
      },
    };
  };
  const create = (key: Uint8Array, access: typeof f.access) =>
    createSearchIdentityReceivingNative({
      pool: f.pool,
      routeKey: key,
      access,
      clock: systemClock,
      search,
      consumer: subjectConsumer(prefix, 1),
      index,
      identitySourceSupportReaderFactory: factory,
    });
  const firstKey = crypto.getRandomValues(new Uint8Array(32));
  const secondKey = crypto.getRandomValues(new Uint8Array(32));
  const secondAccess = new Proxy(f.access, {});
  const first = create(firstKey, f.access);
  const second = create(secondKey, secondAccess);
  expect(first).not.toBe(second);
  expect(configured).toHaveLength(2);
  expect(Object.keys(configured[0]!).sort()).toEqual(['access', 'clock', 'pool', 'routeKey']);
  expect(configured[0]).toMatchObject({ pool: f.pool, routeKey: firstKey, access: f.access, clock: systemClock });
  expect(configured[1]).toMatchObject({ pool: f.pool, routeKey: secondKey, access: secondAccess, clock: systemClock });
});

function writer(engine = search) {
  return createSearchWriterGuard({
    pool: f.pool,
    search: engine,
    index,
    consumer: subjectConsumer(prefix, 1),
    source: subjectSource(f.pool, routeKey),
    listing: subjectListingSource(f.pool),
  });
}

async function originals(route: number) {
  const original = (await f.create('Native receiving original', route)).id;
  const terminal = (await f.create('Native receiving terminal', route + 0x10)).id;
  await libraryCutoverInput(f, [original, terminal]);
  return { original, terminal };
}

async function pendingAdmission(original: string, terminal: string, attempts = 128) {
  const actor = await f.actor();
  const key = randomUUID();
  const job = await store().prepareAdmission(
    f.pool,
    {
      principal: { kind: 'account' as const, id: actor.accountId },
      basis: { clientId: actor.clientId, requestedBy: actor.requestedBy },
      authorization: await f.authorization('subject:merge'),
    },
    {
      intent: { kind: 'merge', redirected: original, survivor: terminal, release: release.digest },
      receipt: {
        kind: 'subject.merge',
        command: { actorAccountId: actor.accountId, kind: 'subject.merge', key, digest: digest(key) },
      },
    },
  );
  for (let attempt = 0; attempt < attempts; attempt++) {
    const progress = await stepIdentityEpochAdmission(f.pool, job);
    expect(progress.work.rows).toBeLessThanOrEqual(100);
    if (progress.state === 'pending') break;
  }
  expect((await store().readJob(f.pool, job))?.state).toBe('pending');
  return job;
}

async function admitted(original: string, terminal: string) {
  const job = await pendingAdmission(original, terminal);
  for (let attempt = 0; attempt < 128; attempt++) {
    const progress = await stepIdentityEpochMapping(f.pool, job);
    if (progress.state === 'complete') {
      expect(await store().reconcileStepReceipt(f.pool, progress.receipt)).toEqual(progress);
      break;
    }
  }
  expect((await store().readJob(f.pool, job))?.mapping?.state).toBe('complete');
  return job;
}

function receiving(engine: OpenSearch = search) {
  return createSearchIdentityReceivingStep({ pool: f.pool, search: engine, prefix, routeKey, access: f.access });
}

async function complete(job: IdentityJobRef, engine = search): Promise<IdentityStepProgress> {
  const step = receiving(engine);
  for (let attempt = 0; attempt < 128; attempt++) {
    const progress = await runSearchIdentityReceivingStep(f.pool, step, job);
    expect(progress.job).toEqual(job);
    expect(progress.receipt.step).toBe('search-canonical-index');
    expect(progress.receipt.version).toBe(1);
    expect(progress.work.rows).toBeLessThanOrEqual(100);
    if (progress.state === 'complete') return progress;
  }
  throw new Error('Finite native Search receiving did not complete');
}

async function records(job: IdentityJobRef) {
  return (
    await f.admin.query(
      `SELECT r.partition_no,r.original::text,r.effect_key,r.transaction_id,
        r.binding,r.source_hold,e.transaction_id AS applied_transaction_id,e.frontier,
        ac.purpose AS accepted_purpose,ec.purpose AS applied_purpose,
        (e.xmin=ec.xmin AND s.xmin=ec.xmin) AS same_applied_transaction
       FROM semantic.identity_epoch_receiving_record r
       LEFT JOIN semantic.identity_epoch_native_commit ac
         ON (ac.partition_no,ac.transaction_id)=(r.partition_no,r.transaction_id) AND ac.xmin=r.xmin
       LEFT JOIN semantic.identity_epoch_receiving_effect e
         ON (e.partition_no,e.job_id,e.effect_key)=(r.partition_no,r.job_id,r.effect_key)
       LEFT JOIN semantic.identity_epoch_native_commit ec
         ON (ec.partition_no,ec.transaction_id)=(e.partition_no,e.transaction_id)
       LEFT JOIN semantic.identity_epoch_step s
         ON (s.partition_no,s.transaction_id)=(e.partition_no,e.transaction_id)
         AND s.job_id=r.job_id AND s.job_epoch=r.job_epoch AND s.step='search-canonical-index'
         AND s.version=1 AND s.frontier=e.frontier AND s.scope_digest=r.binding->>'scopeDigest'
         AND s.native_epoch=ec.epoch AND s.native_position=ec.position
       WHERE r.job_id=$1 AND r.job_epoch=$2 AND r.binding->>'step'='search-canonical-index'
       ORDER BY r.partition_no,r.effect_key`,
      [job.jobId, job.epoch.toString()],
    )
  ).rows;
}

async function projectClaimedAccount() {
  projectionPrefix = `${prefix}account-`;
  projectionGeneration = 1;
  const proofs = new Map<
    object,
    { accountId: string; registrationId: string; authIdentityId: string; authnEpoch: number }
  >();
  const lifecycle = createLifecycleInternals({
    pool: f.pool,
    routeKey,
    provisioningEvidence: async (proof) =>
      typeof proof === 'object' && proof !== null ? (proofs.get(proof) ?? null) : null,
    recoveryEvidence: async () => null,
  });
  const registration = randomUUID();
  const accountId = lifecycle.registrationTarget(registration);
  const handle = `native_${randomUUID().replaceAll('-', '')}`;
  const reservation = (await lifecycle.reserveHandle({ accountId, handle, key: registration })).value;
  await lifecycle.createPending({ accountId, handle, reservationId: reservation.reservationId, key: randomUUID() });
  const evidence = {};
  proofs.set(evidence, {
    accountId,
    registrationId: reservation.reservationId,
    authIdentityId: accountId,
    authnEpoch: 1,
  });
  await lifecycle.claimHandle({
    accountId,
    handle,
    reservationId: reservation.reservationId,
    evidence,
    key: randomUUID(),
  });
  await lifecycle.activate({ accountId, evidence, key: randomUUID() });

  const source = subjectSource(f.pool, routeKey);
  const registry = await nativeDiscoveryRegistry(f.pool, routeKey, source);
  const options = { pool: f.pool, search, prefix: projectionPrefix, registry, listing: subjectListingSource(f.pool) };
  const route = routeOf(accountId);
  if (route === null) throw new Error('Native Account registration has no route');
  const partition = partitionOf(route);
  await allocateDiscovery(f.pool, projectionPrefix, registry);
  const before = (await readAccountDiscoveryBindings(f.pool, partition, [accountId])).get(accountId);
  if (!before?.claim) throw new Error('Native Account registration has no claim binding');
  expect(before.consumedClaimRevision).toBeLessThan(before.claim.revision);
  await advanceDiscovery(options);
  const target = (await discoveryGenerations(f.pool, projectionPrefix))[0];
  if (!target?.uuid) throw new Error('Native Account projection generation was not allocated');
  projectionGeneration = target.generation;
  const projection = createDiscoveryProjection({ ...options, target });
  await projection.project(partition, [{ owner: 'accounts', kind: 'account', route, id: accountId }]);

  const after = (await readAccountDiscoveryBindings(f.pool, partition, [accountId])).get(accountId);
  expect(after?.consumedClaimRevision).toBe(before.claim.revision);
  const accountEntry = registry.get('account');
  if (accountEntry.owner !== 'accounts') throw new Error('Native Account source is unavailable');
  const current = await accountEntry.source.read(partition, [accountId]);
  const account = current.accounts[0];
  if (!account) throw new Error('Current claimed Account disappeared before projection verification');
  const id = discoveryDocumentId(registry, { owner: 'accounts', kind: 'account', route, id: accountId });
  const indexed = await search.request<{ found: boolean; _source: Record<string, unknown> }>(
    'GET',
    `/${discoveryIndexName(projectionPrefix, target.generation)}/_doc/${encodeURIComponent(id)}`,
  );
  expect(indexed.status).toBe(200);
  expect(indexed.body).toMatchObject({
    found: true,
    _source: {
      id: accountId,
      handle,
      revision: account.revision.toString(),
      source_position: current.position.toString(),
    },
  });
}

test('native identity settlement retains the rank of each original under its settled Source version', async () => {
  const { original, terminal } = await originals(0xa410);
  await writer().write(subjectPartition(original), [original], 0n);
  const incarnation = await discoveryIndexUuid(search, index);
  await admitTestRankBuild(f.admin, index, incarnation);
  try {
    const job = await admitted(original, terminal);
    expect((await complete(job)).state).toBe('complete');
    const ranked = await f.admin.query<{ subject: string }>(
      `SELECT d.subject::text FROM search.type_collection_rank_dirty d JOIN search.identity_writer w
         ON (w.partition_no,w.physical_target,w.incarnation,w.original_id)=(d.partition_no,d.physical_target,d.incarnation,d.subject)
       WHERE d.physical_target=$1 AND d.subject=ANY($2::uuid[]) AND d.source_position=w.source_position`,
      [index, [original, terminal]],
    );
    expect(new Set(ranked.rows.map((row) => row.subject))).toEqual(new Set([original, terminal]));
  } finally {
    await f.admin.query('DELETE FROM search.type_collection_rank_dirty WHERE physical_target=$1 AND incarnation=$2', [
      index,
      incarnation,
    ]);
    await f.admin.query('DELETE FROM search.type_collection_rank_build WHERE physical_target=$1 AND incarnation=$2', [
      index,
      incarnation,
    ]);
  }
}, 90_000);

test('the fixed Search participant uses genuine native original receiving custody and same-transaction acceptance applied recording and release while uncertain copies prevent completion', async () => {
  const { original, terminal } = await originals(0xb110);
  const guard = writer();
  await guard.write(subjectPartition(original), [original], 0n);
  // The terminal has no previous visible copy: completion must include genuine first-apply preparation.
  const job = await admitted(original, terminal);
  const progress = await complete(job);
  const saved = await records(job);
  expect(saved.length).toBeGreaterThan(0);
  expect(new Set(saved.map((row) => row.original))).toEqual(new Set([original, terminal]));
  expect(saved.some((row) => row.binding.source.disposition === 'OLD')).toBe(true);
  expect(saved.some((row) => row.binding.source.disposition === 'first-apply')).toBe(true);
  for (const row of saved) {
    expect(row.accepted_purpose).toBe('identity-receiving-record');
    expect(row.source_hold.transactionId).toBe(row.transaction_id);
    expect(row.binding.source.locator.kind).toBe('search-canonical-index');
    expect(row.binding.source.locator.partition).toBe(row.partition_no);
    expect(row.binding.source.plan.transactionId).not.toBe(row.transaction_id);
    expect(row.binding.source.owner).toBe(row.binding.source.documentId);
    expect(row.binding.source.sourceId).toBe(row.binding.source.documentId);
    expect(row.binding.source.native).toBeUndefined(); // Library identity/capture/hold is a separate branch.
    expect(row.applied_purpose).toBe('search-canonical-index');
    expect(row.same_applied_transaction).toBe(true);
  }
  const replay = await complete(job);
  expect(replay.receipt).toEqual(progress.receipt);
  expect(await records(job)).toEqual(saved);
  const state = await store().readJob(f.pool, job);
  expect(state?.state).toBe('pending');
  expect(state?.participants['library-private-follow-counts']).toBeNull();
  // Search completion never manufactures the independent Library ACK or whole-job publication.

  const locator = saved[0]!.binding.source.locator;
  const retained = (
    await f.admin.query<{ definition: string; release: string }>(
      `SELECT obligations->>'definition' AS definition, obligations->>'release' AS release
       FROM search.identity_receiving_native_plan WHERE partition_no=$1 AND plan_id=$2`,
      [locator.partition, locator.planId],
    )
  ).rows[0]!;
  const routeDigest = createHash('sha256').update(routeKey).digest('hex');
  const search = createSearchSourceBindingAdapter();
  const read = () => readNativePublicFilterSourceDefinition(retained.definition, f.pool, routeDigest, search, 20_480);
  const loaded = await read();
  const retainedCapture = (
    await f.admin.query<{ capture: string }>(
      'SELECT capture FROM semantic.public_filter_read_definition WHERE read_definition=$1',
      [retained.definition],
    )
  ).rows[0]!.capture;
  expect(loaded.definition).toMatchObject({
    source: { id: expect.any(String), partition: 0, epoch: expect.any(Number), configuration: expect.any(String) },
    readDefinition: retained.definition,
    meaning: { digest: retained.release },
    capture: expect.any(Object),
    dependencyKeys: expect.any(Array),
  });
  expect(loaded.bytes).toBeLessThanOrEqual(20_480);
  await expect(
    readNativePublicFilterSourceDefinition(randomUUID(), f.pool, routeDigest, search, 20_480),
  ).rejects.toMatchObject({ reason: 'definition_missing' });
  const refuseMutation = async (update: string, values: unknown[], restore: string, restoreValues: unknown[]) => {
    await f.admin.query(update, values);
    try {
      await expect(read()).rejects.toBeInstanceOf(PublicFilterSourceDefinitionError);
    } finally {
      await f.admin.query(restore, restoreValues);
    }
  };
  await refuseMutation(
    'UPDATE semantic.public_filter_read_definition SET release_digest=$1 WHERE read_definition=$2',
    [`sha256:${'0'.repeat(64)}`, retained.definition],
    'UPDATE semantic.public_filter_read_definition SET release_digest=$1 WHERE read_definition=$2',
    [retained.release, retained.definition],
  );
  await refuseMutation(
    'UPDATE semantic.public_filter_read_definition SET capture=$1 WHERE read_definition=$2',
    ['null', retained.definition],
    'UPDATE semantic.public_filter_read_definition SET capture=$1 WHERE read_definition=$2',
    [retainedCapture, retained.definition],
  );
  await refuseMutation(
    'UPDATE semantic.public_filter_read_definition SET dependency_keys=$1::jsonb WHERE read_definition=$2',
    ['[]', retained.definition],
    'UPDATE semantic.public_filter_read_definition SET dependency_keys=$1::jsonb WHERE read_definition=$2',
    [JSON.stringify(loaded.definition.dependencyKeys), retained.definition],
  );
  const alternateRoute = createHash('sha256').update(randomUUID()).digest('hex');
  const alternate = (
    await f.admin.query<{ source_id: string; configuration: string }>(
      `INSERT INTO semantic.public_filter_source(partition_no,route_digest,owner_epoch,family)
       SELECT 0,$1,p.epoch,'global-subject-v1' FROM core.partition p
       WHERE p.partition_no=0 AND p.write_state='active'
       RETURNING source_id::text,configuration::text`,
      [alternateRoute],
    )
  ).rows[0]!;
  await f.admin.query(
    'UPDATE semantic.public_filter_read_definition SET source_id=$1,configuration=$2 WHERE read_definition=$3',
    [alternate.source_id, alternate.configuration, retained.definition],
  );
  try {
    await expect(read()).rejects.toBeInstanceOf(PublicFilterSourceDefinitionError);
  } finally {
    await f.admin.query(
      'UPDATE semantic.public_filter_read_definition SET source_id=$1,configuration=$2 WHERE read_definition=$3',
      [loaded.definition.source.id, loaded.definition.source.configuration, retained.definition],
    );
    await f.admin.query('DELETE FROM semantic.public_filter_source WHERE partition_no=0 AND source_id=$1', [
      alternate.source_id,
    ]);
  }
});

test('missing common applied registration rolls back the actual native final settlement', async () => {
  const { original, terminal } = await originals(0xb210);
  await writer().write(subjectPartition(original), [original], 0n);
  const job = await admitted(original, terminal);
  // Interrupt the real common record after owner application, rather than supplying a success callback.
  await interruptNativeStatement(f, /INSERT INTO semantic\.identity_epoch_receiving_effect/i, () => complete(job));
  expect((await records(job)).every((row) => row.applied_transaction_id === null)).toBe(true);
  expect((await store().readJob(f.pool, job))?.participants['search-canonical-index']).toBeNull();
  await complete(job);
  expect((await records(job)).every((row) => row.same_applied_transaction === true)).toBe(true);
});

test('lost original dispatch remains draining after actual refresh and cannot produce a Search completion', async () => {
  const { original, terminal } = await originals(0xb310);
  const lost = new Error('native receiving regression: bulk response lost after actual dispatch');
  let dispatched = false;
  const interrupted: OpenSearch = {
    request: search.request.bind(search),
    async bulk<T>(...args: Parameters<OpenSearch['bulk']>) {
      await search.bulk<T>(...args);
      dispatched = true;
      throw lost;
    },
  };
  await expect(writer(interrupted).write(subjectPartition(original), [original], 0n)).rejects.toBe(lost);
  expect(dispatched).toBe(true);
  const before = await f.admin.query(
    `SELECT writer_token,dispatch_state FROM search.identity_writer
     WHERE partition_no=$1 AND physical_target=$2 AND original_id=$3`,
    [subjectPartition(original), index, original],
  );
  expect(before.rows[0]?.dispatch_state).toBe('dispatched');
  expect(before.rows[0]?.writer_token).not.toBeNull();
  await search.request('POST', `/${index}/_refresh`);
  const job = await admitted(original, terminal);
  const step = receiving();
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      expect((await runSearchIdentityReceivingStep(f.pool, step, job)).state).toBe('more');
    } catch (error) {
      expect(error).toMatchObject({ code: 'identity_epoch_unavailable' });
    }
    expect((await store().readJob(f.pool, job))?.participants['search-canonical-index']).toBeNull();
  }
  const after = await f.admin.query(
    `SELECT writer_token,dispatch_state FROM search.identity_writer
     WHERE partition_no=$1 AND physical_target=$2 AND original_id=$3`,
    [subjectPartition(original), index, original],
  );
  expect(after.rows).toEqual(before.rows);
  expect((await store().readJob(f.pool, job))?.state).toBe('pending');
});

test('fixed Search progresses past released scopes through OLD and NEW without losing native applied replay', async () => {
  const { original, terminal } = await originals(0xb410);
  const guard = writer();
  await guard.write(subjectPartition(original), [original], 0n);
  await guard.write(subjectPartition(terminal), [terminal], 0n);
  const job = await admitted(original, terminal);
  await projectClaimedAccount();
  const done = await complete(job);
  const saved = await records(job);
  expect(new Set(saved.map((row) => row.binding.source.disposition))).toEqual(new Set(['OLD', 'NEW']));
  expect(
    (
      await f.admin.query(
        'SELECT 1 FROM search.identity_receiving_native_scope_pending WHERE job_id=$1 AND job_epoch=$2',
        [job.jobId, String(job.epoch)],
      )
    ).rowCount,
  ).toBe(0);
  const replay = await complete(job);
  expect(replay.receipt).toEqual(done.receipt);
  expect(replay.frontier).toEqual(done.frontier);
  expect(await records(job)).toEqual(saved);
});

test('a crash before durable scope retirement preserves its queue key and resumes the original applied transaction', async () => {
  const { original, terminal } = await originals(0xb510);
  await writer().write(subjectPartition(original), [original], 0n);
  const job = await admitted(original, terminal);
  await interruptNativeStatement(f, /DELETE FROM search\.identity_receiving_native_scope_pending/i, () =>
    complete(job),
  );
  const applied = (await records(job)).filter((row) => row.applied_transaction_id !== null);
  expect(applied.length).toBeGreaterThan(0);
  for (const row of applied) {
    expect(
      (
        await f.admin.query(
          'SELECT 1 FROM search.identity_receiving_native_scope_pending WHERE job_id=$1 AND job_epoch=$2 AND effect_key=$3',
          [job.jobId, String(job.epoch), row.effect_key],
        )
      ).rowCount,
    ).toBe(1);
  }
  await complete(job);
  const resumed = await records(job);
  for (const row of applied)
    expect(resumed.find((entry) => entry.effect_key === row.effect_key)?.applied_transaction_id).toBe(
      row.applied_transaction_id,
    );
  expect(
    (
      await f.admin.query(
        'SELECT 1 FROM search.identity_receiving_native_scope_pending WHERE job_id=$1 AND job_epoch=$2',
        [job.jobId, String(job.epoch)],
      )
    ).rowCount,
  ).toBe(0);
});

test('failure of the fixed step rolls back both common application and native frontier before resuming', async () => {
  const { original, terminal } = await originals(0xb610);
  await writer().write(subjectPartition(original), [original], 0n);
  const job = await admitted(original, terminal);
  await interruptNativeStatement(f, /INSERT INTO semantic\.identity_epoch_step/i, () => complete(job));
  expect((await records(job)).every((row) => row.applied_transaction_id === null)).toBe(true);
  expect(
    (
      await f.admin.query(
        `SELECT o.plan_id FROM search.identity_receiving_native_operation o
     JOIN search.identity_receiving_native_plan p USING(partition_no,plan_id)
     WHERE p.job_id=$1 AND p.job_epoch=$2 AND (o.state='applied' OR o.frontier IS NOT NULL)`,
        [job.jobId, String(job.epoch)],
      )
    ).rowCount,
  ).toBe(0);
  await complete(job);
  expect((await records(job)).every((row) => row.same_applied_transaction === true)).toBe(true);
});

test('post-control release rollback retries through fresh terminal reconciliation with the original applied custody', async () => {
  const { original, terminal } = await originals(0xb710);
  await writer().write(subjectPartition(original), [original], 0n);
  const job = await admitted(original, terminal);
  await interruptNativeStatement(f, /UPDATE search\.identity_receiving_native_hold SET released_transaction_id/i, () =>
    complete(job),
  );
  const retained = (await records(job)).filter((row) => row.applied_transaction_id !== null);
  expect(retained.length).toBeGreaterThan(0);
  expect(
    (await f.admin.query('SELECT 1 FROM semantic.identity_epoch_receiving_custody WHERE job_id=$1', [job.jobId]))
      .rowCount,
  ).toBeGreaterThan(0);
  const before = await f.admin.query(
    `SELECT h.plan_id FROM search.identity_receiving_native_hold h
     JOIN search.identity_receiving_native_plan p USING(partition_no,plan_id)
     WHERE p.job_id=$1 AND h.released_transaction_id IS NULL`,
    [job.jobId],
  );
  expect(before.rowCount).toBeGreaterThan(0);
  await complete(job);
  const resumed = await records(job);
  for (const row of retained)
    expect(resumed.find((entry) => entry.effect_key === row.effect_key)?.applied_transaction_id).toBe(
      row.applied_transaction_id,
    );
  expect(
    (
      await f.admin.query(
        `SELECT h.plan_id FROM search.identity_receiving_native_hold h
     JOIN search.identity_receiving_native_plan p USING(partition_no,plan_id)
     WHERE p.job_id=$1 AND h.released_transaction_id IS NULL`,
        [job.jobId],
      )
    ).rowCount,
  ).toBe(0);
});

test('Search rejects an unknown native job locator before any engine effect or completion receipt', async () => {
  let engineCalls = 0;
  const observed = new Proxy(search, {
    get(target, key) {
      const value = Reflect.get(target, key);
      if (typeof value !== 'function') return value;
      return (...args: unknown[]) => {
        engineCalls++;
        return Reflect.apply(value, target, args);
      };
    },
  });
  const job = { jobId: newId(0x7b10), epoch: 1n };
  expect(await store().readJob(f.pool, job)).toBeNull();
  await expect(runSearchIdentityReceivingStep(f.pool, receiving(observed), job)).rejects.toMatchObject({
    code: 'identity_epoch_unavailable',
  });
  expect(engineCalls).toBe(0);
  expect(await store().readJob(f.pool, job)).toBeNull();
  const receipts = await f.admin.query(
    `SELECT transaction_id FROM semantic.identity_epoch_step
     WHERE partition_no=$1 AND job_id=$2 AND job_epoch=$3 AND step='search-canonical-index'`,
    [identityJobPartition(job), job.jobId, job.epoch.toString()],
  );
  expect(receipts.rows).toEqual([]);
});

test('an admitted native job without authoritative mapping cannot complete Search or publish identity', async () => {
  const original = (await f.create('Search pending original', 0x7b20)).id;
  const terminal = (await f.create('Search pending terminal', 0x7b20)).id;
  const job = await pendingAdmission(original, terminal, 20);
  async function expectUnmapped() {
    const saved = await store().readJob(f.pool, job);
    expect(saved?.state).toBe('pending');
    expect(saved?.mapping).toBeNull();
    expect(saved?.participants['search-canonical-index']).toBeNull();
    expect(saved?.participants['library-private-follow-counts']).toBeNull();
  }

  await expectUnmapped();
  const unconfigured = createSearchIdentityEpochParticipant({ search, prefix, routeKey });
  await expect(unconfigured(f.pool, job)).rejects.toMatchObject({ code: 'identity_epoch_unavailable' });
  // An unavailable prerequisite may refuse the step or retain real bounded work;
  // neither outcome is a Search completion or whole-publication certificate.
  try {
    const progress = await runSearchIdentityReceivingStep(f.pool, receiving(), job);
    expect(progress.job).toEqual(job);
    expect(progress.state).toBe('more');
    expect(progress.work.rows).toBeLessThanOrEqual(100);
    await expect(store().reconcileStepReceipt(f.pool, progress.receipt)).rejects.toMatchObject({
      code: 'identity_step_receipt_invalid',
    });
  } catch (error) {
    if (!(error instanceof Error) || !('code' in error) || error.code !== 'identity_epoch_unavailable') throw error;
  }
  await expectUnmapped();
  await expect(
    runCommand(f.pool, { maintenance: true, partition: identityJobPartition(job) }, (tx) => store().publish(tx, job)),
  ).rejects.toMatchObject({ code: 'identity_participants_incomplete' });
});

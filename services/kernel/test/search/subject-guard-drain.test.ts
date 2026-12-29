import { afterAll, beforeAll, expect, test } from 'bun:test';
import { AsyncLocalStorage } from 'node:async_hooks';
import {
  isUnconfirmedCommandCommit,
  projectionCommandAttempt,
  projectionSettlementAttempt,
  runCommand,
} from '../../src/command/command.ts';
import { createPool, withQueryAccounting } from '../../src/database/pool.ts';
import { createKernelCreditSearchSource } from '../../src/composition/runtime-defaults.ts';
import type { RelayProjectionObservation, RelayScheduleObservation } from '../../src/events/relays.ts';
import { startRelays } from '../../src/events/relays.ts';
import { withScheduledRelay } from '../../src/events/scheduled-checkpoints.ts';
import { createKernel } from '../../src/http/kernel.ts';
import { routeOf } from '../../src/route/route.ts';
import { GLOBAL_CONTEXT } from '../../src/semantic/definitions.ts';
import { subjectTarget } from '../../src/semantic/subject.ts';
import { createSubjectIndexer, IndexWriteError, type SubjectApplyGuard } from '../../src/search/indexer.ts';
import { createSubjectIndex, discoveryIndexUuid, subjectIndexName } from '../../src/search/indices.ts';
import { readSearchWriterPhysicalTarget } from '../../src/search/identity-epoch-participant-physical.ts';
import { OpenSearchError } from '../../src/search/opensearch.ts';
import { createRatedSubjectSource } from '../../src/search/rated-source.ts';
import { startSearchIndexing } from '../../src/search/runner.ts';
import { subjectConsumer } from '../../src/search/consumer-name.ts';
import { subjectPartition } from '../../src/search/source.ts';
import { withSubjectScheduleObservation } from '../../src/search/subject-schedule-observation.ts';
import {
  decodeRejectedSubjectRelay,
  decodeSubjectRelayReady,
  decodeSubjectRelayRetry,
  subjectRelayIntent,
} from '../../src/search/subject-relay-recovery.ts';
import { CREDIT_SEARCH_LIMITS } from '../../src/search/credit-search.ts';
import type { CreditSearchFields } from '../../src/search/credit-search-document.ts';
import { prepareSearchIdentityOriginalSql } from '../../src/search/identity-search-writer-plan-sql.ts';
import { dispatchSearchIdentityOriginalSql } from '../../src/search/identity-search-writer-dispatch-sql.ts';
import { createSearchWriterGuard } from '../../src/search/writer-guard.ts';
import { retainTypeCollectionRankActions } from '../../src/search/type-collection-rank-intake.ts';
import { advanceWriterPublicationAdmission, lockPublicationFence } from '../../src/search/publication-admission.ts';
import { searchIdentityWriterChanged } from '../../src/search/identity-epoch-participant-events.ts';
import { scopeOrderedNameKey } from '../../src/search/scope-ordered.ts';
import { assertCompleteSearch } from '../../src/search/complete-search.ts';
import { bulkLines, type SubjectDocument } from '../../src/search/document.ts';
import { createRealAccess } from '../semantic/real-access.ts';
import { readContext } from '../semantic/support/public-filter-source.ts';
import { testReceiptKeys } from '../support/receipt-keys.ts';
import { createSubjectRelayFixture, holdBulk } from './coverage-fixture.ts';
import { admitTestRankBuild } from './support/type-collection-rank-build.ts';

let f: Awaited<ReturnType<typeof createSubjectRelayFixture>>;
beforeAll(async () => {
  f = await createSubjectRelayFixture();
}, 180_000);
afterAll(async () => {
  await f?.close();
}, 180_000);

async function target(id?: string) {
  id ??= (await f.books(1))[0];
  const prefix = f.fresh();
  const index = subjectIndexName(prefix, 1);
  await createSubjectIndex(f.search, prefix, 1);
  return { id, prefix, index, consumer: subjectConsumer(prefix, 1), partition: subjectPartition(id) };
}

async function admitTypeCollectionRank(t: Awaited<ReturnType<typeof target>>) {
  const uuid = await discoveryIndexUuid(f.search, t.index);
  await admitTestRankBuild(f.admin, t.index, uuid);
  return async () =>
    (
      await f.admin.query<{ source_position: string; rank: { subjectType: string; nameKey: string } | null }>(
        `SELECT source_position::text,rank FROM search.type_collection_rank_dirty
     WHERE (partition_no,physical_target,incarnation,subject)=($1,$2,$3,$4)`,
        [t.partition, t.index, uuid, t.id],
      )
    ).rows[0];
}

async function checkpoint(t: Awaited<ReturnType<typeof target>>) {
  const result = await f.admin.query<{ position: string }>(
    'SELECT position::text FROM core.consumer_checkpoint WHERE partition_no=$1 AND consumer=$2',
    [t.partition, t.consumer],
  );
  return BigInt(result.rows[0]?.position ?? '0');
}

function indexer(
  t: Awaited<ReturnType<typeof target>>,
  aroundApply: SubjectApplyGuard,
  search = f.search,
  source: typeof f.source = f.source,
) {
  return createSubjectIndexer({
    ...f.options(t.prefix, search),
    source,
    index: t.index,
    consumer: t.consumer,
    aroundApply,
  });
}

function observe(promise: Promise<unknown>) {
  const state = { settled: false };
  const outcome = promise
    .then(
      () => ({ ok: true as const }),
      (error: unknown) => ({ ok: false as const, error }),
    )
    .finally(() => {
      state.settled = true;
    });
  return { state, outcome };
}

test('failed admission drains a started apply before the relay can fail or retry', async () => {
  const t = await target();
  let reads = 0;
  const source = {
    ...f.source,
    async read(...args: Parameters<typeof f.source.read>) {
      reads++;
      return f.source.read(...args);
    },
  };

  const admissionFailure = new Error('Admission denied');
  const admissionGate = holdBulk(f.search);
  const admission = observe(
    indexer(
      t,
      async (_partition, _envelopes, apply) => {
        void apply();
        throw admissionFailure;
      },
      admissionGate.transport,
      source,
    ).run(t.partition),
  );
  await admissionGate.entered;
  await Promise.resolve();
  expect(admission.state.settled).toBe(false);
  expect(await checkpoint(t)).toBe(0n);
  admissionGate.release();
  const denied = await admission.outcome;
  expect(denied.ok).toBe(false);
  if (!denied.ok) expect(denied.error).toBe(admissionFailure);
  expect(reads).toBe(1);
  expect(await checkpoint(t)).toBe(0n);

  const duplicateGate = holdBulk(f.search);
  let duplicateFailure: unknown;
  const duplicate = observe(
    indexer(
      t,
      async (_partition, _envelopes, apply) => {
        void apply();
        try {
          apply();
        } catch (error) {
          duplicateFailure = error;
          throw error;
        }
      },
      duplicateGate.transport,
      source,
    ).run(t.partition),
  );
  await duplicateGate.entered;
  await Promise.resolve();
  expect(duplicate.state.settled).toBe(false);
  expect(await checkpoint(t)).toBe(0n);
  duplicateGate.release();
  const duplicated = await duplicate.outcome;
  expect(duplicated.ok).toBe(false);
  if (!duplicated.ok) expect(duplicated.error).toBe(duplicateFailure);
  expect(reads).toBe(2);
  expect(await checkpoint(t)).toBe(0n);

  const applyFailure = new Error('Source read failed');
  const unhandled: unknown[] = [];
  const onUnhandled = (reason: unknown) => unhandled.push(reason);
  process.on('unhandledRejection', onUnhandled);
  try {
    const failingSource = {
      ...f.source,
      async read(..._args: Parameters<typeof f.source.read>) {
        reads++;
        throw applyFailure;
      },
    };
    const failedApply = await indexer(
      t,
      async (_partition, _envelopes, apply) => {
        void apply();
      },
      f.search,
      failingSource,
    )
      .run(t.partition)
      .then(
        () => ({ ok: true as const }),
        (error: unknown) => ({ ok: false as const, error }),
      );
    expect(failedApply.ok).toBe(false);
    if (!failedApply.ok) expect(failedApply.error).toBe(applyFailure);

    const guardFailure = new Error('Admission failed');
    const bothFailed = await indexer(
      t,
      async (_partition, _envelopes, apply) => {
        void apply();
        throw guardFailure;
      },
      f.search,
      failingSource,
    )
      .run(t.partition)
      .then(
        () => ({ ok: true as const }),
        (error: unknown) => ({ ok: false as const, error }),
      );
    expect(bothFailed.ok).toBe(false);
    if (!bothFailed.ok) expect(bothFailed.error).toBe(guardFailure);

    await new Promise<void>((resolve) => setTimeout(resolve, 0));
    expect(unhandled).toEqual([]);
    expect(reads).toBe(4);
    expect(await checkpoint(t)).toBe(0n);
  } finally {
    process.off('unhandledRejection', onUnhandled);
  }

  let admissions = 0;
  const result = await indexer(
    t,
    async (_partition, _envelopes, apply) => {
      admissions++;
      await apply();
    },
    f.search,
    source,
  ).run(t.partition);
  expect(result.status).toBe('read');
  expect(admissions).toBe(1);
  expect(reads).toBe(5);
  expect(await checkpoint(t)).toBeGreaterThan(0n);
});

test('live Subject replay batches foreign creator identities and reaches later creates after reclaim', async () => {
  const cast = new Map<number, string>();
  for (let attempt = 0; attempt < 64 && cast.size <= CREDIT_SEARCH_LIMITS.creditsPerPage; attempt++) {
    const { subject } = await f.post('/v1/subjects', {
      type: 'schema:Person',
      labels: { en: `Voice ${attempt}` },
    });
    cast.set(subjectPartition(subject.id), subject.id);
  }
  expect(cast.size).toBe(CREDIT_SEARCH_LIMITS.creditsPerPage + 1);
  const { subject: series } = await f.post('/v1/subjects', {
    type: 'schema:TVSeries',
    labels: { en: 'Series with a distributed cast' },
    statements: {
      'wdt:P725': [...cast.values()].map((id) => ({
        property: { id: 'wdt:P725' },
        value: { type: 'value', content: id },
      })),
    },
  });
  const t = await target(series.id);
  const nativeSource = { ...f.source, creditSearch: createKernelCreditSearchSource(f.pool, f.routeKey) };
  const { id } = t;
  let laterKey: ReturnType<typeof crypto.randomUUID> | undefined;
  for (let attempt = 0; attempt < 100_000; attempt++) {
    const key = crypto.randomUUID();
    if (subjectPartition(subjectTarget(f.routeKey, f.accountId, key).id) === t.partition) {
      laterKey = key;
      break;
    }
  }
  if (!laterKey) throw new Error('Could not select a later create in the same home');
  const relay = (recover: boolean, source = nativeSource, search = f.search) => {
    const options = { ...f.options(t.prefix, search), ...t, source };
    const writer = createSearchWriterGuard({ ...options, ...(recover && { recoverRelayEnrollment: true }) });
    return createSubjectIndexer({ ...options, writer });
  };
  await relay(true).run(t.partition);
  const previous = await checkpoint(t);
  const writerState = async () =>
    (
      await f.admin.query<{
        writer_token: string | null;
        writer_position: string;
        visible_transaction_id: string;
        dispatch_state: string;
      }>(
        `SELECT writer_token, writer_position, visible_transaction_id, dispatch_state FROM search.identity_writer
       WHERE partition_no=$1 AND physical_target=$2 AND original_id=$3`,
        [t.partition, t.index, id],
      )
    ).rows[0]!;
  const receipt = (await writerState()).visible_transaction_id;
  expect(receipt).toBeString();
  await runCommand(f.pool, { maintenance: true, partition: t.partition }, async () => ({
    value: null,
    events: [{ type: 'com.rezics.subject.created.v1', subject: id, data: { id } }],
  }));
  const entered = Promise.withResolvers<void>();
  const release = Promise.withResolvers<void>();
  const old = observe(
    relay(false, {
      ...nativeSource,
      async read(...args) {
        entered.resolve();
        await release.promise;
        return f.source.read(...args);
      },
    }).run(t.partition),
  );
  const ageEnrollment = async (position: string) => {
    // Age only the clock in the disposable check database. All writer transitions use native commands.
    const aged = await f.admin.query(
      `UPDATE core.outbox SET recorded_at=statement_timestamp() - interval '1 minute'
       WHERE partition_no=$1 AND position=$2 AND event_seq=0 AND type='com.rezics.search.identity_writer.changed.v1'`,
      [t.partition, position],
    );
    expect(aged.rowCount).toBe(1);
  };
  const bulk = holdBulk(f.search);
  let replay: ReturnType<typeof observe> | undefined;
  try {
    await Promise.race([
      entered.promise,
      old.outcome.then(() => {
        throw new Error('Writer did not reach Source');
      }),
    ]);
    const enrolled = await writerState();
    expect(enrolled.dispatch_state).toBe('enrolled');
    const { subject: later } = await f.post(
      '/v1/subjects',
      { type: 'schema:Book', labels: { en: 'Later book' } },
      laterKey,
    );
    expect(subjectPartition(later.id)).toBe(t.partition);
    const {
      rows: [event],
    } = await f.admin.query<{ position: string }>(
      `SELECT position FROM core.outbox WHERE partition_no=$1 AND subject=$2 AND type='com.rezics.subject.created.v1'`,
      [t.partition, later.id],
    );
    await expect(relay(true).run(t.partition)).rejects.toThrow('Search writer is enrolled');
    await ageEnrollment(enrolled.writer_position);
    await expect(relay(false).run(t.partition)).rejects.toThrow('Search writer is enrolled');
    expect(await checkpoint(t)).toBe(previous);

    const identityBatchSizes: number[] = [];
    const creatorHomeBatchSizes: number[] = [];
    replay = observe(
      withQueryAccounting(
        {
          connection: (dispatch) => dispatch(),
          query(sql, operands, dispatch) {
            if (sql.includes('semantic.identity_epoch_mapping_sources'))
              identityBatchSizes.push((operands[0] as string[]).length);
            if (sql.includes('WHERE partition_no = ANY($1::integer[])'))
              creatorHomeBatchSizes.push(String(operands[0]).split(',').length);
            return dispatch();
          },
        },
        () => relay(true, nativeSource, bulk.transport).run(t.partition),
      ),
    );
    await Promise.race([
      bulk.entered,
      replay.outcome.then(() => {
        throw new Error('Replay did not reach bulk');
      }),
    ]);
    const replacement = await writerState();
    // Project both selected pages and revalidate their whole dependency window.
    expect(identityBatchSizes).toEqual([CREDIT_SEARCH_LIMITS.creditsPerPage, 1, cast.size]);
    // Each phase checks the creator header homes and the name homes in bounded batches.
    expect(creatorHomeBatchSizes).toEqual([
      CREDIT_SEARCH_LIMITS.creditsPerPage,
      CREDIT_SEARCH_LIMITS.creditsPerPage,
      1,
      1,
      cast.size,
      cast.size,
    ]);
    expect(replacement.dispatch_state).toBe('dispatched');
    expect(replacement.writer_token).not.toBe(enrolled.writer_token);
    expect(replacement.visible_transaction_id).toBe(receipt);
    release.resolve();
    const oldResult = await old.outcome;
    expect(oldResult).toEqual({
      ok: false,
      error: expect.objectContaining({ message: 'Search writer was revoked before dispatch' }),
    });
    await ageEnrollment(replacement.writer_position);
    const dispatched = await ordinaryRelayWriter(t);
    const sibling = await ordinaryRelayWriter({ ...t, id: later.id });
    expect(sibling).toMatchObject({
      writer_position: replacement.writer_position,
      writer_token: replacement.writer_token,
      dispatch_state: 'dispatched',
      source_position: null,
      visible_transaction_id: null,
    });
    // One exact index retry may become visible before the retained bulk returns.
    // Its sibling remains under the original custody and still blocks the checkpoint.
    const retries: string[] = [];
    await expect(
      relay(true, nativeSource, {
        ...f.search,
        async bulk<T>(...args: Parameters<typeof f.search.bulk>) {
          expect(await writerState()).toEqual(replacement);
          expect(args[0]).toHaveLength(2);
          const { index } = args[0][0] as { index: { _id: string; version: number } };
          expect(index._id).toBe(id);
          expect(String(index.version)).toBe(dispatched!.relay_intent!.split(':')[0]!);
          retries.push(String(index.version));
          return f.search.bulk<T>(...args);
        },
      }).run(t.partition),
    ).rejects.toThrow('Search relay original dispatch is not visible');
    expect(retries).toHaveLength(1);
    const confirmed = await ordinaryRelayWriter(t);
    expect(confirmed).toMatchObject({
      dispatch_state: 'settled',
      writer_token: null,
      writer_position: replacement.writer_position,
      writer_transaction_id: dispatched!.writer_transaction_id,
      source_position: retries[0]!,
      visible_transaction_id: expect.any(String),
    });
    expect(confirmed!.visible_transaction_id).not.toBe(receipt);
    expect(confirmed!.visible_transaction_id).toBe(confirmed!.settled_transaction_id);
    expect(await ordinaryRelayWriter({ ...t, id: later.id })).toEqual(sibling);
    expect(await checkpoint(t)).toBe(previous);
    bulk.release();
    const outcome = await replay.outcome;
    if (!outcome.ok) {
      // A concurrent exact-index retry may already have applied one of the held bulk's items.
      // Settle that original visible batch before the relay may advance its checkpoint.
      expect(outcome.error).toMatchObject({ name: 'IndexWriteError' });
      expect(await checkpoint(t)).toBe(previous);
      await relay(true).run(t.partition);
    }
    if (outcome.ok) expect(await checkpoint(t)).toBe(BigInt(event!.position));
    else expect(await checkpoint(t)).toBeGreaterThanOrEqual(BigInt(event!.position));
    const hits = await f.search.request<{ hits: { hits: { _id: string; _source: CreditSearchFields }[] } }>(
      'POST',
      `/${t.index}/_search`,
      { query: { ids: { values: [id, later.id] } } },
    );
    expect(hits.body.hits.hits.map(({ _id }) => _id).sort()).toEqual([id, later.id].sort());
    const indexed = hits.body.hits.hits.find(({ _id }) => _id === id)!._source;
    expect(indexed.credit_search_complete).toBe(true);
    expect(indexed.credited_names.map(({ targetId }) => targetId).sort()).toEqual([...cast.values()].sort());
  } finally {
    release.resolve();
    bulk.release();
    await old.outcome;
    await replay?.outcome;
  }
}, 30_000);

test('original Subject relay cancels a committed dispatch when its COMMIT response is lost before bulk', async () => {
  const t = await target();
  let bulkCalls = 0;
  const options = {
    ...f.options(t.prefix, {
      ...f.search,
      async bulk<T>(...args: Parameters<typeof f.search.bulk>) {
        bulkCalls++;
        return f.search.bulk<T>(...args);
      },
    }),
    ...t,
  };
  const relay = createSubjectIndexer({
    ...options,
    writer: createSearchWriterGuard({ ...options, recoverRelayEnrollment: true }),
  });
  const row = async () =>
    (
      await f.admin.query(
        `SELECT writer_token, dispatch_state, source_position, visible_transaction_id, visible_position,
                relay_intent, relay_receipt
         FROM search.identity_writer WHERE partition_no=$1 AND physical_target=$2 AND original_id=$3`,
        [t.partition, t.index, t.id],
      )
    ).rows[0]!;
  await relay.run(t.partition);
  const { source_position, visible_transaction_id, visible_position } = await row();
  const previous = await checkpoint(t);
  await runCommand(f.pool, { maintenance: true, partition: t.partition }, async () => ({
    value: null,
    events: [{ type: 'com.rezics.subject.created.v1', subject: t.id, data: { id: t.id } }],
  }));
  const before = bulkCalls;
  let marking = false;
  let committed: Awaited<ReturnType<typeof row>> | undefined;
  const lost = new Error('Injected lost COMMIT response before transport');
  const attempt = await observe(
    withQueryAccounting(
      {
        connection: (dispatch) => dispatch(),
        async query(sql, _operands, dispatch) {
          const result = await dispatch();
          if (sql.includes("SET dispatch_state='dispatched',relay_intent=input.intent")) marking = true;
          if (marking && !committed && sql === 'COMMIT') {
            committed = await row();
            throw lost;
          }
          return result;
        },
      },
      () => relay.run(t.partition),
    ),
  ).outcome;
  expect(committed).toMatchObject({
    dispatch_state: 'dispatched',
    writer_token: expect.any(String),
    relay_intent: expect.any(String),
    relay_receipt: null,
  });
  expect(bulkCalls).toBe(before);
  expect(await checkpoint(t)).toBe(previous);
  expect(await row()).toEqual({
    writer_token: null,
    dispatch_state: 'cancelled',
    source_position,
    visible_transaction_id,
    visible_position,
    relay_intent: null,
    relay_receipt: null,
  });
  expect(attempt).toEqual({
    ok: false,
    error: expect.objectContaining({ name: 'CommandCommitUncertainError', cause: lost }),
  });
  await relay.run(t.partition);
  expect(bulkCalls).toBe(before + 1);
  expect((await row()).dispatch_state).toBe('settled');
  expect(await checkpoint(t)).toBeGreaterThan(previous);
}, 30_000);

test('native Subject settlement coalesces its exact normalized rank and preserves newer tombstones', async () => {
  const t = await target();
  const writer = createSearchWriterGuard({ ...f.options(t.prefix, f.search), ...t });
  await writer.write(t.partition, [t.id], 0n);
  expect(
    (await f.admin.query('SELECT 1 FROM search.type_collection_rank_dirty WHERE physical_target=$1', [t.index]))
      .rowCount,
  ).toBe(0);
  const dirty = await admitTypeCollectionRank(t);
  await writer.write(t.partition, [t.id], 0n);
  const { body } = await f.search.request<{ _version: number; _source: SubjectDocument }>(
    'GET',
    `/${t.index}/_doc/${t.id}`,
  );
  const version = BigInt(body._version);
  const expectedRank = {
    subjectType: body._source.type,
    nameKey: scopeOrderedNameKey(body._source.name_sort).toString('hex'),
    countKey: -(body._source.public_collection_count ?? 0) || 0,
    securityRevision: body._source.security_revision,
  };
  expect(await dirty()).toEqual({ source_position: String(version), rank: expectedRank });
  const uuid = await discoveryIndexUuid(f.search, t.index);
  const {
    rows: [owner],
  } = await f.admin.query<{ epoch: number }>('SELECT epoch FROM core.partition WHERE partition_no=$1', [t.partition]);
  const apply = (epoch: number, source: bigint, del: boolean) =>
    runCommand(f.pool, { maintenance: true, partition: t.partition }, async (tx) => {
      await retainTypeCollectionRankActions(tx, t.index, uuid, epoch, [
        del
          ? { op: 'delete', id: t.id, version: source }
          : { op: 'index', id: t.id, version: source, document: body._source },
      ]);
      return { value: null, events: searchIdentityWriterChanged() };
    });
  await apply(owner!.epoch, version + 1n, true);
  await apply(owner!.epoch, version + 1n, false);
  await apply(owner!.epoch, version, false);
  expect(await dirty()).toEqual({ source_position: String(version + 1n), rank: null });
  await apply(owner!.epoch + 1, 1n, false);
  expect(await dirty()).toEqual({ source_position: '1', rank: expectedRank });
}, 60_000);

test('a lost native repair response retains its rank only on exact visible recovery', async () => {
  const t = await target();
  const dirty = await admitTypeCollectionRank(t);
  const locator = crypto.randomUUID();
  const deadline = { deadline: Date.now() + 60_000 };
  const writer = (engine = f.search) => createSearchWriterGuard({ ...f.options(t.prefix, engine), ...t });
  const lost = new Error('Lost successful repair response');
  await expect(
    writer({
      ...f.search,
      async bulk(...args) {
        await f.search.bulk(...args);
        throw lost;
      },
    }).repair(t.id, 0n, locator, deadline),
  ).rejects.toThrow(lost.message);
  expect(await dirty()).toBeUndefined();
  const settled = await writer().repair(t.id, 0n, locator, deadline);
  expect(settled.native).toMatchObject({ evidence: { kind: 'recovered' } });
  expect(await dirty()).toMatchObject({
    source_position: String(settled.action.version),
    rank: { subjectType: 'schema:Book' },
  });
}, 60_000);

test('build admission while a native settlement holds an older snapshot retains the visible Subject', async () => {
  const t = await target();
  const uuid = await discoveryIndexUuid(f.search, t.index);
  const held = Promise.withResolvers<void>();
  const release = Promise.withResolvers<void>();
  const writer = createSearchWriterGuard({ ...f.options(t.prefix, f.search), ...t });
  let attempts = 0;
  const writing = withQueryAccounting(
    {
      connection: (dispatch) => dispatch(),
      async query(sql, _operands, dispatch) {
        const result = await dispatch();
        if (sql.includes('/* search:identity-writer:settle */') && ++attempts === 1) {
          held.resolve();
          await release.promise;
        }
        return result;
      },
    },
    () => writer.write(t.partition, [t.id], 0n),
  );
  try {
    await Promise.race([
      held.promise,
      writing.then(() => {
        throw new Error('Writer skipped its native settlement');
      }),
    ]);
    const registrar = await f.admin.connect();
    try {
      await registrar.query('BEGIN');
      await registrar.query(lockPublicationFence, [t.index]);
      await admitTestRankBuild(registrar, t.index, uuid);
      await advanceWriterPublicationAdmission(registrar, t.index);
      await registrar.query('COMMIT');
    } catch (error) {
      await registrar.query('ROLLBACK');
      throw error;
    } finally {
      registrar.release();
    }
  } finally {
    release.resolve();
    await writing;
  }
  expect(attempts).toBeGreaterThan(1);
  const rank = await f.admin.query(
    `SELECT d.rank->>'subjectType' AS kind FROM search.type_collection_rank_dirty d JOIN search.identity_writer w
       ON (w.partition_no,w.physical_target,w.incarnation,w.original_id,w.source_position)=
          (d.partition_no,d.physical_target,d.incarnation,d.subject,d.source_position)
     WHERE (d.partition_no,d.physical_target,d.incarnation,d.subject)=($1,$2,$3,$4)`,
    [t.partition, t.index, uuid, t.id],
  );
  expect(rank.rows).toEqual([{ kind: 'schema:Book' }]);
}, 60_000);

test.each(['intent', 'legacy', 'mismatch'])(
  'dispatched Subject relay recovers a lost response with %s evidence',
  async (mode) => {
    const t = await target();
    const dirty = await admitTypeCollectionRank(t);
    const relay = (search = f.search) => {
      const options = { ...f.options(t.prefix, search), ...t };
      return createSubjectIndexer({
        ...options,
        writer: createSearchWriterGuard({ ...options, recoverRelayEnrollment: true }),
      });
    };
    await relay().run(t.partition);
    const previous = await checkpoint(t);
    await runCommand(f.pool, { maintenance: true, partition: t.partition }, async () => ({
      value: null,
      events: [{ type: 'com.rezics.subject.created.v1', subject: t.id, data: { id: t.id } }],
    }));
    const row = async () =>
      (
        await f.admin.query(
          `SELECT writer_token, writer_position, writer_transaction_id, dispatch_state, source_position, visible_position,
              repair_action, repair_receipt, relay_receipt, relay_intent
       FROM search.identity_writer WHERE partition_no=$1 AND physical_target=$2 AND original_id=$3`,
          [t.partition, t.index, t.id],
        )
      ).rows[0]!;
    const lastVisible = await row();
    expect(await dirty()).toMatchObject({
      source_position: lastVisible.source_position,
      rank: { subjectType: 'schema:Book' },
    });
    const entered = Promise.withResolvers<void>();
    const release = Promise.withResolvers<void>();
    const lost = new Error('Injected response loss after real refresh-visible bulk');
    let returnedVersion: number | undefined;
    const running = observe(
      relay({
        ...f.search,
        async bulk<T>(lines: readonly unknown[], options?: Parameters<typeof f.search.bulk>[1]): Promise<T> {
          entered.resolve();
          await release.promise;
          const result = await f.search.bulk<{ errors: boolean; items: Array<{ index: { _version: number } }> }>(
            mode === 'mismatch' ? [lines[0], { ...(lines[1] as object), public_collection_count: 77 }] : lines,
            options,
          );
          expect(result.errors).toBe(false);
          returnedVersion = result.items[0]!.index._version;
          throw lost;
        },
      }).run(t.partition),
    );
    let dispatched: Awaited<ReturnType<typeof row>>;
    try {
      await Promise.race([
        entered.promise,
        running.outcome.then((outcome) => {
          throw new Error('Relay failed before native dispatch', { cause: outcome });
        }),
      ]);
      if (mode === 'legacy') {
        await f.admin.query(
          `UPDATE search.identity_writer SET relay_intent=NULL
         WHERE partition_no=$1 AND physical_target=$2 AND original_id=$3`,
          [t.partition, t.index, t.id],
        );
      }
      dispatched = await row();
      expect(dispatched.dispatch_state).toBe('dispatched');
      expect(dispatched.writer_token).toBeString();
      expect(dispatched.visible_position).toBe(lastVisible.visible_position);
      expect(dispatched.repair_action).toBeNull();
      expect(dispatched.repair_receipt).toBeNull();
      expect(dispatched.relay_receipt).toBeNull();
      if (mode !== 'legacy') expect(dispatched.relay_intent).toStartWith(`${dispatched.writer_position}:`);
      // A digest-bearing retry may itself submit the original while this bulk is held.
      // Only a legacy attempt lacks the retained digest required for that replay.
      if (mode === 'legacy')
        await expect(relay().run(t.partition)).rejects.toThrow('Search relay original dispatch is not visible');
      expect(await row()).toEqual(dispatched);
      expect(await checkpoint(t)).toBe(previous);
    } finally {
      release.resolve();
      await running.outcome;
    }
    expect(await running.outcome).toEqual({ ok: false, error: lost });
    if (returnedVersion === undefined) throw new Error('OpenSearch did not return the applied version');
    expect(returnedVersion).toBeGreaterThan(Number(dispatched.source_position));
    const { body } = await f.search.request<{ hits: { hits: Array<{ _version: number }> } }>(
      'POST',
      `/${t.index}/_search`,
      {
        version: true,
        query: { ids: { values: [t.id] } },
      },
    );
    expect(body.hits.hits.map((hit) => hit._version)).toEqual([returnedVersion]);
    let probes = 0;
    let realtimeLookups = 0;
    let writes = 0;
    const retry = relay({
      ...f.search,
      async request<T>(...args: Parameters<typeof f.search.request>) {
        if (args[1] === `/${t.index}/_search`) probes++;
        if (args[1] === `/${t.index}/_doc/${t.id}`) realtimeLookups++;
        return f.search.request<T>(...args);
      },
      async bulk<T>(...args: Parameters<typeof f.search.bulk>) {
        writes++;
        const next = await row();
        expect(next.writer_token).not.toBe(dispatched.writer_token);
        expect(next.source_position).toBe(String(returnedVersion));
        expect(await dirty()).toMatchObject({
          source_position: String(returnedVersion),
          rank: { subjectType: 'schema:Book' },
        });
        expect(BigInt(next.visible_position)).toBeGreaterThan(BigInt(dispatched.visible_position));
        expect(next.relay_receipt).toBeNull();
        expect(await checkpoint(t)).toBe(previous);
        return f.search.bulk<T>(...args);
      },
    });
    if (mode === 'mismatch') {
      await expect(retry.run(t.partition)).rejects.toThrow('Search relay visible winner conflicts');
      expect(probes).toBe(1);
      expect(realtimeLookups).toBe(0);
      expect(writes).toBe(0);
      expect(await row()).toEqual(dispatched);
      expect(await checkpoint(t)).toBe(previous);
      return;
    }
    await retry.run(t.partition);
    expect(probes).toBe(1);
    expect(writes).toBe(1);
    expect(await row()).toMatchObject({
      writer_token: null,
      dispatch_state: 'settled',
      relay_intent: null,
      relay_receipt: null,
    });
    expect(await checkpoint(t)).toBeGreaterThan(previous);
    const settled = await row();
    await retry.run(t.partition);
    expect(await row()).toEqual(settled);
    expect(probes).toBe(1);
    expect(writes).toBe(1);
  },
  60_000,
);

// Creation keys reserve a route. Each HTTP attempt allocates a new UUID.
async function postBook(key: string, title: string) {
  const { route } = subjectTarget(f.routeKey, f.accountId, key);
  const { subject } = await f.post('/v1/subjects', { type: 'schema:Book', labels: { en: title } }, key);
  expect(routeOf(subject.id)).toBe(route);
  return subject;
}

async function sameHomeBookTarget() {
  const firstKey = crypto.randomUUID();
  const t = await target(subjectTarget(f.routeKey, f.accountId, firstKey).id);
  for (let attempt = 0; attempt < 100_000; attempt++) {
    const secondKey = crypto.randomUUID();
    if (subjectTarget(f.routeKey, f.accountId, secondKey).route >>> 4 !== t.partition) continue;
    const createPair = async () => {
      const first = await postBook(firstKey, 'First new Book');
      const second = await postBook(secondKey, 'Second new Book');
      expect(first.id).not.toBe(second.id);
      return first.id < second.id ? ([first, second] as const) : ([second, first] as const);
    };
    return { t, firstKey, secondKey, createPair };
  }
  throw new Error('Could not select two Books in one home');
}

function recoverableSubjectRelay(t: Awaited<ReturnType<typeof target>>, search = f.search, retainRelayReady?: true) {
  const options = { ...f.options(t.prefix, search), ...t };
  return createSubjectIndexer({
    ...options,
    writer: createSearchWriterGuard({
      ...options,
      recoverRelayEnrollment: true,
      ...(retainRelayReady && { retainRelayReady }),
    }),
  });
}

test('two distinct creations behind a receipt each retain native custody and an independent checkpoint', async () => {
  const { t, firstKey, secondKey } = await sameHomeBookTarget();
  const options = {
    ...f.options(t.prefix),
    ...t,
    source: createRatedSubjectSource(f.pool, f.routeKey, createKernelCreditSearchSource(f.pool, f.routeKey)).source,
  };
  const relay = createSubjectIndexer({
    ...options,
    writer: createSearchWriterGuard({ ...options, recoverRelayEnrollment: true }),
  });
  expect((await relay.run(t.partition)).status).toBe('read');
  const notice = await runCommand(f.pool, { maintenance: true, partition: t.partition }, async () => ({
    value: null,
    events: searchIdentityWriterChanged(),
  }));
  const first = await postBook(firstKey, 'Earlier original');
  const second = await postBook(secondKey, 'Later original');
  const grant = () => withScheduledRelay(f.pool, () => relay.run(t.partition), t.consumer);
  const settled = async () =>
    (
      await f.admin.query(
        `SELECT w.original_id, w.reservation_position::text, w.dispatch_state,
            w.visible_position IS NOT NULL AS visible,
            e.id=w.reservation_origin AS matches
       FROM search.identity_writer w
       LEFT JOIN core.outbox e ON (e.partition_no,e.position,e.event_seq)=(w.partition_no,w.reservation_position,0)
       WHERE w.partition_no=$1 AND w.physical_target=$2 AND w.original_id=ANY($3::uuid[])
       ORDER BY w.reservation_position`,
        [t.partition, t.index, [first.id, second.id]],
      )
    ).rows;
  const row = (id: string, position: bigint) => ({
    original_id: id,
    reservation_position: String(position),
    dispatch_state: 'settled',
    visible: true,
    matches: true,
  });
  expect(await grant()).toMatchObject({ status: 'read', position: notice.position });
  expect(await settled()).toEqual([]);
  const a = notice.position + 1n;
  const b = a + 1n;
  expect(await grant()).toMatchObject({ status: 'read', position: a });
  expect(await checkpoint(t)).toBe(a);
  expect(await settled()).toEqual([row(first.id, a)]);
  await expect(f.search.request('GET', '/' + t.index + '/_doc/' + second.id)).rejects.toMatchObject({ status: 404 });
  expect((await grant()).status).toBe('read');
  expect(await checkpoint(t)).toBeGreaterThanOrEqual(b);
  expect(await settled()).toEqual([row(first.id, a), row(second.id, b)]);
  for (const id of [first.id, second.id])
    expect((await f.search.request('GET', '/' + t.index + '/_doc/' + id)).body).toMatchObject({ found: true, _id: id });
}, 60_000);

type UnsentSubject = 'qualified 429' | 'interrupted before ready claim';

test.each(['qualified 429', 'interrupted before ready claim'] as const)(
  'ordinary Subject replaces a known-not-sent index action after a durable terms revision (%s)',
  verifyUnsentTermsRevision,
  60_000,
);

async function verifyUnsentTermsRevision(reason: UnsentSubject) {
  const retainRelayReady = reason === 'interrupted before ready claim' ? true : undefined;
  const key = crypto.randomUUID();
  const t = await target(subjectTarget(f.routeKey, f.accountId, key).id);
  const { incarnation, writeAlias } = await readSearchWriterPhysicalTarget(f.search, t.index);
  const baseline = recoverableSubjectRelay(t);
  let warmed = await baseline.run(t.partition);
  while (warmed.status === 'read' && warmed.envelopes > 0) warmed = await baseline.run(t.partition);
  expect(warmed.status).toBe('read');
  const previous = await checkpoint(t);
  const title = 'Original indexed terms';
  t.id = (await postBook(key, title)).id;
  const writer = async () =>
    (
      await f.admin.query<{
        incarnation: string;
        owner_epoch: number;
        writer_token: string | null;
        writer_transaction_id: string;
        writer_position: string;
        dispatch_state: string;
        relay_intent: string | null;
        relay_receipt: string | null;
        relay_rejected_action: string | null;
        source_position: string | null;
        visible_transaction_id: string | null;
        settled_transaction_id: string | null;
        settled_position: string | null;
      }>(
        `SELECT incarnation,owner_epoch,writer_token,writer_transaction_id,writer_position::text,dispatch_state,
                relay_intent,relay_receipt,relay_rejected_action,source_position::text,
                visible_transaction_id,settled_transaction_id,settled_position::text
         FROM search.identity_writer WHERE (partition_no,physical_target,original_id)=($1,$2,$3)`,
        [t.partition, t.index, t.id],
      )
    ).rows[0]!;
  const rejected = new OpenSearchError(429, {
    error: {
      type: 'circuit_breaking_exception',
      reason: '[in_flight_requests] Data too large, data for [<http_request>]',
    },
  });
  const interrupted = new Error('Injected interruption after durable Subject ready commit');
  const interruptedReady: { row?: Awaited<ReturnType<typeof writer>> } = {};
  const originalWire: (readonly unknown[])[] = [];
  await expect(
    recoverableSubjectRelay(
      t,
      {
        ...f.search,
        async request<T>(...args: Parameters<typeof f.search.request>) {
          const [method, path, , options] = args;
          if (
            retainRelayReady &&
            method === 'GET' &&
            path === '/' + t.index &&
            options?.query?.filter_path === '*.settings.index.uuid,*.aliases,error,status'
          ) {
            const row = await writer();
            if (row?.relay_rejected_action && JSON.parse(row.relay_rejected_action).rejected === 'ready_to_send') {
              interruptedReady.row = row;
              throw interrupted;
            }
          }
          return f.search.request<T>(...args);
        },
        async bulk(lines) {
          originalWire.push(lines);
          throw rejected;
        },
      },
      retainRelayReady,
    ).run(t.partition),
  ).rejects.toBe(retainRelayReady ? interrupted : rejected);
  const originalWriter = await writer();
  expect(originalWriter).toMatchObject({
    incarnation,
    dispatch_state: 'dispatched',
    writer_token: expect.any(String),
    relay_receipt: null,
    relay_rejected_action: expect.any(String),
    source_position: null,
    visible_transaction_id: null,
    settled_transaction_id: null,
    settled_position: null,
  });
  if (retainRelayReady) {
    if (!interruptedReady.row) throw new Error('The allocation check did not see the committed Subject ready action');
    expect(originalWriter).toEqual(interruptedReady.row);
  } else {
    expect(JSON.parse(originalWriter.relay_rejected_action!)).toMatchObject({
      rejected: 'http_request',
      proof: 'initial_index_not_sent',
    });
  }
  const original = (retainRelayReady ? decodeSubjectRelayReady : decodeRejectedSubjectRelay)(
    originalWriter.relay_rejected_action!,
  );
  expect(original).toMatchObject({ op: 'index', id: t.id, document: { id: t.id, names: [title] } });
  expect(originalWire).toEqual(retainRelayReady ? [] : [bulkLines(writeAlias, [original])]);
  expect(originalWriter.relay_intent).toBe(subjectRelayIntent(original));
  const documentPath = '/' + t.index + '/_doc/' + t.id;
  await expect(f.search.request('GET', documentPath)).rejects.toMatchObject({ status: 404 });
  expect(await checkpoint(t)).toBe(previous);

  const revisedTitle = 'Revised indexed terms';
  const proposal = { route: 0, id: GLOBAL_CONTEXT };
  const access = await createRealAccess(f.admin, { editor: f.accountId }, ['statement:propose', 'subject:read'], {
    registered: ['editor'],
  });
  const kernel = createKernel({
    pool: f.pool,
    routeKey: f.routeKey,
    access: access.access,
    writeRate: access.writeRate,
    receiptKeys: testReceiptKeys(),
  });
  await access.grant(proposal, 'editor', 'statement:propose');
  try {
    const revised = await kernel.handle(
      new Request(`http://kernel.test/v1/subjects/${t.id}/terms`, {
        method: 'PATCH',
        headers: {
          authorization: `Bearer ${access.bearer('editor')}`,
          'content-type': 'application/json',
          'idempotency-key': JSON.stringify(crypto.randomUUID()),
          'if-match': '"1"',
        },
        body: JSON.stringify({ labels: { en: revisedTitle } }),
      }),
    );
    const body: unknown = await revised.json();
    expect(revised.status, JSON.stringify(body)).toBe(200);
    expect(body).toEqual({ subject: t.id, revision: 2 });
  } finally {
    await access.revoke(proposal, 'editor', 'statement:propose');
  }
  const { rows: revisions } = await f.admin.query<{ position: string; epoch: number }>(
    `SELECT position::text,epoch FROM core.outbox WHERE partition_no=$1 AND subject=$2
       AND type='com.rezics.subject.revised.v1' AND data=$3::jsonb`,
    [t.partition, t.id, JSON.stringify({ id: t.id, revision: 2, kind: 'terms' })],
  );
  expect(revisions).toHaveLength(1);
  const revision = BigInt(revisions[0]!.position);
  expect(revisions[0]!.epoch).toBe(originalWriter.owner_epoch);
  expect(revision).toBeGreaterThan(original.version);
  expect(await writer()).toEqual(originalWriter);
  expect(await checkpoint(t)).toBe(previous);

  const dispatch: {
    sent?: { writer: Awaited<ReturnType<typeof writer>>; version: bigint; document: SubjectDocument };
  } = {};
  const searchPath = '/' + t.index + '/_search';
  const proofPaths = new Set([searchPath, '/' + t.index + '/_mget', documentPath]);
  const proofReads: string[] = [];
  const recovery = {
    ...f.search,
    async request<T>(...args: Parameters<typeof f.search.request>) {
      if (proofPaths.has(args[1])) proofReads.push(args[1]);
      return f.search.request<T>(...args);
    },
    async bulk<T>(lines: readonly unknown[], options?: Parameters<typeof f.search.bulk>[1]) {
      expect(dispatch.sent).toBeUndefined();
      expect(lines).toHaveLength(2);
      const { version } = (lines[0] as { index: { version: number } }).index;
      const freshVersion = BigInt(version);
      const document = lines[1] as SubjectDocument;
      expect(lines[0]).toEqual({ index: { _index: writeAlias, _id: t.id, version, version_type: 'external' } });
      expect(document).toMatchObject({ id: t.id, names: [revisedTitle] });
      expect(freshVersion).toBeGreaterThan(original.version);
      expect(freshVersion).toBeGreaterThanOrEqual(revision);
      expect(options?.query?.refresh).toBe('wait_for');
      const freshWriter = await writer();
      expect(freshWriter).toMatchObject({
        incarnation,
        owner_epoch: originalWriter.owner_epoch,
        dispatch_state: 'dispatched',
        writer_token: expect.any(String),
        relay_intent: subjectRelayIntent({ op: 'index', id: t.id, version: freshVersion, document }),
        relay_receipt: null,
        relay_rejected_action: null,
        source_position: null,
        visible_transaction_id: null,
        settled_transaction_id: expect.any(String),
        settled_position: expect.any(String),
      });
      expect(freshWriter.writer_token).not.toBe(originalWriter.writer_token);
      expect(freshWriter.writer_transaction_id).not.toBe(originalWriter.writer_transaction_id);
      expect(freshWriter.settled_transaction_id).not.toBe(originalWriter.writer_transaction_id);
      expect(freshWriter.settled_transaction_id).not.toBe(freshWriter.writer_transaction_id);
      const cancellation = BigInt(freshWriter.settled_position!);
      expect(cancellation).toBeGreaterThan(revision);
      expect(cancellation).toBeLessThan(BigInt(freshWriter.writer_position));
      expect(await checkpoint(t)).toBe(previous);
      dispatch.sent = { writer: freshWriter, version: freshVersion, document };
      return f.search.bulk<T>(lines, options);
    },
  };
  const result = await recoverableSubjectRelay(t, recovery, retainRelayReady).run(t.partition);
  expect(proofReads).toEqual([]);
  if (!dispatch.sent || result.status !== 'read')
    throw new Error('The ordinary relay did not dispatch and checkpoint the revised Book');
  const { writer: freshWriter, version: freshVersion, document } = dispatch.sent;
  const settled = await writer();
  expect(settled).toMatchObject({
    dispatch_state: 'settled',
    writer_token: null,
    writer_transaction_id: freshWriter.writer_transaction_id,
    relay_intent: null,
    relay_receipt: null,
    relay_rejected_action: null,
    source_position: String(freshVersion),
    visible_transaction_id: expect.any(String),
  });
  expect(settled.visible_transaction_id).toBe(settled.settled_transaction_id);
  expect(settled.visible_transaction_id).not.toBe(freshWriter.settled_transaction_id);
  expect(result.position).toBeGreaterThanOrEqual(revision);
  expect(await checkpoint(t)).toBe(result.position);
  const { body } = await f.search.request<{ hits: { hits: unknown[] } }>(
    'POST',
    searchPath,
    { version: true, query: { ids: { values: [t.id] } } },
    { query: { allow_partial_search_results: false } },
  );
  assertCompleteSearch(body);
  expect(body.hits.hits).toEqual([
    expect.objectContaining({
      _index: t.index,
      _id: t.id,
      _version: Number(freshVersion),
      _source: document,
    }),
  ]);
}

test('ordinary Subject prepares the listing and native name key concurrently before dispatch', async () => {
  const key = crypto.randomUUID();
  const t = await target(subjectTarget(f.routeKey, f.accountId, key).id);
  const { writeAlias } = await readSearchWriterPhysicalTarget(f.search, t.index);
  const baseline = recoverableSubjectRelay(t);
  let warmed = await baseline.run(t.partition);
  while (warmed.status === 'read' && warmed.envelopes > 0) warmed = await baseline.run(t.partition);
  expect(warmed.status).toBe('read');
  const previous = await checkpoint(t);
  const title = 'Mixed Case Book';
  const count = 4;
  t.id = (await postBook(key, title)).id;

  function readGate() {
    const entered = Promise.withResolvers<void>();
    const release = Promise.withResolvers<void>();
    let returned = false;
    return {
      entered: entered.promise,
      release: release.resolve,
      get returned() {
        return returned;
      },
      async hold() {
        entered.resolve();
        await release.promise;
        returned = true;
      },
    };
  }
  const sourceRead = readGate();
  const listingRead = readGate();
  const nameRead = readGate();
  const writerState = async () =>
    (
      await f.admin.query<{
        dispatch_state: string;
        relay_intent: string | null;
        source_position: string | null;
        visible_transaction_id: string | null;
        settled_transaction_id: string | null;
        settled_position: string | null;
      }>(
        `SELECT dispatch_state,relay_intent,source_position::text,visible_transaction_id,settled_transaction_id,settled_position::text
         FROM search.identity_writer WHERE (partition_no,physical_target,original_id)=($1,$2,$3)`,
        [t.partition, t.index, t.id],
      )
    ).rows[0];
  let sourcePosition: bigint | undefined;
  let sent: SubjectDocument | undefined;
  let bulkCalls = 0;
  const search = {
    ...f.search,
    async request<T>(...args: Parameters<typeof f.search.request>) {
      if (args[0] !== 'POST' || args[1] !== '/' + t.index + '/_analyze') return f.search.request<T>(...args);
      expect(sourceRead.returned).toBe(true);
      expect(args[2]).toEqual({ normalizer: 'name_key', text: [title] });
      const response = await f.search.request<T>(...args);
      expect(response.body).toMatchObject({ tokens: [expect.objectContaining({ token: 'mixed case book' })] });
      await nameRead.hold();
      return response;
    },
    async bulk<T>(lines: readonly unknown[], options?: Parameters<typeof f.search.bulk>[1]) {
      bulkCalls++;
      expect(listingRead.returned && nameRead.returned).toBe(true);
      if (sourcePosition === undefined) throw new Error('Bulk did not have a Source observation');
      expect(lines).toHaveLength(2);
      expect(lines[0]).toEqual({
        index: { _index: writeAlias, _id: t.id, version: Number(sourcePosition), version_type: 'external' },
      });
      const document = lines[1] as SubjectDocument;
      expect(document).toMatchObject({
        id: t.id,
        type: 'schema:Book',
        names: [title],
        name_sort: 'mixed case book',
        public_collection_count: count,
      });
      expect(await writerState()).toMatchObject({
        dispatch_state: 'dispatched',
        relay_intent: subjectRelayIntent({ op: 'index', id: t.id, version: sourcePosition, document }),
      });
      expect(options?.query?.refresh).toBe('wait_for');
      expect(await checkpoint(t)).toBe(previous);
      sent = document;
      return f.search.bulk<T>(lines, options);
    },
  };
  const options = {
    ...f.options(t.prefix, search),
    ...t,
    source: {
      ...f.source,
      async read(...args: Parameters<typeof f.source.read>) {
        const snapshot = await f.source.read(...args);
        expect(snapshot.subjects).toEqual([expect.objectContaining({ id: t.id, visibility: 'visible' })]);
        sourcePosition = snapshot.position;
        await sourceRead.hold();
        return snapshot;
      },
    },
    listing: {
      async read(...args: Parameters<typeof f.listing.read>) {
        expect(sourceRead.returned).toBe(true);
        expect(args).toEqual([t.partition, [t.id]]);
        const counts = await f.listing.read(...args);
        expect(counts).toEqual(new Map([[t.id, count]]));
        await listingRead.hold();
        return counts;
      },
    },
  };
  const relay = createSubjectIndexer({
    ...options,
    writer: createSearchWriterGuard({ ...options, recoverRelayEnrollment: true }),
  });
  const route = routeOf(t.id);
  await f.admin.query(
    `INSERT INTO library.subject_listing (route,subject_id,public_collection_count,revision,updated_at,transaction_id)
     VALUES ($1,$2,$3,1,now(),gen_random_uuid())`,
    [route, t.id, count],
  );
  const run = relay.run(t.partition);
  const prematureExit = run.then(() => {
    throw new Error('The Subject relay completed while preparation reads were held');
  });
  const timedOut = Promise.withResolvers<never>();
  const timer = setTimeout(() => timedOut.reject(new Error('The Subject preparation reads did not overlap')), 20_000);
  try {
    await Promise.race([sourceRead.entered, prematureExit, timedOut.promise]);
    expect(bulkCalls).toBe(0);
    sourceRead.release();
    await Promise.race([Promise.all([listingRead.entered, nameRead.entered]), prematureExit, timedOut.promise]);
    expect(bulkCalls).toBe(0);
    expect(await writerState()).toMatchObject({ dispatch_state: 'enrolled', relay_intent: null });
    expect(await checkpoint(t)).toBe(previous);
    listingRead.release();
    nameRead.release();

    const result = await run;
    if (result.status !== 'read') throw new Error('The Subject relay did not confirm its captured batch');
    expect(bulkCalls).toBe(1);
    expect(result.position).toBeGreaterThan(previous);
    expect(await checkpoint(t)).toBe(result.position);
    const settled = await writerState();
    expect(settled).toMatchObject({
      dispatch_state: 'settled',
      relay_intent: null,
      source_position: String(sourcePosition),
      visible_transaction_id: expect.any(String),
    });
    expect(settled!.settled_transaction_id).toBe(settled!.visible_transaction_id);
    expect(String(result.position)).toBe(settled!.settled_position!);
    expect(await relay.run(t.partition)).toMatchObject({ status: 'read', envelopes: 0, position: result.position });
    const { body } = await f.search.request<{ hits: { hits: unknown[] } }>(
      'POST',
      '/' + t.index + '/_search',
      { version: true, query: { ids: { values: [t.id] } } },
      { query: { allow_partial_search_results: false } },
    );
    assertCompleteSearch(body);
    expect(body.hits.hits).toEqual([
      expect.objectContaining({ _index: t.index, _id: t.id, _version: Number(sourcePosition), _source: sent }),
    ]);
  } finally {
    clearTimeout(timer);
    sourceRead.release();
    listingRead.release();
    nameRead.release();
    await run.catch(() => undefined);
    await f.admin.query('DELETE FROM library.subject_listing WHERE (route,subject_id)=($1,$2)', [route, t.id]);
  }
}, 60_000);

test.each(['publication', 'ordinary'] as const)(
  '%s custody settles a confirmed receipt before retrying a lower Subject rejection',
  verifySubjectReceiptsBeforeRetry,
  60_000,
);

async function verifySubjectReceiptsBeforeRetry(entry: 'publication' | 'ordinary') {
  const { t, createPair } = await sameHomeBookTarget();
  const [low, high] = await createPair();
  const guard = (search = f.search) =>
    createSearchWriterGuard({ ...f.options(t.prefix, search), ...t, recoverRelayEnrollment: true });
  const read = async () =>
    (
      await f.admin.query<{
        original_id: string;
        dispatch_state: string;
        writer_token: string | null;
        relay_receipt: string | null;
        relay_rejected_action: string | null;
        source_position: string | null;
        visible_transaction_id: string | null;
        settled_transaction_id: string | null;
      }>(
        `SELECT original_id,dispatch_state,writer_token,relay_receipt,relay_rejected_action,
              source_position::text,visible_transaction_id,settled_transaction_id
       FROM search.identity_writer WHERE (partition_no,physical_target)=($1,$2)
         AND original_id=ANY($3::uuid[]) ORDER BY original_id`,
        [t.partition, t.index, [low.id, high.id]],
      )
    ).rows;
  const previous = await checkpoint(t);
  const rejected = new OpenSearchError(429, {
    error: {
      type: 'circuit_breaking_exception',
      reason: '[in_flight_requests] Data too large, data for [<http_request>]',
    },
  });
  await expect(
    guard({
      ...f.search,
      async bulk() {
        throw rejected;
      },
    }).write(t.partition, [low.id], 0n),
  ).rejects.toBe(rejected);
  const cut = new Error('Injected stop before native Subject settlement');
  await expect(
    withQueryAccounting(
      {
        connection: (dispatch) => dispatch(),
        async query(sql, _operands, dispatch) {
          if (sql.includes('/* search:identity-writer:settle */')) throw cut;
          return dispatch();
        },
      },
      () => guard().write(t.partition, [high.id], 0n),
    ),
  ).rejects.toBe(cut);

  const [lowBefore, highBefore] = await read();
  expect(lowBefore).toMatchObject({
    original_id: low.id,
    dispatch_state: 'dispatched',
    relay_receipt: null,
    relay_rejected_action: expect.any(String),
  });
  expect(highBefore).toMatchObject({
    original_id: high.id,
    dispatch_state: 'dispatched',
    relay_receipt: expect.any(String),
    relay_rejected_action: null,
  });
  const receipt = JSON.parse(highBefore!.relay_receipt!);
  expect(receipt.bulk.items).toMatchObject([
    { index: { _index: t.index, _id: high.id, _version: Number(receipt.version) } },
  ]);
  expect(await checkpoint(t)).toBe(previous);

  if (entry === 'publication') {
    const recovery = guard({
      ...f.search,
      async bulk() {
        throw new Error('Receipt-only recovery must not submit a bulk');
      },
    });
    expect(await recovery.recoverRelayDispatch?.(t.partition, [low.id, high.id], readContext())).toBe(true);
  } else {
    let retries = 0;
    const recovering = guard({
      ...f.search,
      async bulk(lines) {
        retries++;
        expect(lines).toHaveLength(2);
        expect(lines[0]).toMatchObject({ index: { _id: low.id } });
        const [, confirmed] = await read();
        expect(confirmed).toMatchObject({
          dispatch_state: 'settled',
          writer_token: null,
          source_position: receipt.version,
        });
        expect(await checkpoint(t)).toBe(previous);
        throw rejected;
      },
    });
    await expect(recovering.write(t.partition, [low.id, high.id], 0n)).rejects.toBe(rejected);
    expect(retries).toBe(1);
  }
  const [lowAfter, highAfter] = await read();
  if (entry === 'publication') expect(lowAfter).toEqual(lowBefore);
  else {
    expect(lowAfter).toEqual({ ...lowBefore!, relay_rejected_action: expect.any(String) });
    expect<ReturnType<typeof decodeRejectedSubjectRelay>>(
      decodeSubjectRelayRetry(lowAfter!.relay_rejected_action!),
    ).toEqual(decodeRejectedSubjectRelay(lowBefore!.relay_rejected_action!));
  }
  expect(highAfter).toMatchObject({
    original_id: high.id,
    dispatch_state: 'settled',
    writer_token: null,
    relay_receipt: null,
    source_position: receipt.version,
    settled_transaction_id: expect.any(String),
  });
  expect(highAfter!.visible_transaction_id).toBe(highAfter!.settled_transaction_id);
  expect(await checkpoint(t)).toBe(previous);
}

test.each(['same Source', 'hidden before claim', 'hidden after claim'] as const)(
  'a rejected index retry preserves its original Subject body with %s',
  verifyClaimedSubjectRetry,
  60_000,
);

async function verifyClaimedSubjectRetry(source: 'same Source' | 'hidden before claim' | 'hidden after claim') {
  const t = await target();
  const guard = (search = f.search) =>
    createSearchWriterGuard({ ...f.options(t.prefix, search), ...t, recoverRelayEnrollment: true });
  const read = async () =>
    (
      await f.admin.query<{
        dispatch_state: string;
        writer_token: string | null;
        writer_transaction_id: string;
        writer_position: string;
        relay_intent: string | null;
        relay_receipt: string | null;
        relay_rejected_action: string | null;
        source_position: string | null;
        visible_transaction_id: string | null;
        settled_transaction_id: string | null;
      }>(
        `SELECT dispatch_state,writer_token,writer_transaction_id,writer_position::text,relay_intent,relay_receipt,
                relay_rejected_action,source_position::text,visible_transaction_id,settled_transaction_id
         FROM search.identity_writer WHERE (partition_no,physical_target,original_id)=($1,$2,$3)`,
        [t.partition, t.index, t.id],
      )
    ).rows[0];
  const previous = await checkpoint(t);
  const rejected = new OpenSearchError(429, {
    error: {
      type: 'circuit_breaking_exception',
      reason: '[in_flight_requests] Data too large, data for [<http_request>]',
    },
  });
  let originalLines: readonly unknown[] | undefined;
  await expect(
    guard({
      ...f.search,
      async bulk(lines) {
        originalLines = lines;
        throw rejected;
      },
    }).write(t.partition, [t.id], 0n),
  ).rejects.toBe(rejected);
  const before = await read();
  const original = decodeRejectedSubjectRelay(before!.relay_rejected_action!);
  expect(original).toMatchObject({ id: t.id, op: 'index' });
  const recover = (search = f.search) => guard(search).recoverRelayDispatch!(t.partition, [t.id], readContext());
  const noBulk = {
    ...f.search,
    async bulk() {
      throw new Error('This Subject recovery must use its existing evidence');
    },
  };
  const hide = () => f.post(`/v1/subjects/${t.id}:hide`, { reason: 'Changed Source during retry recovery' });
  if (source === 'hidden before claim') {
    await hide();
    expect(await recover(noBulk)).toBe(false);
  } else {
    const cut = new Error('Injected stop after the retry claim, before OpenSearch');
    await expect(
      recover({
        ...f.search,
        async bulk(lines) {
          expect(lines).toEqual(originalLines!);
          expect<ReturnType<typeof decodeRejectedSubjectRelay>>(
            decodeSubjectRelayRetry((await read())!.relay_rejected_action!),
          ).toEqual(original);
          throw cut;
        },
      }),
    ).rejects.toBe(cut);
  }
  const claimed = await read();
  expect(claimed).toEqual({ ...before!, relay_rejected_action: expect.any(String) });
  expect<ReturnType<typeof decodeRejectedSubjectRelay>>(
    decodeSubjectRelayRetry(claimed!.relay_rejected_action!),
  ).toEqual(original);
  expect(await checkpoint(t)).toBe(previous);
  if (source === 'hidden after claim') {
    await hide();
    expect(await recover(noBulk)).toBe(false);
    expect(await read()).toEqual(claimed);
    expect(await checkpoint(t)).toBe(previous);
  }
  if (source !== 'same Source') return;

  await expect(
    recover({
      ...f.search,
      async bulk(lines) {
        expect(lines).toEqual(originalLines!);
        throw rejected;
      },
    }),
  ).rejects.toBe(rejected);
  expect(await read()).toEqual(claimed);
  const lost = new Error('Injected loss of the retry bulk ACK');
  await expect(
    recover({
      ...f.search,
      async bulk(lines, options) {
        expect(lines).toEqual(originalLines!);
        const applied = await f.search.bulk(lines, options);
        expect(applied).toMatchObject({
          errors: false,
          items: [{ index: { _index: t.index, _id: t.id, _version: Number(original.version) } }],
        });
        throw lost;
      },
    }),
  ).rejects.toBe(lost);
  expect(await read()).toEqual(claimed);
  expect(await recover(noBulk)).toBe(true);
  const settled = await read();
  expect(settled).toMatchObject({
    dispatch_state: 'settled',
    writer_token: null,
    relay_rejected_action: null,
    source_position: String(original.version),
    visible_transaction_id: expect.any(String),
  });
  expect(settled!.visible_transaction_id).toBe(settled!.settled_transaction_id);
  expect(await checkpoint(t)).toBe(previous);
}

async function ordinaryRelayWriter(t: Awaited<ReturnType<typeof target>>) {
  return (
    await f.admin.query<{
      dispatch_state: string;
      writer_token: string | null;
      writer_transaction_id: string;
      writer_position: string;
      relay_intent: string | null;
      relay_receipt: string | null;
      relay_rejected_action: string | null;
      source_position: string | null;
      visible_transaction_id: string | null;
      settled_transaction_id: string | null;
    }>(
      `SELECT dispatch_state,writer_token,writer_transaction_id,writer_position::text,relay_intent,
              relay_receipt,relay_rejected_action,source_position::text,visible_transaction_id,settled_transaction_id
       FROM search.identity_writer WHERE (partition_no,physical_target,original_id)=($1,$2,$3)`,
      [t.partition, t.index, t.id],
    )
  ).rows[0];
}

test('a rejected Subject replay leaves a late original eligible for exact settlement', async () => {
  const t = await target();
  const guard = (search = f.search) =>
    createSearchWriterGuard({ ...f.options(t.prefix, search), ...t, recoverRelayEnrollment: true });
  const readWriter = () => ordinaryRelayWriter(t);
  const previous = await checkpoint(t);
  const lost = new Error('Injected loss of the original Subject response');
  let original: { lines: readonly unknown[]; options: Parameters<typeof f.search.bulk>[1] } | undefined;
  await expect(
    guard({
      ...f.search,
      async bulk(lines, options) {
        original = { lines, options };
        throw lost;
      },
    }).write(t.partition, [t.id], 0n),
  ).rejects.toBe(lost);
  if (!original) throw new Error('The first Subject dispatch did not reach transport');
  const delayed = original;
  const { version } = (delayed.lines[0] as { index: { version: number } }).index;
  const pending = await readWriter();
  expect(pending).toMatchObject({
    dispatch_state: 'dispatched',
    writer_token: expect.any(String),
    relay_intent: expect.stringContaining(String(version) + ':'),
    relay_receipt: null,
    relay_rejected_action: null,
    source_position: null,
  });
  const rejected = new OpenSearchError(429, {
    error: {
      type: 'circuit_breaking_exception',
      reason: '[in_flight_requests] Data too large, data for [<http_request>]',
    },
  });
  await expect(
    guard({
      ...f.search,
      async bulk(lines) {
        expect(lines).toEqual(delayed.lines);
        const applied = await f.search.bulk(delayed.lines, delayed.options);
        expect(applied).toMatchObject({
          errors: false,
          items: [{ index: { _index: t.index, _id: t.id, _version: version, status: 201 } }],
        });
        throw rejected;
      },
    }).recoverRelayDispatch!(t.partition, [t.id], readContext()),
  ).rejects.toBe(rejected);
  const claimed = await readWriter();
  if (!claimed?.relay_rejected_action) throw new Error('The rejected replay lost its durable claim');
  expect(pending).toEqual({ ...claimed, relay_rejected_action: null });
  expect<ReturnType<typeof decodeRejectedSubjectRelay>>(decodeSubjectRelayRetry(claimed.relay_rejected_action)).toEqual(
    {
      op: 'index',
      id: t.id,
      version: BigInt(version),
      document: delayed.lines[1] as SubjectDocument,
    },
  );
  expect(await checkpoint(t)).toBe(previous);

  const proofOnly = guard({
    ...f.search,
    async bulk() {
      throw new Error('The late exact original must settle without a third bulk');
    },
  });
  expect(await proofOnly.recoverRelayDispatch!(t.partition, [t.id], readContext())).toBe(true);
  const settled = await readWriter();
  expect(settled).toMatchObject({
    dispatch_state: 'settled',
    writer_token: null,
    relay_receipt: null,
    relay_rejected_action: null,
    source_position: String(version),
    visible_transaction_id: expect.any(String),
  });
  expect(settled!.visible_transaction_id).toBe(settled!.settled_transaction_id);
  expect(await checkpoint(t)).toBe(previous);
}, 60_000);

test('a concurrent receiptless Subject replay survives the initial request rejection', async () => {
  const t = await target();
  const guard = (search = f.search) =>
    createSearchWriterGuard({ ...f.options(t.prefix, search), ...t, recoverRelayEnrollment: true });
  const previous = await checkpoint(t);
  const rejection = new OpenSearchError(429, {
    error: {
      type: 'circuit_breaking_exception',
      reason: '[in_flight_requests] Data too large, data for [<http_request>]',
    },
  });
  const entered = Promise.withResolvers<readonly unknown[]>();
  const release = Promise.withResolvers<void>();
  const initial = observe(
    guard({
      ...f.search,
      async bulk(lines) {
        entered.resolve(lines);
        await release.promise;
        throw rejection;
      },
    }).write(t.partition, [t.id], 0n),
  );
  try {
    const originalLines = await Promise.race([
      entered.promise,
      initial.outcome.then((result) => {
        throw new Error('The original Subject did not reach its transport barrier', {
          cause: result.ok ? undefined : result.error,
        });
      }),
    ]);
    const { version } = (originalLines[0] as { index: { version: number } }).index;
    const dispatched = await ordinaryRelayWriter(t);
    expect(dispatched).toMatchObject({
      dispatch_state: 'dispatched',
      writer_token: expect.any(String),
      relay_receipt: null,
      relay_rejected_action: null,
    });

    const recovering = guard({
      ...f.search,
      async bulk(lines, options) {
        expect(lines).toEqual(originalLines!);
        const claimed = await ordinaryRelayWriter(t);
        release.resolve();
        expect(await initial.outcome).toMatchObject({ ok: false });
        expect(await ordinaryRelayWriter(t)).toEqual(claimed);
        if (!claimed?.relay_rejected_action) throw new Error('The replay sent without a durable claim');
        expect(dispatched).toEqual({ ...claimed, relay_rejected_action: null });
        const action = decodeSubjectRelayRetry(claimed.relay_rejected_action);
        expect(action).toEqual({
          op: 'index',
          id: t.id,
          version: BigInt(version),
          document: lines[1] as SubjectDocument,
        });
        expect(claimed.relay_intent).toBe(subjectRelayIntent(action));
        expect(await checkpoint(t)).toBe(previous);
        return f.search.bulk(lines, options);
      },
    });
    expect(await recovering.recoverRelayDispatch!(t.partition, [t.id], readContext())).toBe(true);
    const settled = await ordinaryRelayWriter(t);
    expect(settled).toMatchObject({
      dispatch_state: 'settled',
      writer_token: null,
      writer_transaction_id: dispatched!.writer_transaction_id,
      writer_position: dispatched!.writer_position,
      relay_receipt: null,
      relay_rejected_action: null,
      source_position: String(version),
      visible_transaction_id: expect.any(String),
    });
    expect(settled!.visible_transaction_id).toBe(settled!.settled_transaction_id);
    expect(await checkpoint(t)).toBe(previous);
  } finally {
    release.resolve();
    await initial.outcome;
  }
}, 60_000);

test('ordinary recovery settles a visible Book before a failed sibling replay and retains the late sibling ACK', async () => {
  const { t, createPair } = await sameHomeBookTarget();
  const initial = recoverableSubjectRelay(t);
  let warmed = await initial.run(t.partition);
  while (warmed.status === 'read' && warmed.envelopes > 0) warmed = await initial.run(t.partition);
  expect(warmed.status).toBe('read');
  const previous = await checkpoint(t);
  const [{ id: visible }, { id: missing }] = await createPair();
  const readRank = await admitTypeCollectionRank({ ...t, id: visible });
  const writers = async () =>
    (
      await f.admin.query<{
        original_id: string;
        writer_token: string | null;
        dispatch_state: string;
        relay_intent: string | null;
        relay_receipt: string | null;
        relay_rejected_action: string | null;
        source_position: string | null;
        visible_transaction_id: string | null;
        settled_transaction_id: string | null;
      }>(
        `SELECT original_id,writer_token,dispatch_state,relay_intent,relay_receipt,relay_rejected_action,source_position::text,
                visible_transaction_id,settled_transaction_id FROM search.identity_writer
         WHERE (partition_no,physical_target)=($1,$2) AND original_id=ANY($3::uuid[]) ORDER BY original_id`,
        [t.partition, t.index, [visible, missing]],
      )
    ).rows;
  const blocked = new Error('Injected stop before the sibling replay reaches OpenSearch');
  let version: number | undefined;
  let attemptedReplays = 0;
  await expect(
    recoverableSubjectRelay(t, {
      ...f.search,
      async bulk<T>(lines: readonly unknown[], options?: Parameters<typeof f.search.bulk>[1]): Promise<T> {
        expect(lines).toHaveLength(4);
        const first = lines[0] as { index: { _id: string; version: number } };
        version = first.index.version;
        expect(first.index._id).toBe(visible);
        expect(lines[2]).toMatchObject({ index: { _id: missing, version } });
        expect(options?.query?.refresh).toBe('wait_for');
        const applied = await f.search.bulk<{ errors: boolean; items: unknown[] }>(lines.slice(0, 2), options);
        expect(applied).toMatchObject({
          errors: false,
          items: [{ index: { _index: t.index, _id: visible, _version: version } }],
        });
        const [firstPending, secondPending] = await writers();
        expect(firstPending).toMatchObject({ dispatch_state: 'dispatched', relay_receipt: null });
        expect(secondPending).toMatchObject({
          dispatch_state: 'dispatched',
          writer_token: firstPending!.writer_token,
          relay_receipt: null,
        });

        // Run ordinary recovery before the original transport delivers its full acknowledgement.
        await expect(
          recoverableSubjectRelay(t, {
            ...f.search,
            async bulk(replayed) {
              attemptedReplays++;
              expect(replayed).toEqual(lines.slice(2));
              const [settled, outstanding] = await writers();
              expect(settled).toMatchObject({
                original_id: visible,
                dispatch_state: 'settled',
                writer_token: null,
                source_position: String(version),
                visible_transaction_id: expect.any(String),
              });
              expect(settled!.visible_transaction_id).toBe(settled!.settled_transaction_id);
              expect(await readRank()).toMatchObject({
                source_position: String(version),
                rank: { subjectType: 'schema:Book' },
              });
              if (!outstanding?.relay_rejected_action)
                throw new Error('The sibling replay sent without a durable claim');
              expect(secondPending).toEqual({ ...outstanding, relay_rejected_action: null });
              expect<ReturnType<typeof decodeRejectedSubjectRelay>>(
                decodeSubjectRelayRetry(outstanding.relay_rejected_action),
              ).toEqual({
                op: 'index',
                id: missing,
                version: BigInt(version!),
                document: replayed[1] as SubjectDocument,
              });
              expect(await checkpoint(t)).toBe(previous);
              throw blocked;
            },
          }).run(t.partition),
        ).rejects.toBe(blocked);
        const late = await f.search.bulk<{ errors: boolean; items: unknown[] }>(lines.slice(2), options);
        expect(late).toMatchObject({
          errors: false,
          items: [{ index: { _index: t.index, _id: missing, _version: version } }],
        });
        return { errors: false, items: [...applied.items, ...late.items] } as T;
      },
    }).run(t.partition),
  ).rejects.toThrow('Search writer lost its original bulk dispatch');
  expect(attemptedReplays).toBe(1);
  const [settled, acknowledged] = await writers();
  expect(settled).toMatchObject({ original_id: visible, dispatch_state: 'settled', source_position: String(version) });
  expect(acknowledged).toMatchObject({
    original_id: missing,
    dispatch_state: 'dispatched',
    writer_token: expect.any(String),
    relay_rejected_action: null,
  });
  expect(JSON.parse(acknowledged!.relay_receipt!)).toMatchObject({
    version: String(version),
    bulk: { items: [{ index: { _index: t.index, _id: missing, _version: version } }] },
  });
  expect(await checkpoint(t)).toBe(previous);
}, 60_000);

test('ordinary recovery skips a changed Subject and settles its unchanged sibling at the original version', async () => {
  const { t, createPair } = await sameHomeBookTarget();
  const initial = recoverableSubjectRelay(t);
  let warmed = await initial.run(t.partition);
  while (warmed.status === 'read' && warmed.envelopes > 0) warmed = await initial.run(t.partition);
  expect(warmed.status).toBe('read');
  const previous = await checkpoint(t);
  const [lower, higher] = await createPair();
  const writers = async () =>
    (
      await f.admin.query<{
        original_id: string;
        writer_token: string | null;
        writer_transaction_id: string | null;
        writer_position: string | null;
        dispatch_state: string;
        relay_intent: string | null;
        relay_receipt: string | null;
        relay_rejected_action: string | null;
        source_position: string | null;
        visible_transaction_id: string | null;
        settled_transaction_id: string | null;
      }>(
        `SELECT original_id,writer_token,writer_transaction_id,writer_position::text,dispatch_state,relay_intent,
                relay_receipt,relay_rejected_action,source_position::text,visible_transaction_id,settled_transaction_id
         FROM search.identity_writer WHERE (partition_no,physical_target)=($1,$2)
           AND original_id=ANY($3::uuid[]) ORDER BY original_id`,
        [t.partition, t.index, [lower.id, higher.id]],
      )
    ).rows;
  const visible = async () =>
    (
      await f.search.request<{ hits: { hits: { _index: string; _id: string; _version: number }[] } }>(
        'POST',
        '/' + t.index + '/_search',
        { version: true, query: { ids: { values: [lower.id, higher.id] } } },
        { query: { allow_partial_search_results: false } },
      )
    ).body.hits.hits;
  const lost = new Error('Injected loss before the original Subject bulk reached OpenSearch');
  let original: { version: number; higher: readonly unknown[] } | undefined;
  await expect(
    recoverableSubjectRelay(t, {
      ...f.search,
      async bulk(lines, options) {
        expect(lines).toHaveLength(4);
        const { version } = (lines[0] as { index: { version: number } }).index;
        expect(lines[0]).toMatchObject({ index: { _id: lower.id } });
        expect(lines[2]).toMatchObject({ index: { _id: higher.id, version } });
        expect(options?.query?.refresh).toBe('wait_for');
        original = { version, higher: lines.slice(2) };
        throw lost;
      },
    }).run(t.partition),
  ).rejects.toBe(lost);
  if (!original) throw new Error('The original dispatch did not prepare both Book actions');
  const saved = original;
  const [lowerBefore, higherBefore] = await writers();
  expect(lowerBefore).toMatchObject({
    original_id: lower.id,
    writer_token: expect.any(String),
    writer_transaction_id: expect.any(String),
    dispatch_state: 'dispatched',
    relay_intent: expect.stringContaining(String(saved.version) + ':'),
    relay_receipt: null,
    relay_rejected_action: null,
    source_position: null,
  });
  expect(higherBefore).toMatchObject({
    original_id: higher.id,
    writer_token: lowerBefore!.writer_token,
    writer_transaction_id: lowerBefore!.writer_transaction_id,
    writer_position: lowerBefore!.writer_position,
    dispatch_state: 'dispatched',
    relay_intent: expect.stringContaining(String(saved.version) + ':'),
    relay_receipt: null,
    relay_rejected_action: null,
    source_position: null,
  });
  expect(await visible()).toEqual([]);

  await f.post('/v1/subjects/' + lower.id + ':hide', { reason: 'Source changed before ordinary recovery' });
  expect((await f.source.read(t.partition, [lower.id, higher.id])).subjects).toEqual(
    expect.arrayContaining([
      expect.objectContaining({ id: lower.id, visibility: 'hidden' }),
      expect.objectContaining({ id: higher.id, visibility: 'visible' }),
    ]),
  );
  let replays = 0;
  const realtimeReads: unknown[] = [];
  await expect(
    recoverableSubjectRelay(t, {
      ...f.search,
      async request<T>(...args: Parameters<typeof f.search.request>) {
        if (args[1] === '/' + t.index + '/_mget') realtimeReads.push(args[2]);
        return f.search.request<T>(...args);
      },
      async bulk<T>(lines: readonly unknown[], options?: Parameters<typeof f.search.bulk>[1]): Promise<T> {
        replays++;
        expect(lines).toEqual(saved.higher);
        expect(options?.query?.refresh).toBe('wait_for');
        expect(await checkpoint(t)).toBe(previous);
        return f.search.bulk<T>(lines, options);
      },
    }).run(t.partition),
  ).rejects.toThrow('Search relay original dispatch is not visible');
  expect(realtimeReads).toEqual([{ ids: [lower.id, higher.id] }]);
  expect(replays).toBe(1);
  const [lowerAfter, higherAfter] = await writers();
  expect(lowerAfter).toEqual(lowerBefore);
  expect(higherAfter).toMatchObject({
    original_id: higher.id,
    writer_token: null,
    writer_transaction_id: higherBefore!.writer_transaction_id,
    writer_position: higherBefore!.writer_position,
    dispatch_state: 'settled',
    relay_intent: null,
    relay_receipt: null,
    relay_rejected_action: null,
    source_position: String(saved.version),
    visible_transaction_id: expect.any(String),
    settled_transaction_id: expect.any(String),
  });
  expect(higherAfter!.visible_transaction_id).toBe(higherAfter!.settled_transaction_id);
  expect(await visible()).toEqual([
    expect.objectContaining({ _index: t.index, _id: higher.id, _version: saved.version }),
  ]);
  expect(await checkpoint(t)).toBe(previous);
}, 60_000);

test('ordinary recovery settles the visible index sibling while an unacknowledged delete holds the checkpoint', async () => {
  const { t, firstKey, secondKey } = await sameHomeBookTarget();
  const lower = await postBook(firstKey, 'Original visible Book');
  const initial = recoverableSubjectRelay(t);
  let warmed = await initial.run(t.partition);
  while (warmed.status === 'read' && warmed.envelopes > 0) warmed = await initial.run(t.partition);
  expect(warmed.status).toBe('read');
  const previous = await checkpoint(t);
  const searchPath = '/' + t.index + '/_search';
  const visible = async (values: string[]) => {
    const { body } = await f.search.request<{ hits: { hits: { _index: string; _id: string; _version: number }[] } }>(
      'POST',
      searchPath,
      { version: true, query: { ids: { values } } },
      { query: { allow_partial_search_results: false } },
    );
    assertCompleteSearch(body);
    return body.hits.hits;
  };
  const [seededHit, ...otherHits] = await visible([lower.id]);
  if (!seededHit) throw new Error('The original Book was not refresh-visible before the delete');
  expect(seededHit).toMatchObject({ _index: t.index, _id: lower.id });
  expect(otherHits).toEqual([]);

  await f.post('/v1/subjects/' + lower.id + ':hide', { reason: 'Delete witness for ordinary recovery' });
  const higher = await postBook(secondKey, 'Independent index item');
  expect(lower.id < higher.id).toBe(true);
  const writers = async () =>
    (
      await f.admin.query<{
        original_id: string;
        writer_token: string | null;
        writer_transaction_id: string | null;
        writer_position: string | null;
        dispatch_state: string;
        relay_intent: string | null;
        relay_receipt: string | null;
        relay_rejected_action: string | null;
        source_position: string | null;
        visible_transaction_id: string | null;
        settled_transaction_id: string | null;
      }>(
        `SELECT original_id,writer_token,writer_transaction_id,writer_position::text,dispatch_state,relay_intent,
                relay_receipt,relay_rejected_action,source_position::text,visible_transaction_id,settled_transaction_id
         FROM search.identity_writer WHERE (partition_no,physical_target)=($1,$2)
           AND original_id=ANY($3::uuid[]) ORDER BY original_id`,
        [t.partition, t.index, [lower.id, higher.id]],
      )
    ).rows;
  const lost = new Error('Injected loss after real refresh-visible delete and index effects');
  let version: number | undefined;
  await expect(
    recoverableSubjectRelay(t, {
      ...f.search,
      async bulk(lines, options) {
        expect(lines).toHaveLength(3);
        version = (lines[0] as { delete: { version: number } }).delete.version;
        expect(version).toBeGreaterThan(seededHit._version);
        expect(lines[0]).toMatchObject({ delete: { _id: lower.id, version, version_type: 'external' } });
        expect(lines[1]).toMatchObject({ index: { _id: higher.id, version, version_type: 'external' } });
        expect(options?.query?.refresh).toBe('wait_for');
        const applied = await f.search.bulk(lines, options);
        expect(applied).toMatchObject({
          errors: false,
          items: [
            { delete: { _index: t.index, _id: lower.id, _version: version, status: 200, result: 'deleted' } },
            { index: { _index: t.index, _id: higher.id, _version: version, status: 201, result: 'created' } },
          ],
        });
        throw lost;
      },
    }).run(t.partition),
  ).rejects.toBe(lost);
  if (version === undefined) throw new Error('The mixed Subject dispatch did not reach native bulk');
  const [deleteBefore, indexBefore] = await writers();
  expect(deleteBefore).toMatchObject({
    original_id: lower.id,
    writer_token: expect.any(String),
    writer_transaction_id: expect.any(String),
    dispatch_state: 'dispatched',
    relay_intent: String(version) + ':delete',
    relay_receipt: null,
    relay_rejected_action: null,
    source_position: String(seededHit._version),
  });
  expect(indexBefore).toMatchObject({
    original_id: higher.id,
    writer_token: deleteBefore!.writer_token,
    writer_transaction_id: deleteBefore!.writer_transaction_id,
    writer_position: deleteBefore!.writer_position,
    dispatch_state: 'dispatched',
    relay_intent: expect.stringContaining(String(version) + ':'),
    relay_receipt: null,
    relay_rejected_action: null,
    source_position: null,
  });
  const exactHit = [expect.objectContaining({ _index: t.index, _id: higher.id, _version: version })];
  expect(await visible([lower.id, higher.id])).toEqual(exactHit);
  expect(await checkpoint(t)).toBe(previous);

  const proofs: unknown[] = [];
  await expect(
    recoverableSubjectRelay(t, {
      ...f.search,
      async request<T>(...args: Parameters<typeof f.search.request>) {
        if (args[0] === 'POST' && args[1] === searchPath) proofs.push(args[2]);
        return f.search.request<T>(...args);
      },
      async bulk() {
        throw new Error('An index readback and a receiptless delete must not issue a bulk replay');
      },
    }).run(t.partition),
  ).rejects.toThrow('Search relay original delete lacks its native acknowledgement');
  expect(proofs).toEqual([expect.objectContaining({ query: { ids: { values: [higher.id] } } })]);
  const [deleteAfter, indexAfter] = await writers();
  expect(deleteAfter).toEqual(deleteBefore);
  expect(indexAfter).toMatchObject({
    original_id: higher.id,
    writer_token: null,
    writer_transaction_id: indexBefore!.writer_transaction_id,
    writer_position: indexBefore!.writer_position,
    dispatch_state: 'settled',
    relay_intent: null,
    relay_receipt: null,
    relay_rejected_action: null,
    source_position: String(version),
    visible_transaction_id: expect.any(String),
    settled_transaction_id: expect.any(String),
  });
  expect(indexAfter!.visible_transaction_id).toBe(indexAfter!.settled_transaction_id);
  expect(await visible([lower.id, higher.id])).toEqual(exactHit);
  expect(await checkpoint(t)).toBe(previous);
}, 60_000);

test('a lost Subject bulk response skips a realtime exact original and replays only its older sibling', async () => {
  const { t, createPair } = await sameHomeBookTarget();
  const relay = (search = f.search) => recoverableSubjectRelay(t, search);
  const initial = relay();
  let warmed = await initial.run(t.partition);
  while (warmed.status === 'read' && warmed.envelopes > 0) warmed = await initial.run(t.partition);
  expect(warmed.status).toBe('read');
  const previous = await checkpoint(t);
  // Preserve a lower, absent key and a higher, already visible predecessor.
  // Seed just the higher Book under real writer custody. Both original
  // creation events still belong to the next relay batch.
  const [{ id: applied }, { id: missing }] = await createPair();
  const seed = createSearchWriterGuard({ ...f.options(t.prefix, f.search), ...t, recoverRelayEnrollment: true });
  await seed.write(t.partition, [missing], 0n);
  const visibleVersions = async () => {
    const { body } = await f.search.request<{ hits: { hits: { _id: string; _version: number }[] } }>(
      'POST',
      `/${t.index}/_search`,
      { version: true, query: { ids: { values: [applied, missing] } } },
      { query: { allow_partial_search_results: false } },
    );
    return new Map(body.hits.hits.map(({ _id, _version }) => [_id, _version]));
  };

  const predecessor = (await visibleVersions()).get(missing);
  if (predecessor === undefined) throw new Error('The predecessor Book did not become visible');
  const writers = async () =>
    (
      await f.admin.query<{
        original_id: string;
        writer_token: string | null;
        writer_transaction_id: string;
        dispatch_state: string;
        relay_receipt: string | null;
        source_position: string | null;
        visible_transaction_id: string | null;
        settled_transaction_id: string | null;
      }>(
        `SELECT original_id,writer_token,writer_transaction_id,dispatch_state,relay_receipt,
                source_position::text,visible_transaction_id,settled_transaction_id
         FROM search.identity_writer WHERE (partition_no,physical_target)=($1,$2)
           AND original_id=ANY($3::uuid[]) ORDER BY original_id`,
        [t.partition, t.index, [applied, missing]],
      )
    ).rows;
  const operands = (lines: readonly unknown[]) =>
    lines.filter((_, offset) => offset % 2 === 0) as { index: { _id: string; version: number } }[];
  const settings = '/' + t.index + '/_settings';
  const { body: nativeSettings } = await f.search.request<
    Record<string, { settings: { index: { refresh_interval: string } } }>
  >('GET', settings + '/index.refresh_interval');
  const nativeInterval = nativeSettings[t.index]?.settings.index.refresh_interval;
  if (!nativeInterval || nativeInterval === '-1')
    throw new Error('The owned Subject index lacks its native refresh interval');
  const setRefresh = async (interval: string) => {
    const { body } = await f.search.request('PUT', settings, { index: { refresh_interval: interval } });
    expect(body).toMatchObject({ acknowledged: true });
  };
  let refreshDisabled = true;
  const restoreRefresh = async () => {
    if (!refreshDisabled) return;
    await setRefresh(nativeInterval);
    refreshDisabled = false;
  };

  try {
    // Leave the applied original absent from the refresh view until recovery chooses its replay.
    await setRefresh('-1');
    const lost = new Error('Lost response after a partial Book bulk was applied');
    let missingLines: readonly unknown[] | undefined;
    let appliedVersion: number | undefined;
    await expect(
      relay({
        ...f.search,
        async bulk(lines, options) {
          const actions = operands(lines);
          expect(actions.map(({ index }) => index._id)).toEqual([applied, missing]);
          missingLines = lines.slice(2);
          appliedVersion = actions[0]!.index.version;
          expect(actions[1]!.index.version).toBe(appliedVersion);
          expect(appliedVersion).toBeGreaterThan(predecessor);
          const result = await f.search.bulk(lines.slice(0, 2), {
            ...options,
            query: { ...options?.query, refresh: false },
          });
          expect(result).toMatchObject({
            errors: false,
            items: [{ index: { _index: t.index, _id: applied, _version: appliedVersion } }],
          });
          throw lost;
        },
      }).run(t.partition),
    ).rejects.toBe(lost);
    if (appliedVersion === undefined || missingLines === undefined)
      throw new Error('The native partial bulk did not record both original actions');
    const missingOriginal = missingLines;
    const dispatched = await writers();
    expect(dispatched.map(({ original_id }) => original_id)).toEqual([applied, missing]);
    expect(dispatched[0]!.writer_token).toBeString();
    for (const row of dispatched) {
      expect(row).toMatchObject({ dispatch_state: 'dispatched', relay_receipt: null });
      expect(row.writer_token).toBe(dispatched[0]!.writer_token);
      expect(row.writer_transaction_id).toBe(dispatched[0]!.writer_transaction_id);
    }
    expect(dispatched[1]!.source_position).toBe(String(predecessor));
    expect(await checkpoint(t)).toBe(previous);
    expect(await visibleVersions()).toEqual(new Map([[missing, predecessor]]));

    const replayed: string[][] = [];
    const realtimeLookups: string[] = [];
    const mget = '/' + t.index + '/_mget';
    await relay({
      ...f.search,
      async request<T>(...args: Parameters<typeof f.search.request>) {
        const [method, path, body, options] = args;
        if (path === mget || path.startsWith('/' + t.index + '/_doc/')) realtimeLookups.push(path);
        if (path !== mget) return f.search.request<T>(...args);
        expect(method).toBe('POST');
        expect(body).toEqual({ ids: [applied, missing] });
        expect(options?.query).toEqual({ realtime: true, refresh: false, _source: false });
        expect(replayed).toHaveLength(0);
        const observed = await f.search.request<T>(...args);
        expect(observed).toMatchObject({
          status: 200,
          body: {
            docs: [
              { _index: t.index, _id: applied, _version: appliedVersion, found: true },
              { _index: t.index, _id: missing, _version: predecessor, found: true },
            ],
          },
        });
        return observed;
      },
      async bulk<T>(lines: readonly unknown[], options?: Parameters<typeof f.search.bulk>[1]): Promise<T> {
        if (replayed.length === 0) {
          expect(lines).toEqual(missingOriginal);
          expect(await writers()).toEqual(dispatched);
          expect(options?.query?.refresh).toBe('wait_for');
          await restoreRefresh();
        } else {
          for (const row of await writers()) {
            expect(row.source_position).toBe(String(appliedVersion));
            expect(row.visible_transaction_id).toBeString();
            expect(row.visible_transaction_id).toBe(row.settled_transaction_id);
          }
        }
        expect(await checkpoint(t)).toBe(previous);
        replayed.push(operands(lines).map(({ index }) => index._id));
        return f.search.bulk<T>(lines, options);
      },
    }).run(t.partition);
    expect(realtimeLookups).toEqual([mget]);
    expect(replayed).toEqual([[missing], [applied, missing]]);
    const settled = await writers();
    expect(settled.map(({ dispatch_state, writer_token }) => [dispatch_state, writer_token])).toEqual([
      ['settled', null],
      ['settled', null],
    ]);
    const versions = await visibleVersions();
    expect(versions.size).toBe(2);
    for (const row of settled) {
      expect(Number(row.source_position)).toBeGreaterThan(appliedVersion);
      expect(versions.get(row.original_id)).toBe(Number(row.source_position));
    }
    expect(await checkpoint(t)).toBeGreaterThan(previous);
  } finally {
    await restoreRefresh();
  }
}, 60_000);

test('an acknowledged mixed Subject bulk retains the successful original and replays only the rejected sibling', async () => {
  const { t, createPair } = await sameHomeBookTarget();
  const initial = recoverableSubjectRelay(t);
  let warmed = await initial.run(t.partition);
  while (warmed.status === 'read' && warmed.envelopes > 0) warmed = await initial.run(t.partition);
  expect(warmed.status).toBe('read');
  const previous = await checkpoint(t);
  const [{ id: applied }, { id: missing }] = await createPair();

  const readWriters = async () =>
    (
      await f.admin.query<{
        original_id: string;
        writer_token: string | null;
        dispatch_state: string;
        relay_intent: string | null;
        relay_receipt: string | null;
        relay_rejected_action: string | null;
        source_position: string | null;
        visible_transaction_id: string | null;
        settled_transaction_id: string | null;
      }>(
        `SELECT original_id,writer_token,dispatch_state,relay_intent,relay_receipt,relay_rejected_action,
                source_position::text,visible_transaction_id,settled_transaction_id FROM search.identity_writer
         WHERE (partition_no,physical_target)=($1,$2) AND original_id=ANY($3::uuid[]) ORDER BY original_id`,
        [t.partition, t.index, [applied, missing]],
      )
    ).rows;
  const searchPath = '/' + t.index + '/_search';
  const visible = async () => {
    const { body } = await f.search.request<{ hits: { hits: { _id: string; _version: number }[] } }>(
      'POST',
      searchPath,
      { version: true, query: { ids: { values: [applied, missing] } } },
      { query: { allow_partial_search_results: false } },
    );
    return new Map(body.hits.hits.map(({ _id, _version }) => [_id, _version]));
  };
  const metadata = (line: unknown) => (line as { index: { _id: string; version: number } }).index;
  const sent: { attempt?: { missingLines: readonly unknown[]; version: number; firstItem: unknown } } = {};
  await expect(
    recoverableSubjectRelay(t, {
      ...f.search,
      async bulk<T>(lines: readonly unknown[], options?: Parameters<typeof f.search.bulk>[1]): Promise<T> {
        expect(lines).toHaveLength(4);
        const { version } = metadata(lines[0]);
        expect(metadata(lines[0])._id).toBe(applied);
        expect(metadata(lines[2])).toMatchObject({ _id: missing, version });
        expect(options?.query?.refresh).toBe('wait_for');
        const engine = await f.search.bulk<{ errors: boolean; items: unknown[] }>(
          [...lines.slice(0, 3), { ...(lines[3] as SubjectDocument), public_collection_count: { invalid: true } }],
          options,
        );
        expect(engine).toMatchObject({
          errors: true,
          items: [
            { index: { _index: t.index, _id: applied, _version: version, status: 201 } },
            {
              index: {
                _index: t.index,
                _id: missing,
                status: 400,
                error: {
                  type: expect.stringMatching(/parsing_exception$/),
                  reason: expect.stringContaining('public_collection_count'),
                },
              },
            },
          ],
        });
        sent.attempt = { missingLines: lines.slice(2), version, firstItem: engine.items[0] };
        return engine as T;
      },
    }).run(t.partition),
  ).rejects.toBeInstanceOf(IndexWriteError);
  const original = sent.attempt;
  if (!original) throw new Error('The actual mixed bulk did not return both positional results');
  const dispatched = await readWriters();
  expect(dispatched).toMatchObject([
    {
      original_id: applied,
      dispatch_state: 'dispatched',
      relay_receipt: expect.any(String),
      relay_rejected_action: null,
    },
    { original_id: missing, dispatch_state: 'dispatched', relay_receipt: null, relay_rejected_action: null },
  ]);
  expect(dispatched[0]!.writer_token).toBeString();
  expect(dispatched[1]!.writer_token).toBe(dispatched[0]!.writer_token);
  expect(dispatched[1]!.relay_intent).toStartWith(String(original.version) + ':');
  const receipt = JSON.parse(dispatched[0]!.relay_receipt!);
  expect(receipt).toMatchObject({
    op: 'index',
    version: String(original.version),
    bulk: { errors: false, items: [{ index: { _index: t.index, _id: applied, _version: original.version } }] },
  });
  expect(original.firstItem).toMatchObject(receipt.bulk.items[0]);
  expect(await checkpoint(t)).toBe(previous);
  expect(await visible()).toEqual(new Map([[applied, original.version]]));

  const incompleteProofs: unknown[] = [];
  const forbiddenRequests: string[] = [];
  await expect(
    recoverableSubjectRelay(t, {
      ...f.search,
      async request<T>(...args: Parameters<typeof f.search.request>) {
        const [method, path, body, options] = args;
        if (method === 'POST' && path === searchPath) {
          incompleteProofs.push(body);
          expect(options?.query?.allow_partial_search_results).toBe(false);
          return {
            status: 200,
            body: {
              timed_out: false,
              _shards: { total: 2, successful: 1, skipped: 0, failed: 1 },
              hits: {
                hits: [
                  { _index: t.index, _id: missing, _version: original.version, _source: original.missingLines[1] },
                ],
              },
            } as T,
          };
        }
        if (path.startsWith('/' + t.index + '/_doc/') || path === '/' + t.index + '/_mget') {
          forbiddenRequests.push(path);
          throw new Error('An incomplete Subject proof cannot authorize realtime replay');
        }
        return f.search.request<T>(...args);
      },
      async bulk() {
        forbiddenRequests.push('/_bulk');
        throw new Error('An incomplete Subject proof cannot authorize bulk');
      },
    }).run(t.partition),
  ).rejects.toThrow('shard completion');
  expect(incompleteProofs).toEqual([expect.objectContaining({ query: { ids: { values: [missing] } } })]);
  expect(forbiddenRequests).toEqual([]);
  const [confirmedAfterFailure, outstandingAfterFailure] = await readWriters();
  expect(confirmedAfterFailure).toMatchObject({
    original_id: applied,
    dispatch_state: 'settled',
    writer_token: null,
    relay_receipt: null,
    source_position: String(original.version),
    visible_transaction_id: expect.any(String),
  });
  expect(confirmedAfterFailure!.visible_transaction_id).toBe(confirmedAfterFailure!.settled_transaction_id);
  expect(outstandingAfterFailure).toEqual(dispatched[1]);
  expect(await checkpoint(t)).toBe(previous);
  expect(await visible()).toEqual(new Map([[applied, original.version]]));

  const proofs: unknown[] = [];
  const lookups: string[] = [];
  const replayed: string[][] = [];
  await recoverableSubjectRelay(t, {
    ...f.search,
    async request<T>(...args: Parameters<typeof f.search.request>) {
      if (args[0] === 'POST' && args[1] === searchPath) proofs.push(args[2]);
      if (args[0] === 'GET' && args[1].startsWith('/' + t.index + '/_doc/')) {
        expect(args[3]?.query).toEqual({ realtime: true, refresh: false, _source: false });
        lookups.push(args[1]);
      }
      return f.search.request<T>(...args);
    },
    async bulk<T>(lines: readonly unknown[], options?: Parameters<typeof f.search.bulk>[1]): Promise<T> {
      if (!replayed.length) {
        expect(lines).toEqual(original.missingLines);
        const [confirmed, outstanding] = await readWriters();
        expect(confirmed).toEqual(confirmedAfterFailure);
        // Unlike an incomplete read, a proven absence authorizes precisely
        // this claimed retry. It still carries the original writer identity.
        expect(outstanding).toEqual({ ...dispatched[1]!, relay_rejected_action: expect.any(String) });
        expect(JSON.parse(outstanding!.relay_rejected_action!)).toEqual({
          rejected: 'http_request_retry',
          action: { op: 'index', id: missing, version: String(original.version), document: original.missingLines[1] },
        });
      } else {
        for (const row of await readWriters()) {
          expect(row.source_position).toBe(String(original.version));
          expect(row.visible_transaction_id).toBeString();
          expect(row.visible_transaction_id).toBe(row.settled_transaction_id);
        }
      }
      expect(await checkpoint(t)).toBe(previous);
      replayed.push(lines.filter((_, offset) => offset % 2 === 0).map((line) => metadata(line)._id));
      return f.search.bulk<T>(lines, options);
    },
  }).run(t.partition);
  expect(proofs).toEqual([expect.objectContaining({ query: { ids: { values: [missing] } } })]);
  expect(lookups).toEqual(['/' + t.index + '/_doc/' + missing]);
  expect(replayed).toEqual([[missing], [applied, missing]]);
  const final = await visible();
  expect(final.size).toBe(2);
  for (const row of await readWriters()) {
    expect(row).toMatchObject({ dispatch_state: 'settled', writer_token: null, relay_receipt: null });
    expect(Number(row.source_position)).toBeGreaterThan(original.version);
    expect(final.get(row.original_id)).toBe(Number(row.source_position));
  }
  expect(await checkpoint(t)).toBeGreaterThan(previous);
}, 60_000);

test.each(['available', 'shared lookup fails', 'one lookup fails'] as const)(
  'scheduled Subject births share allocation before independent enrollment when %s',
  async (mode) => {
    const prefix = f.fresh();
    const index = subjectIndexName(prefix, 1);
    const consumer = subjectConsumer(prefix, 1);
    await createSubjectIndex(f.search, prefix, 1);
    const { incarnation, writeAlias } = await readSearchWriterPhysicalTarget(f.search, index);
    await f.admin.query(
      `INSERT INTO core.consumer_checkpoint(partition_no,consumer,epoch,position)
       SELECT partition_no,$1,CASE WHEN position=0 THEN NULL ELSE epoch END,position FROM core.partition`,
      [consumer],
    );
    const births = new Map<number, string>();
    while (births.size < 2) {
      const key = crypto.randomUUID();
      const { route } = subjectTarget(f.routeKey, f.accountId, key);
      const home = route >>> 4;
      if (births.has(home)) continue;
      const result = await f.post('/v1/subjects', { type: 'schema:Book', labels: { en: 'Scheduled new Book' } }, key);
      births.set(home, result.subject.id);
      expect(subjectPartition(result.subject.id)).toBe(home);
    }
    const warm = births.keys().next().value!;
    await f.admin.query(
      `INSERT INTO search.identity_writer_gate(partition_no,physical_target,consumer,incarnation,write_alias,owner_epoch)
       SELECT partition_no,$2,$3,$4,$5,epoch FROM core.partition WHERE partition_no=$1`,
      [warm, index, consumer, incarnation, writeAlias],
    );
    const previous = new Map(
      (
        await f.admin.query<{ partition_no: number; position: string }>(
          'SELECT partition_no,position::text FROM core.consumer_checkpoint WHERE consumer=$1 AND partition_no=ANY($2::integer[])',
          [consumer, [...births.keys()]],
        )
      ).rows.map((row) => [row.partition_no, row.position]),
    );
    expect(previous.size).toBe(births.size);
    const parked = new Set<number>();
    const ready = Promise.withResolvers<void>();
    const both = Promise.withResolvers<void>();
    const sent = Promise.withResolvers<void>();
    const arrivals: number[] = [];
    const terminal = Promise.withResolvers<void>();
    const outcomes = new Map<number, string>();
    const resumed = new Map<number, string[]>();
    const enrollers = new Set<number>();
    let opened = false;
    let openingReads = 0;
    const transport: typeof f.search = {
      ...f.search,
      async request<T>(...args: Parameters<typeof f.search.request>) {
        if (!opened && args[0] === 'GET' && args[1] === `/${index}`) {
          openingReads++;
          sent.resolve();
          await ready.promise;
          opened = true;
          if (mode !== 'available') throw new Error('Injected initial Subject allocation lookup failure');
        }
        return f.search.request<T>(...args);
      },
    };
    const config = {
      ...f.options(prefix, transport),
      index,
      consumer,
      source: createRatedSubjectSource(f.pool, f.routeKey, createKernelCreditSearchSource(f.pool, f.routeKey)).source,
    };
    const writer = createSearchWriterGuard({ ...config, recoverRelayEnrollment: true });
    const relay = createSubjectIndexer({
      ...config,
      writer: {
        write: writer.write,
        async writeBornSubject(home, id, obligation) {
          // Arrange only readiness. Claims ready before send share the GET.
          // A later claim must open its own physical read.
          const order = arrivals.push(home);
          if (order === births.size) both.resolve();
          await both.promise;
          if (mode === 'one lookup fails' && order === 2) await sent.promise;
          return writer.writeBornSubject!(home, id, obligation);
        },
      },
    });
    const controller = startRelays(
      f.pool,
      [
        {
          ...relay,
          run(home, trace) {
            return withQueryAccounting(
              {
                query(sql, _args, dispatch) {
                  if (sql.includes('search.subject_birth_enroll(')) enrollers.add(home);
                  return dispatch();
                },
                connection: (dispatch) => dispatch(),
              },
              () => relay.run(home, trace),
            );
          },
        },
      ],
      {
        intervalMs: 60_000,
        concurrency: 2,
        maxTransportHomes: 2,
        maxParkedVisibilityHomes: 2,
        observeSchedule(edge) {
          if (edge.kind === 'claim' && edge.resumed && births.has(edge.partition)) {
            const list = resumed.get(edge.partition) ?? [];
            list.push(edge.transportPhase ?? 'transport');
            resumed.set(edge.partition, list);
          }
          if (edge.kind !== 'release' || !births.has(edge.partition)) return;
          if (edge.outcome === 'parked') {
            parked.add(edge.partition);
            if (parked.size === births.size) ready.resolve();
          } else {
            outcomes.set(edge.partition, edge.outcome);
            if (outcomes.size === births.size) terminal.resolve();
          }
        },
      },
    );
    const timeout = setTimeout(() => {
      both.resolve();
      sent.resolve();
      ready.resolve();
      terminal.reject(new Error('The two scheduled Subject births did not complete'));
    }, 15_000);
    try {
      await terminal.promise;
    } finally {
      clearTimeout(timeout);
      await controller.stop();
    }
    expect(openingReads).toBe(1);
    expect(arrivals).toHaveLength(births.size);
    expect(arrivals.map((home) => outcomes.get(home))).toEqual(
      mode === 'available'
        ? ['read', 'read']
        : mode === 'shared lookup fails'
          ? ['failed', 'failed']
          : ['failed', 'read'],
    );
    expect([...enrollers].sort()).toEqual(
      [...outcomes]
        .filter(([, result]) => result === 'read')
        .map(([id]) => id)
        .sort(),
    );
    const writerTransactions = new Set<string>();
    for (const [home, id] of births) {
      const {
        rows: [row],
      } = await f.admin.query(
        `SELECT g.enrollment_generation::text,w.writer_transaction_id::text,w.writer_position::text,
                w.dispatch_state,e.type,e.epoch,c.position::text AS checkpoint
         FROM core.consumer_checkpoint c
         LEFT JOIN search.identity_writer_gate g ON (g.partition_no,g.physical_target)=($1,$2)
         LEFT JOIN search.identity_writer w ON (w.partition_no,w.physical_target,w.original_id)=($1,$2,$3)
         LEFT JOIN core.outbox e ON (e.partition_no,e.position,e.event_seq)=(w.partition_no,w.writer_position,0)
         WHERE (c.partition_no,c.consumer)=($1,$4)`,
        [home, index, id, consumer],
      );
      if (outcomes.get(home) === 'failed') {
        expect(row.writer_position).toBeNull();
        expect(row.checkpoint).toBe(previous.get(home));
        continue;
      }
      // Reopening ordinary admission between the positive bulk and the
      // allocation GET would add another transport turn after visibility.
      const phases = resumed.get(home)!;
      expect(phases.slice(phases.indexOf('visibility'))).toEqual(['visibility']);
      expect(row).toMatchObject({
        enrollment_generation: '1',
        dispatch_state: 'settled',
        type: 'com.rezics.search.identity_writer.changed.v1',
      });
      expect(BigInt(row.checkpoint)).toBeGreaterThan(BigInt(row.writer_position));
      writerTransactions.add(row.writer_transaction_id);
    }
    expect(writerTransactions.size).toBe(enrollers.size);
  },
  60_000,
);

async function firstSubject(type: 'schema:Book' | 'schema:Person' = 'schema:Book') {
  // Make the exact predecessor observable without assuming a random
  // routed Subject lands in an empty partition.
  const occupied = new Set(
    (await f.admin.query('SELECT partition_no FROM core.partition WHERE position>0')).rows.map(
      (row) => row.partition_no,
    ),
  );
  let key = crypto.randomUUID();
  for (let remaining = 512; occupied.has(subjectTarget(f.routeKey, f.accountId, key).route >>> 4); remaining--) {
    if (remaining === 0) throw new Error('No fresh Subject partition available');
    key = crypto.randomUUID();
  }
  const { subject } = await f.post('/v1/subjects', { type, labels: { en: 'Reservation' } }, key);
  return target(subject.id);
}

async function ageReservation(t: Awaited<ReturnType<typeof target>>, token: string) {
  const aged = await f.admin.query(
    `UPDATE search.identity_writer SET reserved_at=statement_timestamp()-interval '1 minute'
     WHERE (partition_no,physical_target,original_id,writer_token)=($1,$2,$3,$4)
       AND dispatch_state='enrolled' AND reservation_origin IS NOT NULL`,
    [t.partition, t.index, t.id, token],
  );
  expect(aged.rowCount).toBe(1);
}

test.each(['Person', 'hidden Book', 'cancellation rollback', 'cancellation reply lost'] as const)(
  'unsent first writer exits once to ordinary custody after %s',
  async (mode) => {
    const hidden = mode === 'hidden Book';
    const t = await firstSubject(hidden ? 'schema:Book' : 'schema:Person');
    const native = createRatedSubjectSource(
      f.pool,
      f.routeKey,
      createKernelCreditSearchSource(f.pool, f.routeKey),
    ).source;
    const original = [t.partition, t.index, t.id];
    const row = async () =>
      (
        await f.admin.query(
          `SELECT writer_token,dispatch_state,reservation_origin,relay_intent,source_position
       FROM search.identity_writer WHERE (partition_no,physical_target,original_id)=($1,$2,$3)`,
          original,
        )
      ).rows[0];
    const openings: string[] = [];
    let sends = 0;
    const options = {
      ...f.options(t.prefix),
      ...t,
      search: {
        ...f.search,
        async bulk<T>(...args: Parameters<typeof f.search.bulk>) {
          expect(args[0][0]).toMatchObject({ [hidden ? 'delete' : 'index']: { _id: t.id, version_type: 'external' } });
          expect((await row()).reservation_origin).toBeNull();
          sends++;
          return f.search.bulk<T>(...args);
        },
      },
      source: {
        ...native,
        async readForIndex(partition: number, ids: readonly string[]) {
          const opening = await row();
          expect(opening.dispatch_state).toBe('enrolled');
          openings.push(opening.reservation_origin ? 'reservation' : 'ordinary');
          if (hidden && openings.length === 1)
            await f.post(`/v1/subjects/${t.id}:hide`, { reason: 'Withdraw before the original Source read' });
          return native.readForIndex!(partition, ids);
        },
      },
    };
    const writer = createSearchWriterGuard({ ...options, recoverRelayEnrollment: true });
    const relay = createSubjectIndexer({ ...options, writer });
    const grant = () => withScheduledRelay(f.pool, () => relay.run(t.partition));
    if (mode === 'cancellation rollback' || mode === 'cancellation reply lost') {
      const lost = new Error('Interrupted reservation cancellation');
      let cancelling = false;
      const failure = await withQueryAccounting(
        {
          connection: (dispatch) => dispatch(),
          async query(sql, _args, dispatch) {
            const result = await dispatch();
            if (sql.includes("SET writer_token=NULL, relay_intent=NULL, dispatch_state='cancelled'")) {
              cancelling = true;
              if (mode === 'cancellation rollback') throw lost;
            }
            if (cancelling && sql === 'COMMIT') throw lost;
            return result;
          },
        },
        grant,
      ).catch((error) => error);
      expect(cancelling).toBe(true);
      expect(sends).toBe(0);
      expect(openings).toEqual(['reservation']);
      expect(await checkpoint(t)).toBe(0n);
      const pending = await row();
      expect(pending).toMatchObject({ relay_intent: null, source_position: null });
      if (mode === 'cancellation rollback') {
        expect(failure).toBe(lost);
        expect(pending.dispatch_state).toBe('enrolled');
        expect(pending.writer_token).toBeString();
        await ageReservation(t, pending.writer_token);
      } else {
        expect(isUnconfirmedCommandCommit(failure)).toBe(true);
        expect(pending).toMatchObject({ dispatch_state: 'cancelled', writer_token: null });
      }
    }
    expect((await grant()).status).toBe('read');
    expect(sends).toBe(1);
    expect(openings).toEqual(['reservation', 'ordinary']);
    expect(await row()).toMatchObject({ dispatch_state: 'settled', writer_token: null, reservation_origin: null });
    expect(await checkpoint(t)).toBeGreaterThan(0n);
    // The later hide is an independent ordinary obligation. The writer must
    // exhaust it and any own maintenance suffix without another reservation.
    let next = await grant();
    if (next.status === 'read' && next.envelopes) next = await grant();
    expect(next).toMatchObject({ status: 'read', envelopes: 0 });
    expect(openings.filter((opening) => opening === 'reservation')).toHaveLength(1);
    const visible = await f.search.request<{ hits: { hits: { _id: string }[] } }>(
      'POST',
      `/${t.index}/_search`,
      {
        query: { ids: { values: [t.id] } },
      },
      { query: { allow_partial_search_results: false } },
    );
    expect(visible.status).toBe(200);
    assertCompleteSearch(visible.body);
    expect(visible.body.hits.hits.map((hit) => hit._id)).toEqual(hidden ? [] : [t.id]);
  },
  60_000,
);

// Probe the identity owner's actual replacement statements under rollback.
// A live token resists takeover. A later positioned writer cannot inherit
// the former reservation clock, origin or reset revision.
async function verifyPositionedReplacement(t: Awaited<ReturnType<typeof target>>, settled: boolean) {
  const rollback = new Error('Discard identity writer probe');
  const probe = runCommand(f.pool, { maintenance: true, partition: t.partition }, async (tx, context) => {
    const original = [t.partition, t.index, t.id];
    const {
      rows: [row],
    } = await tx.query(
      `SELECT w.incarnation,p.epoch,(p.position+1)::text AS next
       FROM search.identity_writer w JOIN core.partition p USING(partition_no)
       WHERE (w.partition_no,w.physical_target,w.original_id)=($1,$2,$3) FOR UPDATE OF w`,
      original,
    );
    const plan = crypto.randomUUID();
    const prepared = await tx.query(prepareSearchIdentityOriginalSql, [
      ...original,
      row.incarnation,
      row.epoch,
      crypto.randomUUID(),
      '1',
      context.transactionId,
      row.next,
      plan,
      JSON.stringify({ op: 'delete', id: t.id, version: row.next }),
      null,
    ]);
    expect(prepared.rowCount).toBe(settled ? 1 : 0);
    const dispatched = await tx.query(dispatchSearchIdentityOriginalSql, [
      ...original,
      plan,
      crypto.randomUUID(),
      context.transactionId,
      row.next,
    ]);
    expect(dispatched.rowCount).toBe(settled ? 1 : 0);
    if (settled) {
      expect(
        (
          await tx.query(
            `SELECT reservation_origin,reservation_position,reservation_revision,reserved_at,writer_transaction_id,visible_as_observation
         FROM search.identity_writer WHERE (partition_no,physical_target,original_id)=($1,$2,$3)`,
            original,
          )
        ).rows,
      ).toEqual([
        {
          reservation_origin: null,
          reservation_position: null,
          reservation_revision: null,
          reserved_at: null,
          writer_transaction_id: context.transactionId,
          visible_as_observation: true,
        },
      ]);
    }
    throw rollback;
  });
  await expect(probe).rejects.toBe(rollback);
}

test('an enrolled first writer revoked by the generation owner cannot launch after its Source read', async () => {
  const t = await firstSubject();
  const native = createRatedSubjectSource(
    f.pool,
    f.routeKey,
    createKernelCreditSearchSource(f.pool, f.routeKey),
  ).source;
  const options = { ...f.options(t.prefix), ...t, source: native, recoverRelayEnrollment: true as const };
  const owner = createSearchWriterGuard(options);
  let reviewed = false;
  let sends = 0;
  const writer = createSearchWriterGuard({
    ...options,
    search: {
      ...f.search,
      async bulk<T>(...args: Parameters<typeof f.search.bulk>) {
        sends++;
        return f.search.bulk<T>(...args);
      },
    },
    source: {
      ...native,
      async readForIndex(partition, ids) {
        const observed = await native.readForIndex!(partition, ids);
        const barrier = await owner.closeGeneration(t.partition);
        expect(barrier.ordinary).toBe('draining');
        const first = await owner.readRetainedCopy(barrier.locator, t.id, Date.now() + 5_000);
        expect(first).toMatchObject({
          original: t.id,
          sourcePosition: null,
          visible: null,
          state: 'enrolled',
          enrollment: { kind: 'reservation', partition: t.partition, through: 1n },
        });
        expect((await owner.readRetainedCopies(barrier.locator, null)).copies).toEqual([first!]);
        expect(await owner.recoverInterrupted(barrier.locator, null)).toEqual({
          examined: 1,
          revoked: 1,
          uncertain: 0,
          next: null,
        });
        expect((await owner.adoptGenerationPublicationBarrier(barrier.locator)).ordinary).toBe('drained');
        reviewed = true;
        return observed;
      },
    },
  });
  const relay = createSubjectIndexer({ ...options, writer });
  await expect(withScheduledRelay(f.pool, () => relay.run(t.partition))).rejects.toThrow(
    'Search writer enrollment changed before custody',
  );
  expect(reviewed).toBe(true);
  expect(sends).toBe(0);
  expect(await checkpoint(t)).toBe(0n);
}, 60_000);

// Exercise the diagnostic's actual native witness with the independently
// read placement and physical UUID. No diagnostic query advances a receiver.
async function publicationProbe(
  t: Awaited<ReturnType<typeof target>>,
  held: { birth_id: string; owner_epoch: number },
) {
  const sql = await Bun.file(
    new URL('../../../../scripts/performance/product-publication.sql', import.meta.url),
  ).text();
  const allocation = await discoveryIndexUuid(f.search, t.index);
  const cohort = {
    home: t.partition,
    id: t.id,
    route: routeOf(t.id),
    birth: '1',
    epoch: held.owner_epoch,
    origin: held.birth_id,
    slot: 0,
  };
  return async (change: object = {}, consumer = t.consumer, incarnation = allocation) => {
    const result = await f.admin.query(sql, [
      t.prefix,
      JSON.stringify([{ ...cohort, ...change }]),
      t.index,
      incarnation,
      consumer,
      null,
      null,
      null,
      null,
    ]);
    expect(result.rows).toHaveLength(2);
    expect(result.rows.find((row) => row.lane === 'discovery')).toMatchObject({
      covered: false,
      settled: false,
      subjectVersion: null,
    });
    return result.rows.find((row) => row.lane === 'subject');
  };
}

test.each([
  'control',
  'combined',
  'reserved',
  'advanced after launch',
  'reservation reply lost',
  'launch reply lost',
  'checkpoint reset',
  'reset after bulk',
  'dispatch rolled back',
  'bulk reply lost',
  'allocation lost',
  'gate changed after GET',
  'settlement rolled back',
  'commit reply lost',
] as const)(
  'scheduled Book terminal custody with %s',
  async (mode) => {
    const t = await firstSubject();
    const reserved = mode !== 'control' && mode !== 'combined';
    const opened = reserved ? ['reserve', 'launch'] : ['enroll', 'dispatch'];
    const terminal = reserved ? 'confirm' : 'settle';
    const dirty = await admitTypeCollectionRank(t);
    const independent = { ...t, consumer: 'independent_birth_receiver' };
    await f.admin.query('INSERT INTO core.consumer_checkpoint(partition_no,consumer) VALUES ($1,$2)', [
      t.partition,
      independent.consumer,
    ]);
    const source = createRatedSubjectSource(
      f.pool,
      f.routeKey,
      createKernelCreditSearchSource(f.pool, f.routeKey),
    ).source;
    const lost = new Error('Injected failure in a scheduled Book writer');
    const authority = async () =>
      (
        await f.admin.query(
          'SELECT lane,revision::text FROM search.public_filter_repair_authority WHERE physical_target=$1 ORDER BY lane',
          [t.index],
        )
      ).rows;
    let atBulk: Awaited<ReturnType<typeof authority>> | undefined;
    let sends = 0;
    let independentAttempt: string | undefined;
    let changedAlias: string | undefined;
    const transitions: string[] = [];
    const transport: typeof f.search = {
      ...f.search,
      async bulk<T>(...args: Parameters<typeof f.search.bulk>) {
        if (mode !== 'control') {
          expect(transitions).toEqual(opened);
          const before = await nativeRow();
          expect(before).toMatchObject({ dispatch_state: 'dispatched', relay_receipt: null, source_position: null });
          if (reserved) {
            expect(before.reservation_origin).toBe(before.birth_id);
            expect(before.reserved_at).not.toBeNull();
            expect(before.writer_position).toBe('1');
            expect(before.head).toBe('1');
            expect(await checkpoint(t)).toBe(0n);
          }
          if (mode === 'reserved') await verifyPositionedReplacement(t, false);
          expect(before.writer_token).toBeString();
          expect(before.relay_intent).toBeString();
        }
        if (mode === 'advanced after launch') {
          // The original engine version must survive a later active cut.
          const other = await runCommand(f.pool, { maintenance: true, partition: t.partition }, async () => ({
            value: undefined,
            events: searchIdentityWriterChanged(),
          }));
          expect(other.position).toBe(2n);
          independentAttempt = other.transactionId;
        }
        const result = await f.search.bulk<T>(...args);
        atBulk = await authority();
        sends++;
        if (mode === 'reset after bulk') await rewind();
        if (mode === 'bulk reply lost') throw lost;
        return result;
      },
      async request<T>(...args: Parameters<typeof f.search.request>) {
        if (mode === 'allocation lost' && sends && args[0] === 'GET' && args[1] === `/${t.index}`) throw lost;
        const reply = await f.search.request<T>(...args);
        if (
          mode === 'gate changed after GET' &&
          sends &&
          !changedAlias &&
          args[0] === 'GET' &&
          args[1] === `/${t.index}`
        ) {
          // A positive physical observation must still lose to a new
          // native gate while waiting to reacquire its settlement grant.
          const result = await f.admin.query<{ alias: string }>(
            `UPDATE search.identity_writer_gate SET write_alias = write_alias || '-shift'
             WHERE partition_no=$1 AND physical_target=$2 RETURNING left(write_alias,-6) AS alias`,
            [t.partition, t.index],
          );
          changedAlias = result.rows[0]!.alias;
        }
        return reply;
      },
    };
    const relay = (search = transport) => {
      const options = { ...f.options(t.prefix, search), ...t, source };
      const writer = createSearchWriterGuard({ ...options, recoverRelayEnrollment: true });
      // An adapter forwarding a copied observation remains a positioned
      // projection. The control omitting the birth hook is a regular writer.
      if (mode === 'combined')
        return createSubjectIndexer({
          ...options,
          writer: {
            write: writer.write,
            writeBornSubject: (partition, id, obligation, observation) =>
              writer.writeBornSubject!(partition, id, obligation, observation && { ...observation }),
          },
        });
      return createSubjectIndexer({ ...options, writer: mode === 'control' ? { write: writer.write } : writer });
    };
    const nativeRow = async () =>
      (
        await f.admin.query(
          `SELECT writer_token,relay_receipt,relay_intent,dispatch_state,writer_position::text,source_position::text,
                  reservation_origin,reserved_at,writer_transaction_id,visible_as_observation,owner_epoch,
                  (SELECT id FROM core.outbox WHERE partition_no=$1 AND position=1 AND event_seq=0) AS birth_id,
                  (SELECT position::text FROM core.partition WHERE partition_no=$1) AS head,
                  settled_position::text,visible_position::text, settled_transaction_id,visible_transaction_id
           FROM search.identity_writer WHERE (partition_no,physical_target,original_id)=($1,$2,$3)`,
          [t.partition, t.index, t.id],
        )
      ).rows[0]!;
    let afterBulkCommits = 0;
    let settling = false;
    let lostCommit = false;
    let reset = false;
    async function rewind() {
      reset = true;
      await f.admin.query('DELETE FROM core.consumer_checkpoint WHERE partition_no=$1 AND consumer=$2', [
        t.partition,
        t.consumer,
      ]);
      await f.admin.query('INSERT INTO core.consumer_checkpoint(partition_no,consumer) VALUES ($1,$2)', [
        t.partition,
        t.consumer,
      ]);
    }
    const run = withQueryAccounting(
      {
        async query(sql, _args, dispatch) {
          const stage = /search\.subject_birth_(reserve|launch|enroll|dispatch|settle|confirm)\(/.exec(sql)?.[1];
          if (stage) transitions.push(stage);
          if (stage === terminal) settling = true;
          const result = await dispatch();
          if (mode === 'checkpoint reset' && !reset && sql === 'COMMIT' && transitions.at(-1) === 'reserve') {
            // Restore the same key and predecessor between native transactions.
            // The second transaction must notice the reset even without a serialization failure.
            await rewind();
          }
          if (
            sql === 'COMMIT' &&
            !lostCommit &&
            ((mode === 'reservation reply lost' && transitions.at(-1) === 'reserve') ||
              (mode === 'launch reply lost' && transitions.at(-1) === 'launch'))
          ) {
            lostCommit = true;
            throw lost;
          }
          if (mode === 'settlement rolled back' && stage === terminal) throw lost;
          if (mode === 'dispatch rolled back' && stage === 'launch') throw lost;
          if (sql === 'COMMIT' && sends) {
            afterBulkCommits++;
            if (mode === 'commit reply lost' && settling && !lostCommit) {
              lostCommit = true;
              throw new Error('Injected loss after the exact Book settlement committed');
            }
          }
          return result;
        },
        connection: (dispatch) => dispatch(),
      },
      () => withScheduledRelay(f.pool, () => relay().run(t.partition)),
    );
    if (mode === 'reservation reply lost' || mode === 'launch reply lost' || mode === 'checkpoint reset') {
      const failure = await run.catch((error) => error);
      if (mode === 'checkpoint reset') {
        expect(reset).toBe(true);
        expect(failure).toMatchObject({ code: 'PBR01' });
      } else {
        expect(lostCommit).toBe(true);
        expect(isUnconfirmedCommandCommit(failure)).toBe(true);
        expect(projectionCommandAttempt(failure)).toBeUndefined();
        expect(projectionSettlementAttempt(failure)).toBeUndefined();
      }
      expect(transitions).toEqual(mode === 'reservation reply lost' ? ['reserve'] : opened);
      expect(sends).toBe(0);
      expect(await checkpoint(t)).toBe(0n);
      expect(await dirty()).toBeUndefined();
      const held = await nativeRow();
      expect(held.reservation_origin).toBe(held.birth_id);
      if (mode === 'reservation reply lost') {
        expect(held).toMatchObject({ dispatch_state: 'enrolled', head: '1', relay_intent: null });
        expect(held.writer_token).toBeString();
        await expect(withScheduledRelay(f.pool, () => relay(f.search).run(t.partition))).rejects.toThrow(
          'Search writer is enrolled',
        );
        expect((await nativeRow()).writer_token).toBe(held.writer_token);
        await ageReservation(t, held.writer_token);
      } else {
        expect(held).toMatchObject({ dispatch_state: 'cancelled', writer_token: null, relay_intent: null });
      }
      expect((await withScheduledRelay(f.pool, () => relay(f.search).run(t.partition))).status).toBe('read');
      expect((await nativeRow()).reservation_origin).toBeNull();
    } else if (mode === 'dispatch rolled back' || mode === 'bulk reply lost') {
      await expect(run).rejects.toBe(lost);
      expect(transitions).toEqual(opened);
      expect(await checkpoint(t)).toBe(0n);
      expect(await dirty()).toBeUndefined();
      const pending = await nativeRow();
      expect(pending).toMatchObject({ source_position: null, relay_receipt: null });
      if (mode === 'dispatch rolled back') {
        expect(pending).toMatchObject({ dispatch_state: 'cancelled', writer_token: null, relay_intent: null });
      } else {
        expect(pending).toMatchObject({ dispatch_state: 'dispatched' });
        expect(pending.writer_token).toBeString();
        expect(pending.relay_intent).toBeString();
      }
      expect((await withScheduledRelay(f.pool, () => relay(f.search).run(t.partition))).status).toBe('read');
    } else if (mode === 'gate changed after GET') {
      try {
        await expect(run).rejects.toThrow('Search publication repair lost its native writer gate');
        expect(changedAlias).toBeString();
        expect(transitions).toEqual([...opened, terminal]);
        const pending = await nativeRow();
        expect(pending).toMatchObject({ dispatch_state: 'dispatched', source_position: null, relay_receipt: null });
        expect(pending.writer_token).toBeString();
        expect(pending.relay_intent).toBeString();
        expect(await checkpoint(t)).toBe(0n);
        expect(await dirty()).toBeUndefined();
      } finally {
        if (changedAlias) {
          const restored = await f.admin.query(
            `UPDATE search.identity_writer_gate SET write_alias=$3
             WHERE partition_no=$1 AND physical_target=$2 AND write_alias=$3 || '-shift'`,
            [t.partition, t.index, changedAlias],
          );
          expect(restored.rowCount).toBe(1);
        }
      }
      expect((await withScheduledRelay(f.pool, () => relay(f.search).run(t.partition))).status).toBe('read');
    } else if (mode === 'allocation lost' || mode === 'settlement rolled back' || mode === 'reset after bulk') {
      if (mode === 'reset after bulk') {
        await expect(run).rejects.toMatchObject({ code: 'PBR01' });
        expect(reset).toBe(true);
        expect(transitions).toEqual([...opened, terminal]);
      } else await expect(run).rejects.toBe(lost);
      const pending = await nativeRow();
      expect(pending).toMatchObject({ dispatch_state: 'dispatched', source_position: null });
      expect(pending.writer_token).toBeString();
      expect(JSON.parse(pending.relay_receipt).bulk.items[0].index).toMatchObject({ _id: t.id, _index: t.index });
      expect(await checkpoint(t)).toBe(0n);
      expect(await dirty()).toBeUndefined();
      expect(afterBulkCommits).toBe(1);
      expect((await withScheduledRelay(f.pool, () => relay(f.search).run(t.partition))).status).toBe('read');
    } else {
      expect((await run).status).toBe('read');
      expect(transitions).toEqual(mode === 'control' ? [] : [...opened, terminal]);
      expect(afterBulkCommits).toBe(mode === 'control' ? 2 : 1);
      expect(lostCommit).toBe(mode === 'commit reply lost');
      expect(await authority()).toEqual(atBulk!);
    }
    expect(sends).toBe(
      ['reservation reply lost', 'launch reply lost', 'checkpoint reset', 'dispatch rolled back'].includes(mode)
        ? 0
        : 1,
    );
    const settled = await nativeRow();
    expect(settled).toMatchObject({ dispatch_state: 'settled', relay_receipt: null, relay_intent: null });
    expect(settled.visible_transaction_id).toBe(settled.settled_transaction_id);
    expect(BigInt(settled.source_position)).toBeGreaterThanOrEqual(BigInt(settled.writer_position));
    expect(settled.visible_position).toBe(settled.settled_position);
    expect(await checkpoint(independent)).toBe(0n);
    if (mode === 'reserved') await verifyPositionedReplacement(t, true);
    if (mode === 'reserved' || mode === 'commit reply lost') {
      expect(settled).toMatchObject({
        head: '1',
        writer_position: '1',
        source_position: '1',
        settled_position: '1',
        visible_as_observation: true,
      });
      expect(settled.settled_transaction_id).toBeString();
      expect(settled.settled_transaction_id).not.toBe(settled.writer_transaction_id);
      expect(await checkpoint(t)).toBe(1n);
      expect(
        (
          await f.admin.query(
            `SELECT position::text,type,subject,data FROM core.outbox WHERE partition_no=$1 AND position>1`,
            [t.partition],
          )
        ).rows,
      ).toEqual([]);
    } else if (mode === 'advanced after launch') {
      expect(settled).toMatchObject({
        head: '2',
        writer_position: '1',
        source_position: '1',
        settled_position: '2',
        visible_as_observation: true,
      });
      expect(independentAttempt).toBeString();
      expect(settled.settled_transaction_id).not.toBe(independentAttempt);
      expect(
        (
          await f.admin.query('SELECT count(*)::int AS count FROM core.outbox WHERE partition_no=$1 AND position>1', [
            t.partition,
          ])
        ).rows,
      ).toEqual([{ count: 1 }]);
    } else {
      expect(settled.visible_as_observation).toBe(false);
      expect(BigInt(settled.visible_position)).toBeGreaterThan(BigInt(settled.source_position));
    }
    if (mode === 'combined') {
      const events = await f.admin.query(
        `SELECT position::text,type,subject,data FROM core.outbox
         WHERE partition_no=$1 AND position BETWEEN $2 AND $3 ORDER BY position,event_seq`,
        [t.partition, settled.writer_position, settled.settled_position],
      );
      expect(events.rows).toEqual(
        [0n, 1n, 2n].map((delta) => ({
          position: String(BigInt(settled.writer_position) + delta),
          type: 'com.rezics.search.identity_writer.changed.v1',
          subject: null,
          data: {},
        })),
      );
    }
    expect(await checkpoint(t)).toBeGreaterThanOrEqual(BigInt(settled.settled_position));
    expect(await dirty()).toMatchObject({
      source_position: settled.source_position,
      rank: { subjectType: 'schema:Book' },
    });
    const fresh = await f.search.request<{ hits: { hits: { _id: string; _version: number }[] } }>(
      'POST',
      `/${t.index}/_search`,
      { version: true, query: { ids: { values: [t.id] } } },
    );
    expect(fresh.body.hits.hits).toEqual([
      expect.objectContaining({ _id: t.id, _version: Number(settled.source_position) }),
    ]);
    if (mode === 'reserved' || mode === 'combined' || mode === 'advanced after launch') {
      const probe = await publicationProbe(t, settled);
      expect(await probe()).toMatchObject({ covered: true, settled: true, subjectVersion: settled.source_position });
      expect(await probe({}, t.consumer, 'unrelated')).toMatchObject({ covered: true, settled: false });
      if (mode !== 'combined') {
        for (const change of [{ origin: crypto.randomUUID() }, { slot: 1 }, { route: -1 }])
          expect(await probe(change)).toMatchObject({ covered: true, settled: false });
        expect(await probe({}, independent.consumer)).toMatchObject({ covered: false, settled: false });
      }
    }
    if (mode === 'reserved') {
      const owner = createSearchWriterGuard({ ...f.options(t.prefix), ...t, source });
      const barrier = await owner.closeGeneration(t.partition);
      expect(barrier.ordinary).toBe('drained');
      const closed = await publicationProbe(t, settled);
      expect(await closed()).toMatchObject({ covered: true, settled: false });
      const copy = await owner.readRetainedCopy(barrier.locator, t.id, Date.now() + 5_000);
      expect(copy?.visible).toEqual({
        kind: 'settlement',
        partition: t.partition,
        epoch: barrier.native.epoch,
        through: 1n,
        transactionId: settled.settled_transaction_id,
      });
      expect((await owner.readRetainedCopies(barrier.locator, null)).copies).toEqual([copy!]);
    }
  },
  60_000,
);

test.each(['open', 'closed', 'previous writer', 'build after receipt', 'build during readback'])(
  'Subject relay settles the retained original receipt with %s',
  async (mode) => {
    const t = await target();
    let dirty = mode.startsWith('build ') ? undefined : await admitTypeCollectionRank(t);
    const relay = (search = f.search, pool = f.pool) => {
      const options = { ...f.options(t.prefix, search), ...t, pool };
      return createSubjectIndexer({
        ...options,
        writer: createSearchWriterGuard({ ...options, recoverRelayEnrollment: true }),
      });
    };
    const row = async () =>
      (
        await f.admin.query<{
          writer_token: string | null;
          source_position: string | null;
          relay_receipt: string | null;
          relay_intent: string | null;
        }>(
          `SELECT writer_token,source_position,relay_receipt,relay_intent FROM search.identity_writer
       WHERE partition_no=$1 AND physical_target=$2 AND original_id=$3`,
          [t.partition, t.index, t.id],
        )
      ).rows[0]!;
    const lost = new Error('Injected allocation lookup loss after a validated bulk response');
    let wrote = false;
    await expect(
      relay({
        ...f.search,
        async bulk<T>(...args: Parameters<typeof f.search.bulk>) {
          const result = await f.search.bulk<T>(...args);
          wrote = true;
          return result;
        },
        async request<T>(...args: Parameters<typeof f.search.request>) {
          if (wrote && args[0] === 'GET' && args[1] === `/${t.index}`) throw lost;
          return f.search.request<T>(...args);
        },
      }).run(t.partition),
    ).rejects.toBe(lost);
    const retained = await row();
    if (!dirty) {
      // Pre-feature successful bulk receipts carry only op, external version and the validated engine item.
      // Even the oldest form without an intent can establish the rank from that exact refresh-visible version.
      await f.admin.query(
        'UPDATE search.identity_writer SET relay_intent=NULL WHERE partition_no=$1 AND physical_target=$2 AND original_id=$3',
        [t.partition, t.index, t.id],
      );
      if (mode === 'build after receipt') dirty = await admitTypeCollectionRank(t);
    }
    const readDirty = () => dirty?.();
    expect(await readDirty()).toBeUndefined();
    const receipt = JSON.parse(retained.relay_receipt!);
    expect(receipt.bulk.items[0].index).toMatchObject({
      _id: t.id,
      _index: t.index,
      _version: Number(receipt.version),
    });
    expect(retained.relay_intent).toBeString();
    expect(retained.source_position).toBeNull();
    expect(await checkpoint(t)).toBe(0n);
    if (mode === 'closed') {
      const writer = createSearchWriterGuard({
        ...f.options(t.prefix, f.search),
        ...t,
        recoverRelayEnrollment: true,
      });
      const barrier = await writer.closeGeneration(t.partition);
      expect(barrier.ordinary).toBe('draining');
      await expect(relay().run(t.partition)).rejects.toThrow('Search generation is closed to writer enrollment');
      expect((await writer.adoptGenerationPublicationBarrier(barrier.locator)).ordinary).toBe('drained');
      expect(await row()).toEqual({
        writer_token: null,
        source_position: receipt.version,
        relay_receipt: null,
        relay_intent: null,
      });
      expect(await checkpoint(t)).toBe(0n);
      return;
    }
    let replayed = false;
    const retrySearch = {
      ...f.search,
      async bulk<T>(...args: Parameters<typeof f.search.bulk>) {
        const next = await row();
        expect(next.writer_token).not.toBe(retained.writer_token);
        expect(next.source_position).toBe(receipt.version);
        expect(await readDirty()).toMatchObject({
          source_position: receipt.version,
          rank: { subjectType: 'schema:Book' },
        });
        expect(next.relay_receipt).toBeNull();
        replayed = true;
        return f.search.bulk<T>(...args);
      },
    };
    if (mode === 'previous writer') {
      const previousSql = await Bun.file(
        new URL('./support/previous-identity-writer-settle.sql.txt', import.meta.url),
      ).text();
      const previousPool = createPool(process.env.DATABASE_URL!);
      let previousSettlements = 0;
      previousPool.on('connect', (client) => {
        client.query = new Proxy(client.query, {
          apply(query, receiver, args) {
            const statement = args[0];
            const sql = typeof statement === 'string' ? statement : statement.text;
            if (!replayed && sql.includes('/* search:identity-writer:settle */')) {
              previousSettlements++;
              args[0] = typeof statement === 'string' ? previousSql : { ...statement, text: previousSql };
            }
            return Reflect.apply(query, receiver, args);
          },
        });
      });
      try {
        await relay(retrySearch, previousPool).run(t.partition);
      } finally {
        await previousPool.end();
      }
      expect(previousSettlements).toBe(1);
    } else if (mode === 'build during readback') {
      await withQueryAccounting(
        {
          connection: (dispatch) => dispatch(),
          async query(sql, _operands, dispatch) {
            const result = await dispatch();
            if (!dirty && sql.includes('AS needs_rank_readback')) dirty = await admitTypeCollectionRank(t);
            return result;
          },
        },
        () => relay(retrySearch).run(t.partition),
      );
      expect(dirty).toBeDefined();
    } else {
      await relay(retrySearch).run(t.partition);
    }
    expect(replayed).toBe(true);
    const settled = await row();
    expect(settled.writer_token).toBeNull();
    expect(settled.relay_receipt).toBeNull();
    expect(settled.relay_intent).toBeNull();
    expect(BigInt(settled.source_position!)).toBeGreaterThan(BigInt(receipt.version));
    expect(await checkpoint(t)).toBeGreaterThan(0n);
  },
  60_000,
);

test.each([
  [false, false],
  [false, true],
  [true, false],
  [true, true],
])(
  'Subject runner drains an admitted bulk during shutdown with parked transport=%s and response lost=%s',
  async (parked, lost) => {
    const key = crypto.randomUUID();
    const t = await target(subjectTarget(f.routeKey, f.accountId, key).id);
    const baseline = recoverableSubjectRelay(t);
    let warmed = await baseline.run(t.partition);
    while (warmed.status === 'read' && warmed.envelopes > 0) warmed = await baseline.run(t.partition);
    expect(warmed.status).toBe('read');
    t.id = (await postBook(key, t.id)).id;
    const entered = Promise.withResolvers<void>();
    const release = Promise.withResolvers<void>();
    const row = () => ordinaryRelayWriter(t);
    let sent: { version: string; intent: string } | undefined;
    let writes = 0;
    const lease = new AsyncLocalStorage<boolean>();
    const schedule: RelayScheduleObservation[] = [];
    const projection: RelayProjectionObservation[] = [];
    let eventsBeforeBulk = 0;
    const transport = {
      ...f.search,
      async bulk<T>(lines: readonly unknown[], options?: Parameters<typeof f.search.bulk>[1]) {
        const beforeSend = schedule.length;
        const hasLease = lease.getStore() === true;
        const items = await f.search.bulk<{ items: { index?: { _id: string; _version: number } }[] }>(lines, options);
        const item = items.items.find(({ index }) => index?._id === t.id)?.index;
        if (item) {
          expect(hasLease).toBe(false);
          expect(lines).toHaveLength(2);
          const document = lines[1] as SubjectDocument | undefined;
          if (document?.id !== t.id) throw new Error('The admitted Subject lacks its sent document');
          writes++;
          sent = {
            version: String(item._version),
            intent: subjectRelayIntent({ op: 'index', id: t.id, version: BigInt(item._version), document }),
          };
          eventsBeforeBulk = beforeSend;
          entered.resolve();
          await release.promise;
          options?.signal?.throwIfAborted();
          if (lost) throw new Error('Injected response loss after native bulk');
        }
        return items as T;
      },
    };
    const runner = await withQueryAccounting(
      { connection: (dispatch) => lease.run(true, dispatch), query: (_sql, _operands, dispatch) => dispatch() },
      () =>
        withSubjectScheduleObservation(
          (event) => schedule.push(event),
          () =>
            startSearchIndexing({
              ...f.options(t.prefix, transport),
              concurrency: 1,
              ...(parked && { maxSubjectTransportHomes: 'concurrency' as const }),
            }),
          (event) => projection.push(event),
        ),
    );
    const timer = setTimeout(() => entered.reject(new Error('Subject relay did not reach native bulk')), 20_000);
    try {
      await entered.promise;
      if (!sent) throw new Error('The Subject engine did not acknowledge its original action');
      const dispatched = await row();
      expect(dispatched).toMatchObject({
        dispatch_state: 'dispatched',
        writer_token: expect.any(String),
        relay_intent: sent.intent,
        relay_receipt: null,
        relay_rejected_action: null,
        source_position: null,
        visible_transaction_id: null,
      });
      const before = await checkpoint(t);
      const prior = schedule.slice(0, eventsBeforeBulk).filter((event) => event.consumer === t.consumer);
      const claim = prior.findLast((event) => event.kind === 'claim' && event.partition === t.partition);
      if (claim?.kind !== 'claim') throw new Error('Subject home was not claimed before sending its bulk');
      const grants = new Set([claim.sequence]);
      const resumptions = [];
      let priorClaim = claim;
      while (priorClaim.parkedGrantSequence !== undefined) {
        resumptions.unshift(priorClaim.transportPhase ?? 'transport');
        const previous = prior.find(
          (event) =>
            event.kind === 'claim' &&
            event.session === priorClaim.session &&
            event.partition === priorClaim.partition &&
            event.sequence === priorClaim.parkedGrantSequence,
        );
        if (previous?.kind !== 'claim' || previous.sequence >= priorClaim.sequence)
          throw new Error('A resumed Subject grant has no earlier claim');
        grants.add(previous.sequence);
        priorClaim = previous;
      }
      // Allocation always precedes the Source read. Analysis can finish
      // either side of Listing. Only its unfinished tail may yield again.
      const expected = parked ? ['transport'] : [];
      if (parked && claim.transportPhase === 'inputs') expected.push('inputs');
      expect(resumptions).toEqual(expected);
      expect(grants.size).toBe(1 + expected.length);
      const applying = projection.findLast(
        (event) =>
          event.session === claim.session &&
          event.consumer === t.consumer &&
          event.partition === t.partition &&
          grants.has(event.grantSequence) &&
          event.progress.phase === 'apply',
      );
      if (!applying) throw new Error('The transported Subject lacks its projection batch');
      const afterApplyStarted = () =>
        projection.filter(
          (event) =>
            event.session === applying.session &&
            event.consumer === applying.consumer &&
            event.partition === applying.partition &&
            event.batch === applying.batch &&
            event.sequence > applying.sequence,
        );
      expect(BigInt(claim.through)).toBeGreaterThan(before);
      expect(
        prior.some(
          (event) =>
            event.kind === 'scan' &&
            event.session === claim.session &&
            event.sequence < claim.sequence &&
            event.homes.some((home) => home.partition === t.partition && home.through === claim.through),
        ),
      ).toBe(true);
      const sameTurn = (event: RelayScheduleObservation) =>
        event.consumer === t.consumer && event.session === claim.session && event.sequence > claim.sequence;
      const released = (event: RelayScheduleObservation) =>
        event.kind === 'release' && sameTurn(event) && event.partition === t.partition;
      const reclaimed = (event: RelayScheduleObservation) =>
        event.kind === 'claim' && sameTurn(event) && event.partition === t.partition;
      const earlyReleases = prior.filter(released);
      expect(earlyReleases).toHaveLength(parked ? 1 : 0);
      if (parked) expect(earlyReleases[0]).toMatchObject({ outcome: 'parked' });
      const beforeShutdown = schedule.length;
      const closing = observe(runner.stop());
      const reset = schedule
        .slice(beforeShutdown)
        .find((event) => event.kind === 'reset' && event.consumer === t.consumer && event.session === claim.session);
      if (!reset) throw new Error('Subject schedule did not reset when shutdown began');
      const queued = await runCommand(f.pool, { maintenance: true, partition: t.partition }, async () => ({
        value: null,
        events: [{ type: 'com.rezics.subject.created.v1', subject: t.id, data: { id: t.id } }],
      }));
      expect(await checkpoint(t)).toBe(before);
      expect(await row()).toEqual(dispatched);
      expect(closing.state.settled).toBe(false);
      expect(schedule.filter(released)).toEqual(earlyReleases);
      expect(schedule.filter(reclaimed)).toHaveLength(0);
      expect(afterApplyStarted()).toHaveLength(0);
      release.resolve();
      expect(await closing.outcome).toEqual({ ok: true });
      expect(writes).toBe(1);
      const releases = schedule.filter(released);
      expect(releases).toHaveLength(parked ? 2 : 1);
      const finalRelease = releases.at(-1)!;
      expect(finalRelease).toMatchObject({ outcome: lost ? 'failed' : 'read' });
      expect(finalRelease.sequence).toBeGreaterThan(reset.sequence);
      const nextClaims = schedule.filter(reclaimed);
      expect(nextClaims).toHaveLength(parked ? 1 : 0);
      if (parked) {
        const resumed = nextClaims[0]!;
        expect(resumed).toMatchObject({ resumed: true, parkedGrantSequence: claim.sequence, through: claim.through });
        expect(resumed.sequence).toBeGreaterThan(reset.sequence);
        expect(resumed.sequence).toBeLessThan(finalRelease.sequence);
      }
      const completingGrant = nextClaims[0] ?? claim;
      const phases = afterApplyStarted();
      expect(phases.map(({ progress }) => progress.phase)).toEqual(
        lost ? [] : ['apply_complete', 'checkpoint', 'checkpoint_advanced'],
      );
      expect(
        phases.every((event) => event.grantSequence === completingGrant.sequence && event.atMs >= completingGrant.atMs),
      ).toBe(true);
      if (lost) {
        expect(await row()).toEqual(dispatched);
        expect(await checkpoint(t)).toBe(before);
      } else {
        const settled = await row();
        expect(settled).toMatchObject({
          writer_token: null,
          dispatch_state: 'settled',
          source_position: sent.version,
          relay_intent: null,
          relay_receipt: null,
          relay_rejected_action: null,
          writer_transaction_id: dispatched?.writer_transaction_id,
          visible_transaction_id: expect.any(String),
        });
        expect(settled?.visible_transaction_id).toBe(settled?.settled_transaction_id);
        const after = await checkpoint(t);
        expect(after).toBeGreaterThan(before);
        expect(after).toBeLessThan(queued.position);
      }
    } finally {
      clearTimeout(timer);
      release.resolve();
      await runner.stop();
    }
  },
  60_000,
);

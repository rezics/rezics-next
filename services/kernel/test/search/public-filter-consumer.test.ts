import { createPublicFilterSourceBinding } from '../../src/semantic/public-filter-source-binding.ts';
import { enrollAccountDiscoveryHome, enrollNewAccountDiscoveryHomes } from '../../src/access/adapters/index.ts';
import type { PoolClient } from 'pg';
import { CATALOGUE_TEXT_SCOPE, publicFilterCoverageKey } from '../../src/semantic/public-filter-coverage-keys.ts';
import { maintainPublicFilterCoverageHome } from '../../src/semantic/public-filter-coverage-maintenance.ts';
import { expect, test } from 'bun:test';
import { systemClock } from '../../src/clock.ts';
import { releaseDigest } from '@rezics/definitions';
import { randomUUID } from 'node:crypto';
import { accessCommandAuthorization } from '../../src/request/access.ts';
import { routeOf, partitionOf } from '../../src/route/route.ts';
import { batchCommand } from '../../src/semantic/bulk.ts';
import { ensureAccountAgent } from '../../src/semantic/account-agents.ts';
import { activeRelease, GLOBAL_CONTEXT } from '../../src/semantic/definitions.ts';
import { tupleRoute } from '../../src/content/imported-contract.ts';
import { DEFAULT_REQUEST_DEADLINE_MS } from '../../src/command/command.ts';
import { deadlineFor } from '../../src/request/deadline.ts';
import { admitFilter, type FilterDocument } from '@rezics/filter';
import { parseText } from '../../src/search/text.ts';
import { compileFilter } from '../../src/search/filter.ts';
import { createOpenSearch } from '../../src/search/opensearch.ts';
import { encodePublicFilterNativeState } from '../../src/search/public-filter-custody.ts';
import { createSearchWriterGuard } from '../../src/search/writer-guard.ts';
import { createRatedSubjectSource } from '../../src/search/rated-source.ts';
import { subjectConsumer } from '../../src/search/consumer-name.ts';
import { subjectListingSource } from '../../src/library/listing-counts.ts';
import type {
  PublicFilterConsumerCaptureInput,
  PublicFilterConsumerJob,
  PublicFilterConsumerOperations,
  PublicFilterConsumerRefill,
  PublicFilterQueriedObservation,
} from '../../src/search/public-filter-consumer-contract.ts';
import { capture, costOf, isControlStatement, withoutCatalogStatements, type Capture } from '../support/growth.ts';
import {
  assertPageCapture,
  capturedConsumer,
  complete,
  capturedStep,
  fixture,
  head,
  home,
  nativeProducer,
  statement,
} from '../semantic/support/public-filter-source.ts';
import { openPublicFilterCoveragePage } from '../../src/search/public-filter-coverage-page.ts';
import { createPublicFilterConsumerFixture } from './support/public-filter-consumer.ts';

const context = () => ({ deadline: deadlineFor(DEFAULT_REQUEST_DEADLINE_MS) });
const positive = (author: string): PublicFilterConsumerCaptureInput => ({
  sort: 'id',
  size: 20,
  text: undefined,
  filterDocument: { statement: { property: 'schema:author', in: [author] } },
});
const negative = (author: string): PublicFilterConsumerCaptureInput => ({
  sort: 'name',
  size: 20,
  text: undefined,
  filterDocument: {
    and: [{ type: { in: ['schema:Book'] } }, { not: { statement: { property: 'schema:author', in: [author] } } }],
  },
});

async function setup(configure?: (f: Awaited<ReturnType<typeof fixture>>) => Promise<void>) {
  const { publicFilterSource } = await nativeProducer();
  const f = await fixture();
  try {
    await configure?.(f);
    const source = publicFilterSource(f.config);
    const url = process.env.OPENSEARCH_URL;
    if (!url) throw new Error('OPENSEARCH_URL must name the configured native engine');
    const search = createOpenSearch(url);
    const consumer = await createPublicFilterConsumerFixture({
      pool: f.db.pool,
      source,
      binding: createPublicFilterSourceBinding(f.db.pool, f.config.routeKey, f.config.access),
      search,
      clock: systemClock,
      context: context(),
      meaning: f.meaning,
    });
    return {
      f,
      source,
      binding: createPublicFilterSourceBinding(f.db.pool, f.config.routeKey, f.config.access),
      search,
      consumer,
      operations: consumer.operations,
      async close() {
        try {
          await consumer.close();
        } finally {
          await f.close();
        }
      },
    };
  } catch (error) {
    await f.close();
    throw error;
  }
}
type Native = Awaited<ReturnType<typeof setup>>;

async function settle(n: Native, job: PublicFilterConsumerJob) {
  // Finite small native fixture. Each retry uses ONLY the retained job, never supplied repair truth.
  for (let step = 0; step < 256; step++) {
    const result = await capturedStep(n.f.db, () => n.operations.repairStep(job, context()));
    expect(['progress', 'settled']).toContain(result.status);
    if (result.status === 'settled') return;
  }
  throw new Error('Finite native consumer repair did not finish');
}
async function captured(n: Native, plan: PublicFilterConsumerCaptureInput, snapshot: 'pit' | 'prepared' = 'pit') {
  for (let step = 0; step < 256; step++) {
    const result = await n.operations.capture({ plan, snapshot }, context());
    expect(['captured', 'preparing']).toContain(result.status);
    if (result.status === 'captured') {
      expect(result.queried.consumer.physicalTarget).toBe(n.consumer.physicalTarget);
      expect(result.queried.consumer.incarnation).toBe(await n.consumer.incarnation());
      expect(result.queried.consumer.meaningDigest).toBe(n.f.meaning.digest);
      expect(result.queried.consumer.readDefinition).toBeString();
      expect(result.queried.consumer.readDefinition!.length).toBeGreaterThan(0);
      expect(result.queried.snapshot.kind).toBe(snapshot);
      return result;
    }
    if (result.status === 'preparing') await settle(n, result.repair);
  }
  throw new Error('Finite native consumer capture did not finish');
}
async function status(
  operations: PublicFilterConsumerOperations,
  queried: PublicFilterQueriedObservation,
  execution?: string,
) {
  const result = await operations.readStatus({ queried, ...(execution ? { execution } : {}) }, context());
  expect(result.status).toBe('observed');
  if (result.status !== 'observed') throw new Error(`Native persisted status ${result.status}`);
  return result;
}
async function execute(n: Native, queried: PublicFilterQueriedObservation) {
  const result = await n.operations.query(queried, context());
  expect(result.status).toBe('queried');
  if (result.status !== 'queried') throw new Error(`Native immutable query ${result.status}`);
  expect(result.queried.consumer).toEqual(queried.consumer);
  expect(result.queried.snapshot.observation).toBe(queried.snapshot.observation);
  return result;
}
async function measuredQuery(n: Native, queried: PublicFilterQueriedObservation, refill?: PublicFilterConsumerRefill) {
  return capture(
    n.f.db,
    async () => {
      const query = await n.operations.query(queried, context(), refill);
      if (query.status !== 'queried') return { status: 'withheld' as const, query };
      expect(query.queried.consumer).toEqual(queried.consumer);
      expect(query.queried.snapshot.observation).toBe(queried.snapshot.observation);
      return {
        status: 'queried' as const,
        query,
        final: await status(n.operations, query.queried, query.execution),
      };
    },
    { includeBackends: true },
  );
}
async function liveDocument(n: Native, subject: string) {
  return (
    await n.search.request<{ _version: number; _source: { statements: string[] } }>(
      'GET',
      `/${n.consumer.physicalTarget}/_doc/${subject}`,
    )
  ).body;
}

test('native queried observation retains the physical incarnation and immutable query across refresh-visible local and foreign repair', async () => {
  const n = await setup();
  try {
    const author = await n.f.create();
    const book = await n.f.create('schema:Book', { 'schema:author': [statement('schema:author', author)] });
    const local = await complete(n.f, n.source, book);
    const candidate = local.records.find((row) => row.statement.property.id === 'schema:author')!.candidate;
    const plan = positive(author);
    const initial = await captured(n, plan);
    const old = structuredClone(initial.queried);
    const first = await execute(n, old);
    expect(first.result.hits.map((hit) => hit.id)).toEqual([book]);
    const covered = (await status(n.operations, old)).covered;
    // Mutating a caller object cannot change the retained plan, meaning or snapshot.
    Object.assign(plan, { filter: { match_none: {} }, filterDocument: { type: { in: ['schema:Person'] } } });
    const repeated = await execute(n, first.queried);
    expect(repeated.result.hits.map((hit) => hit.id)).toEqual([book]);
    await n.f.post(`/v1/subjects/${book}/candidates/${candidate}:hide`, { reason: 'Local selected fact reduction' });
    await settle(n, initial.repair);
    const fresh = await captured(n, positive(author));
    expect((await execute(n, fresh.queried)).result.hits).toEqual([]);
    expect((await status(n.operations, old)).covered).toEqual(covered);
    expect((await status(n.operations, old, first.execution)).blocking.length).toBeGreaterThan(0);
    // A native PIT still contains its original result, even though public disclosure now blocks.
    expect(old.snapshot.kind).toBe('pit');
    if (old.snapshot.kind !== 'pit') throw new Error('Expected native PIT');
    const raw = await n.search.request<{
      timed_out: boolean;
      _shards: { failed: number };
      hits: { hits: { _id: string }[] };
    }>('POST', '/_search', {
      size: 20,
      pit: {
        id: repeated.queried.snapshot.kind === 'pit' ? repeated.queried.snapshot.pit : old.snapshot.pit,
        keep_alive: '1m',
      },
      query: compileFilter(positive(author).filterDocument!, { prefix: 'f', relationOverflow: true }).query,
    });
    expect(raw.body.timed_out).toBe(false);
    expect(raw.body._shards.failed).toBe(0);
    expect(raw.body.hits.hits.map((hit) => hit._id)).toEqual([book]);

    const foreign = await n.f.create();
    const dependent = await n.f.create('schema:Book', { 'schema:author': [statement('schema:author', foreign)] });
    const prepared = await captured(n, positive(foreign), 'prepared');
    const preparedResult = await execute(n, prepared.queried);
    expect(preparedResult.result.hits.map((hit) => hit.id)).toEqual([dependent]);
    const preparedCut = (await status(n.operations, prepared.queried)).covered;
    const before = await liveDocument(n, dependent);
    await n.f.post(`/v1/subjects/${foreign}:hide`, { reason: 'Foreign target reduction' });
    await settle(n, prepared.repair);
    const after = await liveDocument(n, dependent);
    expect(after._version).toBeGreaterThan(before._version);
    expect(after._source.statements).not.toContain(`schema:author=${foreign}`);
    expect((await status(n.operations, prepared.queried)).covered).toEqual(preparedCut);
    expect((await status(n.operations, prepared.queried, preparedResult.execution)).blocking.length).toBeGreaterThan(0);
    expect((await execute(n, (await captured(n, positive(foreign), 'prepared')).queried)).result.hits).toEqual([]);

    await n.consumer.recreate();
    for (const queried of [old, prepared.queried]) {
      const stale = await n.operations.readStatus({ queried }, context());
      expect(stale.status).toBe('unready');
      if (stale.status === 'unready') expect(stale.reason).toBe('incarnation_changed');
      expect((await n.operations.query(queried, context())).status).not.toBe('queried');
    }
    const replacement = await captured(n, positive(author));
    expect(replacement.queried.consumer.incarnation).not.toBe(old.consumer.incarnation);
    expect(replacement.queried.consumer.consumerGeneration).not.toBe(old.consumer.consumerGeneration);
    expect(n.consumer.engineResponses()).toBeGreaterThan(0);
  } finally {
    await n.close();
  }
}, 600_000);

test('native tuple and consent reductions repair their dependent source keys before acknowledgement', async () => {
  const n = await setup();
  try {
    const author = await n.f.create();
    const book = await n.f.create('schema:Book');
    const origin = {
      source: 'openlibrary',
      external_id: randomUUID(),
      field_group: 'facts' as const,
      record_revision: 'unversioned',
      digest: 'e'.repeat(64),
      converter_revision: 'openlibrary@1',
    };
    const read = { pool: n.f.db.pool, ...context() };
    const actor = await n.f.config.access.authenticate(n.f.real.bearer('editor'), read);
    if (actor.kind !== 'account') throw new Error('Expected actual authenticated native editor');
    const authorization = await accessCommandAuthorization(
      n.f.config.access,
      actor,
      'statement:propose',
      { route: 0, id: GLOBAL_CONTEXT },
      read,
      () => new Error('Native imported proposal denied'),
    );
    const proposed = await batchCommand(n.f.db.pool, {
      actor,
      authorization,
      route: routeOf(book)!,
      release: { digest: n.f.meaning.digest, release: n.f.meaning.release },
      deadline: read.deadline,
      clock: systemClock,
      command: {
        op: 'propose',
        key: randomUUID(),
        source: origin,
        subject: book,
        statement: {
          property: { id: 'schema:author' },
          value: { type: 'value', content: author },
          references: [
            {
              parts: [
                { property: { id: 'schema:url' }, value: { type: 'value', content: 'https://example.test/import' } },
              ],
            },
          ],
        },
      },
    });
    expect(proposed.status).toBe(201);
    if (!('candidate' in proposed.value)) throw new Error('Expected native imported candidate');
    const candidate = proposed.value.candidate;
    await n.f.post(`/v1/subjects/${book}/candidates/${candidate}:accept`, {
      context: GLOBAL_CONTEXT,
      expected_head: null,
    });
    await n.f.post(`/v1/subjects/${book}:adopt`, {
      context: GLOBAL_CONTEXT,
      property: 'schema:author',
      target: author,
      mode: 'replace',
      selection: [{ candidate, rank: 'normal' }],
      expected_head: null,
    });
    const initial = await captured(n, positive(author));
    const started = await execute(n, initial.queried);
    expect(started.result.hits.map((hit) => hit.id)).toEqual([book]);
    const before = await liveDocument(n, book);
    await n.f.post('/v1/sourceFences:takedown', {
      source: origin.source,
      externalId: origin.external_id,
      fieldGroup: 'facts',
      reason: 'Foreign tuple reduction before ordinary relays',
    });
    const reduced = await head(
      n.source,
      partitionOf(tupleRoute(n.f.config.routeKey, origin.source, origin.external_id)),
    );
    expect((await status(n.operations, initial.queried, started.execution)).pending).toContainEqual(reduced);
    await settle(n, initial.repair);
    const after = await liveDocument(n, book);
    expect(after._version).toBeGreaterThan(before._version);
    expect(after._source.statements).not.toContain(`schema:author=${author}`);
    const fresh = await captured(n, positive(author));
    expect((await status(n.operations, fresh.queried)).pending).toEqual([]);
    expect((await execute(n, fresh.queried)).result.hits).toEqual([]);
    expect((await status(n.operations, started.queried, started.execution)).changed).toContainEqual(reduced);
  } finally {
    await n.close();
  }

  const consent = await setup();
  try {
    const agent = await ensureAccountAgent(consent.f.db.pool, {
      account: consent.f.accounts.editor,
      kind: 'person',
      name: 'Native consent owner',
    });
    const pen = await consent.f.create('schema:Organization');
    const candidate = (
      await consent.f.post(`/v1/subjects/${pen}/candidates`, {
        statement: { ...statement('rezics:penNameOf', agent.subject.id), references: [] },
      })
    ).candidate as string;
    await consent.f.post(`/v1/statements/${candidate}/disclose`, {});
    const plan: PublicFilterConsumerCaptureInput = {
      text: undefined,
      filterDocument: { statement: { property: 'rezics:penNameOf', in: [agent.subject.id] } },
      sort: 'id',
      size: 20,
      filter: compileFilter(
        {
          statement: {
            property: 'rezics:penNameOf',
            in: [agent.subject.id],
          },
        },
        { prefix: 'f', relationOverflow: true },
      ).query,
    };
    const initial = await captured(consent, plan);
    const started = await execute(consent, initial.queried);
    expect(started.result.hits.map((hit) => hit.id)).toEqual([pen]);
    await consent.f.post(`/v1/statements/${candidate}/retract`, {});
    const reduced = await head(consent.source, home(pen));
    expect((await status(consent.operations, initial.queried, started.execution)).pending).toContainEqual(reduced);
    await settle(consent, initial.repair);
    const fresh = await captured(consent, plan);
    expect((await status(consent.operations, fresh.queried)).pending).toEqual([]);
    expect((await execute(consent, fresh.queried)).result.hits).toEqual([]);
    expect((await status(consent.operations, started.queried, started.execution)).changed).toContainEqual(reduced);
  } finally {
    await consent.close();
  }
}, 600_000);

test('native query revalidation detects a reduction even when repair is acknowledged before final disclosure', async () => {
  const n = await setup();
  try {
    const author = await n.f.create();
    const book = await n.f.create('schema:Book', { 'schema:author': [statement('schema:author', author)] });
    const projected = await complete(n.f, n.source, book);
    const candidate = projected.records.find((row) => row.statement.property.id === 'schema:author')!.candidate;
    const observation = await captured(n, negative(author));
    const started = Promise.withResolvers<Awaited<ReturnType<typeof execute>>>();
    const repaired = Promise.withResolvers<void>();
    // Bound fixture coordination; context() keeps every native deadline unchanged, including after this wait.
    const timer = setTimeout(() => {
      const error = new Error('Native ACK-before-final fixture barrier timed out');
      started.reject(error);
      repaired.reject(error);
    }, 60_000);
    // Observe early failures even while the outside controller is doing native fixture work.
    void started.promise.catch(() => {});
    void repaired.promise.catch(() => {});
    const measured = capture(
      n.f.db,
      async () => {
        try {
          const start = await execute(n, observation.queried);
          started.resolve(start);
          await repaired.promise;
          return { start, final: await status(n.operations, start.queried, start.execution) };
        } catch (error) {
          started.reject(error);
          throw error;
        }
      },
      { includeBackends: true },
    );
    // Capture can fail before invoking its callback (for example, on native instrumentation setup).
    // Release the controller with that original failure instead of waiting for the barrier timeout.
    void measured.catch((error: unknown) => started.reject(error));
    try {
      const start = await started.promise;
      // No candidates to recheck: a stale negative exclusion still discloses the removed fact.
      expect(start.result.hits).toEqual([]);
      const before = await head(n.source, home(book));
      await n.f.post(`/v1/subjects/${book}/candidates/${candidate}:hide`, { reason: 'Reduction AFTER query start' });
      const reduction = await head(n.source, home(book));
      expect(reduction.position > before.position).toBe(true);
      // The controller stays outside the measured async scope. Its native SQL is background, not page work.
      // A nested capturedStep on this same database would replace/fail the inclusive page capture.
      const preparationCosts: Awaited<ReturnType<PublicFilterConsumerOperations['repairStep']>>['cost'][] = [];
      async function repair(job: PublicFilterConsumerJob) {
        for (let step = 0; step < 256; step++) {
          const result = await n.operations.repairStep(job, context());
          preparationCosts.push(result.cost);
          expect(['progress', 'settled']).toContain(result.status);
          for (const value of Object.values(result.cost)) expect(Number.isSafeInteger(value) && value >= 0).toBe(true);
          expect(result.cost.inputKeys).toBeLessThanOrEqual(1000);
          expect(result.cost.candidates).toBeLessThanOrEqual(result.cost.inputKeys);
          expect(result.cost.accessPoints + result.cost.dependencyPoints).toBeLessThanOrEqual(
            8 * result.cost.inputKeys,
          );
          expect(result.cost.resultWrites).toBeLessThanOrEqual(1000);
          expect(result.cost.frontierWrites).toBeLessThanOrEqual(1);
          expect(result.cost.engineSearches).toBeLessThanOrEqual(4);
          if (result.status === 'settled') return;
        }
        throw new Error('Finite native consumer repair did not finish');
      }
      await repair(observation.repair);
      // Preserve fresh capture/preparation and native identity checks in the controller's background scope.
      let fresh: Awaited<ReturnType<typeof captured>> | undefined;
      for (let step = 0; step < 256; step++) {
        const result = await n.operations.capture({ plan: negative(author), snapshot: 'pit' }, context());
        expect(['captured', 'preparing']).toContain(result.status);
        if (result.status === 'captured') {
          expect(result.queried.consumer.physicalTarget).toBe(n.consumer.physicalTarget);
          expect(result.queried.consumer.incarnation).toBe(await n.consumer.incarnation());
          expect(result.queried.consumer.meaningDigest).toBe(n.f.meaning.digest);
          expect(result.queried.consumer.readDefinition).toBeString();
          expect(result.queried.consumer.readDefinition!.length).toBeGreaterThan(0);
          expect(result.queried.snapshot.kind).toBe('pit');
          fresh = result;
          break;
        }
        if (result.status === 'preparing') await repair(result.repair);
      }
      if (!fresh) throw new Error('Finite native consumer capture did not finish');
      expect((await execute(n, fresh.queried)).result.hits.map((hit) => hit.id)).toEqual([book]);
      expect((await status(n.operations, fresh.queried)).pending).toEqual([]);
      // Final runs AFTER native repair, refresh and persisted ACK, against the ORIGINAL execution.
      repaired.resolve();
      const { value, capture: whole } = await measured;
      const final = value.final;
      expect(final.pending).toEqual([]);
      expect(final.changed).toContainEqual(reduction);
      expect(final.blocking).toContainEqual({ head: reduction, phase: 'changed', scope: 'filter_or_order' });
      expect(final.queried.snapshot.observation).toBe(observation.queried.snapshot.observation);

      const operation = (text: string) =>
        /^\s*\/\* semantic\.(privacy-start|privacy-final|own-rows) \*\//.exec(text)?.[1];
      const coverageStatement = (text: string) => ['privacy-start', 'privacy-final'].includes(operation(text) ?? '');
      const evidence = new URL('../../../../.temp/goal/public-filter-consumer-ack-before-final.json', import.meta.url);
      // Retain the inclusive native evidence even when attribution itself fails.
      await Bun.write(evidence, JSON.stringify({ whole, preparationCosts }));
      expect(whole.statementBackends).toHaveLength(whole.statements.length);
      expect(whole.planBackends).toHaveLength(whole.plans.length);
      expect(whole.requestBytes).toHaveLength(whole.statements.length);
      expect(whole.responseBytes).toHaveLength(whole.statements.length);
      expect(whole.statementErrors).toEqual(whole.statements.map(() => null));
      const statements = whole.statements.flatMap((text, i) => (coverageStatement(text) ? [i] : []));
      const plans = whole.plans.flatMap((document, i) => {
        const entries: unknown[] = Array.isArray(document) ? document : [document];
        return entries.flatMap((entry) => {
          if (typeof entry !== 'object' || entry === null || !('Query Text' in entry))
            throw new Error('Native plan is missing Query Text for operation attribution');
          const text = entry['Query Text'];
          if (typeof text !== 'string') throw new Error('Native plan Query Text must be SQL');
          return [{ document: entry, text, backend: whole.planBackends?.[i] }];
        });
      });
      const coveragePlans = plans.filter(({ text }) => coverageStatement(text));
      const coverage: Capture = {
        statements: statements.map((i) => whole.statements[i]!),
        plans: coveragePlans.map(({ document }) => document),
        requestBytes: statements.map((i) => whole.requestBytes![i]!),
        responseBytes: statements.map((i) => whole.responseBytes![i]!),
        statementErrors: statements.map((i) => whole.statementErrors![i]!),
        statementBackends: statements.map((i) => whole.statementBackends![i]),
        planBackends: coveragePlans.map(({ backend }) => backend),
      };
      await Bun.write(evidence, JSON.stringify({ whole, coverage, preparationCosts }));
      // Match occurrences, not distinct SQL. This also checks own-row and unclassified bookkeeping plans.
      const key = (text: string, backend: number | undefined) => JSON.stringify([backend, text]);
      expect(plans.map(({ text, backend }) => key(text, backend)).sort()).toEqual(
        whole.statements
          .flatMap((text, i) => (isControlStatement(text) ? [] : [key(text, whole.statementBackends![i])]))
          .sort(),
      );
      expect(coverage.statements.map(operation).sort()).toEqual(['privacy-final', 'privacy-start']);
      for (const text of whole.statements.filter((text) => operation(text) !== undefined)) {
        const rest = text.replace(/^\s*\/\* semantic\.(privacy-start|privacy-final|own-rows) \*\//, '');
        expect(operation(rest), 'Exactly one leading semantic operation annotation is required').toBeUndefined();
      }
      const privacy = costOf(coverage);
      expect(privacy.plans).toBe(coverage.statements.length);
      expect(privacy.statements).toBe(coverage.statements.length);
      expect(privacy.statements).toBeLessThanOrEqual(2);
      const behindHomes = new Set(final.pending.map((head) => head.partition));
      const changedHomes = new Set(final.changed.map((head) => head.partition));
      expect(privacy.rows).toBeLessThanOrEqual(64 + 2 * (behindHomes.size + changedHomes.size));

      const work = costOf(whole);
      const candidates = value.start.cost.candidates + final.cost.candidates;
      for (const cost of [value.start.cost, final.cost])
        for (const count of Object.values(cost)) expect(Number.isSafeInteger(count) && count >= 0).toBe(true);
      expect(candidates).toBeLessThanOrEqual(Math.min(600, 6 * 20 + 3));
      expect(
        value.start.cost.accessPoints +
          value.start.cost.dependencyPoints +
          final.cost.accessPoints +
          final.cost.dependencyPoints,
      ).toBeLessThanOrEqual(16 + 8 * candidates);
      expect(value.start.cost.engineSearches + final.cost.engineSearches).toBeLessThanOrEqual(6);
      expect(value.start.cost.outputSlots + final.cost.outputSlots).toBeLessThanOrEqual(20);
      expect(work.rows).toBeLessThanOrEqual(64 + 16 * candidates);
      expect(work.blocks).toBeLessThanOrEqual(6 * (64 + 16 * candidates));
      expect(work.requestBytes).toBeDefined();
      expect(work.responseBytes).toBeDefined();
      expect(work.requestBytes!).toBeLessThanOrEqual(64 * 1024 + 1024 * candidates);
      expect(work.responseBytes!).toBeLessThanOrEqual(16 * 1024 + 4 * 1024 * candidates);
      const charged = withoutCatalogStatements('native ACK-before-final whole read', whole);
      const backends = new Set(whole.statementBackends);
      expect(backends.has(undefined)).toBe(false);
      expect(backends.size).toBeLessThanOrEqual(1);
      for (const backend of backends)
        expect(
          charged.statements.filter((text, i) => charged.statementBackends![i] === backend && !isControlStatement(text))
            .length,
        ).toBeLessThanOrEqual(12);
    } finally {
      repaired.resolve();
      clearTimeout(timer);
      await Promise.allSettled([measured, started.promise, repaired.promise]);
    }
  } finally {
    await n.close();
  }
}, 600_000);

test('native delayed foreign projection blocks a retained page and continuation while an unrelated finite scope remains useful', async () => {
  const n = await setup();
  try {
    const author = await n.f.create();
    const dependentBooks: string[] = [];
    for (let attempt = 0; attempt < 8; attempt++) {
      dependentBooks.push(await n.f.create('schema:Book', { 'schema:author': [statement('schema:author', author)] }));
      if (dependentBooks.length >= 2 && dependentBooks.some((book) => home(book) !== home(author))) break;
    }
    expect(dependentBooks.length).toBeGreaterThanOrEqual(2);
    expect(dependentBooks.some((book) => home(book) !== home(author))).toBe(true);

    const independentBook = await n.f.create('schema:Book', {
      'schema:inLanguage': [statement('schema:inLanguage', 'en')],
    });
    const affected = await captured(n, { ...positive(author), size: 2, pageSize: 1 });
    const unaffected = await captured(n, {
      sort: 'id',
      size: 20,
      pageSize: 1,
      text: undefined,
      filterDocument: { statement: { property: 'schema:inLanguage', in: ['en'] } },
    });

    const started = Promise.withResolvers<Awaited<ReturnType<typeof execute>>>();
    const repaired = Promise.withResolvers<void>();
    const timer = setTimeout(() => {
      const error = new Error('Native delayed foreign projection barrier timed out');
      started.reject(error);
      repaired.reject(error);
    }, 60_000);
    void started.promise.catch(() => {});
    void repaired.promise.catch(() => {});
    const measuredPage = capture(
      n.f.db,
      async () => {
        const page = await execute(n, affected.queried);
        started.resolve(page);
        await repaired.promise;
        return { page, final: await status(n.operations, page.queried, page.execution) };
      },
      { includeBackends: true },
    );
    void measuredPage.catch((error: unknown) => started.reject(error));

    const preparationCosts: Awaited<ReturnType<PublicFilterConsumerOperations['repairStep']>>['cost'][] = [];
    let pendingPageEvidence: unknown;
    let pendingContinuationEvidence: unknown;
    let unrelatedPageEvidence: unknown;
    let completedContinuationEvidence: unknown;
    let delayedHitIds: string[] = [];
    function recordPreparation(cost: (typeof preparationCosts)[number]) {
      preparationCosts.push(cost);
      for (const value of Object.values(cost)) expect(Number.isSafeInteger(value) && value >= 0).toBe(true);
      expect(cost.inputKeys).toBeLessThanOrEqual(1000);
      expect(cost.candidates).toBeLessThanOrEqual(cost.inputKeys);
      expect(cost.accessPoints + cost.dependencyPoints).toBeLessThanOrEqual(8 * cost.inputKeys);
      expect(cost.resultWrites).toBeLessThanOrEqual(1000);
      expect(cost.frontierWrites).toBeLessThanOrEqual(1);
      expect(cost.engineSearches).toBeLessThanOrEqual(4);
    }
    async function finishRepair(job: PublicFilterConsumerJob) {
      for (let step = 0; step < 256; step++) {
        const result = await capturedStep(n.f.db, () => n.operations.repairStep(job, context()));
        expect(['progress', 'settled']).toContain(result.status);
        if (result.status !== 'progress' && result.status !== 'settled')
          throw new Error(`Native background repair ${result.status}`);
        recordPreparation(result.cost);
        if (result.status === 'settled') return;
      }
      throw new Error('Finite native delayed foreign repair did not settle');
    }

    try {
      const page = await started.promise;
      const pageIds = page.result.hits.map((hit) => hit.id);
      expect(pageIds).toHaveLength(2);
      const retainedContinuationId = pageIds[1];
      if (retainedContinuationId === undefined)
        throw new Error('Captured native page did not include its continuation hit');
      expect(pageIds.every((book) => dependentBooks.includes(book))).toBe(true);
      expect(page.window.positions).toHaveLength(2);
      const continuation = {
        execution: page.execution,
        consumed: page.window.positions[0]! + 1,
        size: 1,
      } as const;
      expect(continuation.consumed).toBeLessThan(page.window.examined);

      const beforeHead = await head(n.source, home(author));
      const beforeDocuments = await Promise.all(dependentBooks.map((book) => liveDocument(n, book)));
      for (const document of beforeDocuments) expect(document._source.statements).toContain(`schema:author=${author}`);

      await n.f.post(`/v1/subjects/${author}:hide`, { reason: 'Foreign target privacy reduction' });
      const reduction = await head(n.source, home(author));
      expect(reduction.partition).toBe(home(author));
      expect(reduction.position > beforeHead.position).toBe(true);
      expect(dependentBooks.some((book) => home(book) !== reduction.partition)).toBe(true);

      const gate = n.consumer.arm('write');
      let repairing:
        | Promise<
            | {
                value: Awaited<ReturnType<PublicFilterConsumerOperations['repairStep']>>;
              }
            | { error: unknown }
          >
        | undefined;
      try {
        repairing = n.operations.repairStep(affected.repair, context()).then(
          (value) => ({ value }),
          (error) => ({ error }),
        );
        const reached = await gate.reached;
        expect(reached.stage).toBe('before_send');
        expect(['write', 'bulk_wait_for']).toContain(reached.kind);
        expect(await head(n.source, home(author))).toEqual(reduction);
        const heldDocuments = await Promise.all(dependentBooks.map((book) => liveDocument(n, book)));
        expect(heldDocuments.map((document) => document._version)).toEqual(
          beforeDocuments.map((document) => document._version),
        );
        for (const document of heldDocuments) expect(document._source.statements).toContain(`schema:author=${author}`);

        const snapshot = page.queried.snapshot;
        if (snapshot.kind !== 'pit') throw new Error('Expected retained native PIT for delayed page');
        const oldHits = await n.search.request<{
          timed_out: boolean;
          _shards: { failed: number };
          hits: { hits: { _id: string }[] };
        }>('POST', '/_search', {
          size: 2,
          sort: [{ id: { order: 'asc' } }],
          pit: { id: snapshot.pit, keep_alive: '1m' },
          query: compileFilter(positive(author).filterDocument!, { prefix: 'f', relationOverflow: true }).query,
        });
        expect(oldHits.body.timed_out).toBe(false);
        expect(oldHits.body._shards.failed).toBe(0);
        delayedHitIds = oldHits.body.hits.hits.map((hit) => hit._id);
        expect(delayedHitIds.sort()).toEqual(pageIds.slice().sort());

        const pendingPage = await measuredQuery(n, page.queried);
        pendingPageEvidence = { capture: pendingPage.capture, value: pendingPage.value };
        if (pendingPage.value.status === 'queried') {
          const query = pendingPage.value.query;
          const final = pendingPage.value.final;
          await assertPageCapture('public-filter-delayed-page-pending', pendingPage.capture, query, final, 1);
          expect(query.result.hits.map((hit) => hit.id)).toEqual(pageIds);
          expect(final.pending).toContainEqual(reduction);
          expect(final.blocking).toContainEqual({ head: reduction, phase: 'pending', scope: 'filter_or_order' });
        } else {
          expect(pendingPage.value.query.status).toBe('preparing');
        }

        const pendingContinuation = await measuredQuery(n, page.queried, continuation);
        pendingContinuationEvidence = { capture: pendingContinuation.capture, value: pendingContinuation.value };
        if (pendingContinuation.value.status === 'queried') {
          const query = pendingContinuation.value.query;
          const final = pendingContinuation.value.final;
          await assertPageCapture(
            'public-filter-delayed-continuation-pending',
            pendingContinuation.capture,
            query,
            final,
            1,
          );
          expect(query.result.hits.map((hit) => hit.id)).toEqual([retainedContinuationId]);
          expect(final.pending).toContainEqual(reduction);
          expect(final.blocking).toContainEqual({ head: reduction, phase: 'pending', scope: 'filter_or_order' });
        } else {
          expect(pendingContinuation.value.query.status).toBe('preparing');
        }

        const unrelatedPage = await measuredQuery(n, unaffected.queried);
        unrelatedPageEvidence = { capture: unrelatedPage.capture, value: unrelatedPage.value };
        expect(unrelatedPage.value.status).toBe('queried');
        if (unrelatedPage.value.status !== 'queried') throw new Error('Unrelated finite scope did not query');
        await assertPageCapture(
          'public-filter-delayed-unaffected-scope',
          unrelatedPage.capture,
          unrelatedPage.value.query,
          unrelatedPage.value.final,
          1,
        );
        expect(unrelatedPage.value.query.result.hits.map((hit) => hit.id)).toContain(independentBook);
        expect(unrelatedPage.value.final.blocking).toEqual([]);
      } finally {
        gate.release();
      }

      if (!repairing) throw new Error('Native delayed foreign repair was not started');
      const firstRepair = await repairing;
      if ('error' in firstRepair) throw firstRepair.error;
      expect(['progress', 'settled']).toContain(firstRepair.value.status);
      if (firstRepair.value.status !== 'progress' && firstRepair.value.status !== 'settled')
        throw new Error(`Native delayed foreign repair ${firstRepair.value.status}`);
      recordPreparation(firstRepair.value.cost);
      if (firstRepair.value.status !== 'settled') await finishRepair(affected.repair);

      const afterDocuments = await Promise.all(dependentBooks.map((book) => liveDocument(n, book)));
      expect(
        afterDocuments
          .map((document) => document._version)
          .every((version, index) => version > beforeDocuments[index]!._version),
      ).toBe(true);
      for (const document of afterDocuments)
        expect(document._source.statements).not.toContain(`schema:author=${author}`);

      const completedContinuation = await measuredQuery(n, page.queried, continuation);
      completedContinuationEvidence = { capture: completedContinuation.capture, value: completedContinuation.value };
      if (completedContinuation.value.status === 'queried') {
        const query = completedContinuation.value.query;
        const final = completedContinuation.value.final;
        await assertPageCapture(
          'public-filter-delayed-continuation-acknowledged',
          completedContinuation.capture,
          query,
          final,
          1,
        );
        expect(query.result.hits.map((hit) => hit.id)).toEqual([retainedContinuationId]);
        expect(final.pending).toEqual([]);
        expect(final.changed).toContainEqual(reduction);
        expect(final.blocking).toContainEqual({ head: reduction, phase: 'changed', scope: 'filter_or_order' });
      } else {
        expect(completedContinuation.value.query.status).toBe('preparing');
      }

      const fresh = await captured(n, { ...negative(author), pageSize: 1 });
      const freshPage = await measuredQuery(n, fresh.queried);
      expect(freshPage.value.status).toBe('queried');
      if (freshPage.value.status !== 'queried') throw new Error('Fresh traversal did not query');
      await assertPageCapture(
        'public-filter-delayed-fresh-traversal',
        freshPage.capture,
        freshPage.value.query,
        freshPage.value.final,
        1,
      );
      const freshIds = new Set(freshPage.value.query.result.hits.map((hit) => hit.id));
      expect(dependentBooks.some((book) => freshIds.has(book))).toBe(true);
      expect(freshPage.value.final.pending).toEqual([]);
      expect(freshPage.value.final.blocking).toEqual([]);

      repaired.resolve();
      const { value, capture: whole } = await measuredPage;
      await assertPageCapture('public-filter-delayed-original-page-acknowledged', whole, value.page, value.final, 1);
      expect(value.final.pending).toEqual([]);
      expect(value.final.changed).toContainEqual(reduction);
      expect(value.final.blocking).toContainEqual({ head: reduction, phase: 'changed', scope: 'filter_or_order' });

      const evidence = new URL('../../../../.temp/goal/public-filter-delayed-cross-home.json', import.meta.url);
      await Bun.write(
        evidence,
        JSON.stringify(
          {
            homes: { author: home(author), dependentBooks: dependentBooks.map(home) },
            reduction,
            delayedHitIds,
            originalPage: value,
            pendingPage: pendingPageEvidence,
            pendingContinuation: pendingContinuationEvidence,
            unaffectedPage: unrelatedPageEvidence,
            completedContinuation: completedContinuationEvidence,
            freshPage,
            preparationCosts,
          },
          (_, item) => (typeof item === 'bigint' ? item.toString() : item),
        ),
      );
    } finally {
      repaired.resolve();
      clearTimeout(timer);
      await Promise.allSettled([measuredPage, started.promise, repaired.promise]);
    }
  } finally {
    await n.close();
  }
}, 600_000);

test('native foreign repair visibility failure version race late registration and competing repair cannot publish an acknowledgement', async () => {
  const n = await setup();
  try {
    for (const fault of ['hold', 'disconnect_before', 'disconnect_after'] as const) {
      const target = await n.f.create();
      const book = await n.f.create('schema:Book', { 'schema:author': [statement('schema:author', target)] });
      const initial = await captured(n, positive(target));
      const started = await execute(n, initial.queried);
      const before = await liveDocument(n, book);
      await n.f.post(`/v1/subjects/${target}:hide`, { reason: `Foreign native transport ${fault}` });
      const foreignHead = await head(n.source, home(target));
      const gate = n.consumer.arm('write', fault);
      // Attach rejection immediately; a deliberately lost response is expected to reject or report unavailable.
      const repairing = n.operations.repairStep(initial.repair, context()).then(
        (value) => ({ value }),
        (error) => ({ error }),
      );
      await gate.reached;
      try {
        const blocked = await status(n.operations, initial.queried, started.execution);
        expect(blocked.pending).toContainEqual(foreignHead);
        expect(blocked.blocking.some((entry) => entry.head.partition === foreignHead.partition)).toBe(true);
        // Change the dependent OWN home while the foreign writer is paused: its stale version must lose.
        await n.f.post(`/v1/subjects/${book}:hide`, { reason: 'Newer anchored source version wins' });
        // A late capture may prepare, but cannot publish a clean observation on an incomplete registration.
        const late = await n.operations.capture({ plan: positive(target), snapshot: 'prepared' }, context());
        if (late.status === 'captured')
          expect((await status(n.operations, late.queried)).blocking.length).toBeGreaterThan(0);
        else expect(['preparing', 'unready']).toContain(late.status);
        // Competing retained job attempt exercises the actual native frontier CAS, never a CAS-success flag.
        const competing = n.operations.repairStep(initial.repair, context());
        gate.release();
        const winner = await competing;
        expect(['progress', 'settled', 'unready', 'unavailable']).toContain(winner.status);
      } finally {
        gate.release();
      }
      await repairing;
      await settle(n, initial.repair);
      const fresh = await captured(n, positive(target));
      expect((await status(n.operations, fresh.queried)).pending).toEqual([]);
      expect((await execute(n, fresh.queried)).result.hits).toEqual([]);
      // No stale writer resurrected the value; native source versions really advanced.
      const after = await n.search.request<{ hits: { hits: { _version: number }[] } }>(
        'POST',
        `/${n.consumer.physicalTarget}/_search`,
        { version: true, query: { term: { id: book } } },
      );
      expect(after.body.hits.hits).toEqual([]);
      expect(before._version).toBeGreaterThan(0);
    }
    // Hold actual refresh AFTER sink writes. Local success alone cannot publish the foreign prefix.
    const target = await n.f.create();
    await n.f.create('schema:Book', { 'schema:author': [statement('schema:author', target)] });
    const initial = await captured(n, positive(target));
    await n.f.post(`/v1/subjects/${target}:hide`, { reason: 'Dependent refresh delayed' });
    const foreignHead = await head(n.source, home(target));
    const refresh = n.consumer.arm('refresh');
    const repairing = n.operations.repairStep(initial.repair, context());
    await refresh.reached;
    try {
      expect((await status(n.operations, initial.queried)).pending).toContainEqual(foreignHead);
    } finally {
      refresh.release();
    }
    await repairing;
    await settle(n, initial.repair);
    expect((await status(n.operations, (await captured(n, positive(target))).queried)).pending).toEqual([]);
  } finally {
    await n.close();
  }
}, 600_000);

test('native irrelevant key narrowing never suppresses own-row or excluded negative and order protection', async () => {
  const n = await setup();
  const capturePit = (plan: PublicFilterConsumerCaptureInput) => capturedConsumer(n.f, n.consumer, plan);
  // The standalone query releases its reference before returning. Recheck the
  // exact execution while its finished page still owns the reference.
  async function withPage(
    queried: PublicFilterQueriedObservation,
    read: (result: Awaited<ReturnType<typeof execute>>) => Promise<void>,
  ) {
    const page = openPublicFilterCoveragePage(n.operations, context());
    try {
      const result = await page.query(queried);
      if (result.status !== 'queried') throw new Error('Missing native page');
      await page.consume(result.execution, result.window.examined);
      await page.finish();
      expect((await status(n.operations, result.queried, result.execution)).blocking).toEqual([]);
      await read(result);
    } finally {
      await page.dispose();
    }
  }
  // No relay runs in this fixture. Deliver the committed intervals without granting an ACK.
  async function deliver(subject: string) {
    for (let turn = 0; turn < 16; turn++) {
      const result = await maintainPublicFilterCoverageHome(n.f.db.pool, home(subject), context(), 100);
      if (!result.more) return;
    }
    throw new Error('Fixture did not finish native home delivery');
  }
  try {
    // A fresh PIT can only see writes completed before it opened.
    const { physicalTarget, transport } = n.consumer;
    const target = /^(.*)subjects-g([1-9][0-9]*)$/.exec(physicalTarget)!;
    const writer = createSearchWriterGuard({
      pool: n.f.db.pool,
      search: transport,
      index: physicalTarget,
      consumer: subjectConsumer(target[1]!, Number(target[2])),
      source: createRatedSubjectSource(n.f.db.pool, n.f.config.routeKey).source,
      listing: subjectListingSource(n.f.db.pool),
    });
    async function index(id: string) {
      const partition = home(id);
      const { rows } = await n.f.db.pool.query('SELECT position FROM core.partition WHERE partition_no=$1', [
        partition,
      ]);
      await writer.write(partition, [id], BigInt(rows[0].position));
    }
    const author = await n.f.create();
    const book = await n.f.create('schema:Book', {
      'schema:author': [statement('schema:author', author)],
      'schema:inLanguage': [statement('schema:inLanguage', 'ja')],
    });
    await index(book);
    const projected = await complete(n.f, n.source, book);
    const credit = projected.records.find((row) => row.statement.property.id === 'schema:author')!.candidate;
    // A negated relation still supplies raw candidates for native overflow checks.
    // Use a scalar for a real exclusion and hide the unrelated credit on the same row.
    const language: FilterDocument = { statement: { property: 'schema:inLanguage', in: ['ja'] } };
    const own = await capturePit({ sort: 'id', size: 20, text: undefined, filterDocument: language });
    const excluded = await capturePit({
      sort: 'name',
      size: 20,
      text: undefined,
      filterDocument: { and: [{ type: { in: ['schema:Book'] } }, { not: language }] },
    });
    await withPage(own.queried, async (ownStart) => {
      await withPage(excluded.queried, async (excludedStart) => {
        expect(ownStart.result.hits.map((hit) => hit.id)).toEqual([book]);
        expect(excludedStart.result.hits).toEqual([]);
        await n.f.post(`/v1/subjects/${book}/candidates/${credit}:hide`, { reason: 'Unrelated filter property' });
        expect((await status(n.operations, excludedStart.queried, excludedStart.execution)).blocking).toEqual([]);
        const ownHead = await head(n.source, home(book));
        expect((await status(n.operations, ownStart.queried, ownStart.execution)).blocking).toContainEqual({
          scope: 'returned_subject',
          phase: 'changed',
          head: ownHead,
        });
        await n.f.post(`/v1/subjects/${book}:hide`, { reason: 'Subject-wide reduction affects every query key' });
        await deliver(book);
        expect(
          (await status(n.operations, excludedStart.queried, excludedStart.execution)).blocking.some(
            (entry) => entry.scope === 'filter_or_order',
          ),
        ).toBe(true);
        expect((await status(n.operations, ownStart.queried, ownStart.execution)).blocking.length).toBeGreaterThan(0);
      });
    });

    // Each Series is excluded solely by one selected statement. Its own row cannot protect an omitted hit.
    const marker = `series${randomUUID().replaceAll('-', '')}`;
    const fields = [
      { property: 'schema:name', field: 'labels' },
      { property: 'schema:alternateName', field: 'aliases' },
    ] as const;
    type SelectedName = (typeof fields)[number] & { id: string; candidate: string };
    const names: SelectedName[] = [];
    for (const mapping of fields) {
      const { property } = mapping;
      const created = await n.f.post('/v1/subjects', {
        type: 'schema:BookSeries',
        labels: { en: marker },
        statements: { [property]: [statement(property, { language: 'en', text: 'unpublished' })] },
      });
      const id = created.subject.id as string;
      const candidate = created.subject.statements[property][0].id as string;
      expect(candidate).toBeString();
      await index(id);
      expect((await liveDocument(n, id))._source.statements).toContain(`${property}=unpublished`);
      names.push({ id, candidate, ...mapping });
    }
    const plan: PublicFilterConsumerCaptureInput = {
      filterDocument: { type: { in: ['schema:BookSeries'] } },
      text: parseText(`${marker} -unpublished`),
      sort: 'id',
      size: 20,
    };
    const included: string[] = [];
    async function search(remove?: SelectedName) {
      const captured = await capturePit(plan);
      await withPage(captured.queried, async (page) => {
        expect(page.result.hits.map((hit) => hit.id)).toEqual(included.sort());
        if (!remove) return;
        const { id, candidate, property, field } = remove;
        await n.f.post(`/v1/subjects/${id}/candidates/${candidate}:hide`, { reason: 'Remove selected name' });
        const reduction = await head(n.source, home(id));
        const keys = [
          publicFilterCoverageKey({ kind: 'property', property }),
          publicFilterCoverageKey({ kind: 'field', field }),
          CATALOGUE_TEXT_SCOPE,
        ];
        const pending = await n.f.db.pool.query(
          `SELECT FROM semantic.public_filter_privacy_pending
         WHERE partition_no=$1 AND input_key=ANY($2::text[]) AND live AND owner_epoch=$3 AND through_position=$4`,
          [reduction.partition, keys, reduction.epoch, reduction.position.toString()],
        );
        expect(pending.rowCount).toBe(keys.length);
        const { queried, execution } = page;
        expect(await n.operations.readStatus({ queried, execution }, context())).toMatchObject({
          status: 'unavailable',
          reason: 'source_pending',
        });
        await deliver(id);
        expect((await status(n.operations, queried, execution)).blocking).toContainEqual({
          head: reduction,
          phase: 'pending',
          scope: 'filter_or_order',
        });
      });
    }
    for (const entry of names) {
      await search(entry);
      await index(entry.id);
      included.push(entry.id);
    }
    await search();
  } finally {
    await n.close();
  }
}, 600_000);

test('native capture retains the expanded shared query meaning before deriving its physical plan and complete dependency keys', async () => {
  let author!: string;
  let book!: string;
  const n = await setup(async (f) => {
    author = await f.create();
    book = await f.create('schema:Book', { 'schema:author': [statement('schema:author', author)] });
    const release = structuredClone(f.meaning.release);
    release.filters = {
      'native/public': { labels: { en: 'Public books' }, filter: { type: { in: ['schema:Book'] } } },
    };
    // Install the real accepted release before constructing Source and the native consumer.
    const active = await activeRelease(f.db.pool);
    const digest = releaseDigest(release);
    await f.post('/v1/definitions/releases', { release });
    await f.post(`/v1/definitions/releases/${digest}:activate`, { expected_head: active?.head ?? null });
    Object.assign(f.meaning, { release, digest });
  });
  try {
    const release = n.f.meaning.release;
    const expand = (): FilterDocument =>
      admitFilter(
        {
          and: [
            { saved: 'native/public' },
            {
              or: [
                { statement: { property: 'schema:author', in: [author] } },
                { not: { statement: { property: 'schema:inLanguage', in: ['ja'] } } },
              ],
            },
          ],
        },
        release,
      );
    const expanded = expand();
    const text = parseText('Native -"unpublished phrase"');
    const input: PublicFilterConsumerCaptureInput = {
      filterDocument: expanded,
      text,
      sort: 'name',
      size: 20,
    };
    const observation = await captured(n, input);
    const first = await execute(n, observation.queried);
    expect(first.result.hits.map((hit) => hit.id)).toEqual([book]);
    const definition = observation.queried.consumer.readDefinition;
    // The native retained definition owns both trees and keyset/order, not this mutable caller graph.
    Object.assign(text, { kind: 'term', value: 'absent' });
    Object.assign(input, { text: parseText('absent'), sort: 'id', size: 1, after: ['zzzz'] });
    Object.assign(expanded, { and: [{ type: { in: ['schema:Person'] } }] });
    expect((await execute(n, observation.queried)).result.hits.map((hit) => hit.id)).toEqual([book]);
    expect(observation.queried.consumer.readDefinition).toBe(definition);
    const semantic = {
      ...positive(author),
      filterDocument: expand(),
      text: parseText('Native -"unpublished phrase"'),
      sort: 'name' as const,
    };
    const compatible = await captured(n, {
      ...semantic,
      filter: compileFilter(semantic.filterDocument, { prefix: 'f', relationOverflow: true }).query,
    });
    expect(compatible.queried.consumer.readDefinition).toBe(definition);
    for (const change of [
      { text: parseText('absent') },
      { sort: 'id' as const },
      { size: 1 },
      { after: ['zzzz', book] },
    ]) {
      const other = await captured(n, { ...semantic, ...change });
      expect(other.queried.consumer.readDefinition).not.toBe(definition);
    }
    const after = ['zzzz', book];
    const keyset = await captured(n, { ...semantic, after });
    expect((await execute(n, keyset.queried)).result.hits).toEqual([]);
    after[0] = '';
    expect((await execute(n, keyset.queried)).result.hits).toEqual([]);

    // An owner-context expansion is untrusted input, never a shipped public release definition.
    const privateRelease = {
      ...release,
      filters: { 'native/private': { filter: { owner: { presence: true as const } } } },
    };
    const owner = admitFilter({ saved: 'native/private' }, privateRelease, { owner: true });
    for (const filterDocument of [
      owner,
      { not: owner },
      { or: [{ type: { in: ['schema:Book'] } }, owner] },
      { saved: 'native/public' },
    ]) {
      const before = n.consumer.engineResponses();
      const rejected = await capture(
        n.f.db,
        async () => {
          await expect(
            n.operations.capture(
              { plan: { filterDocument, text: undefined, sort: 'id', size: 20 }, snapshot: 'pit' },
              context(),
            ),
          ).rejects.toThrow();
        },
        { includeBackends: true },
      );
      expect(costOf(rejected.capture).statements).toBe(0);
      expect(n.consumer.engineResponses()).toBe(before);
    }
    const before = n.consumer.engineResponses();
    // Optional native DSL is comparison evidence only. It cannot override an admitted AST.
    await expect(
      n.operations.capture({ plan: { ...positive(author), filter: { match_none: {} } }, snapshot: 'pit' }, context()),
    ).rejects.toThrow();
    // Runtime validation rejects a compiled-only caller even if it bypasses TypeScript.
    await expect(
      n.operations.capture(
        {
          plan: { filter: { match_all: {} }, sort: 'id', size: 20 } as unknown as PublicFilterConsumerCaptureInput,
          snapshot: 'pit',
        },
        context(),
      ),
    ).rejects.toThrow();
    expect(n.consumer.engineResponses()).toBe(before);
    const projected = await complete(n.f, n.source, book);
    const candidate = projected.records.find((row) => row.statement.property.id === 'schema:author')!.candidate;
    // This OR branch is sufficient but is not the only matching alternative. It remains a dependency.
    await n.f.post(`/v1/subjects/${book}/candidates/${candidate}:hide`, { reason: 'Expanded shared OR dependency' });
    const reduced = await head(n.source, home(book));
    expect((await status(n.operations, observation.queried, first.execution)).changed).toContainEqual(reduced);
    expect(
      (await status(n.operations, observation.queried, first.execution)).blocking.some(
        (entry) => entry.scope === 'filter_or_order',
      ),
    ).toBe(true);
  } finally {
    await n.close();
  }
}, 600_000);

test('native refresh controls cover explicit refresh and genuine bulk wait_for completion without acknowledging bare writes', async () => {
  const n = await setup();
  try {
    const target = `/${n.consumer.physicalTarget}`;
    const bareId = randomUUID();
    const gate = n.consumer.arm('refresh');
    let refreshEntered = false;
    void gate.reached.then(() => {
      refreshEntered = true;
    });
    const bare = await n.consumer.transport.bulk<{ errors: boolean }>([
      { index: { _index: n.consumer.physicalTarget, _id: bareId } },
      { id: bareId },
    ]);
    expect(bare.errors).toBe(false);
    expect(refreshEntered).toBe(false);
    const explicit = n.consumer.transport.request<{ _shards: { failed: number } }>('POST', `${target}/_refresh`);
    try {
      expect(await gate.reached).toEqual({ kind: 'explicit_refresh', stage: 'before_send' });
      expect(n.consumer.nativeReceipts().at(-1)!.kind).toBe('write');
    } finally {
      gate.release();
    }
    expect((await explicit).body._shards.failed).toBe(0);
    const id = randomUUID();
    const completion = n.consumer.arm('refresh');
    let delivered = false;
    const waitFor = n.consumer.transport
      .bulk<{ errors: boolean; items: { index: { _shards: { failed: number } } }[] }>(
        [{ index: { _index: n.consumer.physicalTarget, _id: id } }, { id }],
        { query: { refresh: 'wait_for' } },
      )
      .then((response) => {
        delivered = true;
        return response;
      });
    try {
      expect(await completion.reached).toEqual({ kind: 'bulk_wait_for', stage: 'after_response' });
      expect(delivered).toBe(false);
      expect(n.consumer.nativeReceipts().at(-1)!.kind).toBe('bulk_wait_for');
      const visible = await n.search.request<{ hits: { hits: { _id: string }[] } }>('POST', `${target}/_search`, {
        query: { ids: { values: [id] } },
      });
      expect(visible.body.hits.hits.map((hit) => hit._id)).toEqual([id]);
    } finally {
      completion.release();
    }
    const response = await waitFor;
    expect(response.errors).toBe(false);
    expect(response.items[0]!.index._shards.failed).toBe(0);
    expect(delivered).toBe(true);
    // The same refresh fault names retain their before/after native-effect distinction for wait_for.
    for (const fault of ['disconnect_before', 'disconnect_after'] as const) {
      const failedId = randomUUID();
      const receipts = n.consumer.nativeReceipts().length;
      const disconnected = n.consumer.arm('refresh', fault);
      const attempt = n.consumer.transport
        .bulk([{ index: { _index: n.consumer.physicalTarget, _id: failedId } }, { id: failedId }], {
          query: { refresh: 'wait_for' },
        })
        .then(
          () => undefined,
          (error: unknown) => error,
        );
      try {
        expect(await disconnected.reached).toEqual({
          kind: 'bulk_wait_for',
          stage: fault === 'disconnect_before' ? 'before_send' : 'after_response',
        });
        expect(n.consumer.nativeReceipts().length).toBe(receipts + (fault === 'disconnect_after' ? 1 : 0));
        const actual = await n.search.request<{ hits: { hits: { _id: string }[] } }>('POST', `${target}/_search`, {
          query: { ids: { values: [failedId] } },
        });
        expect(actual.body.hits.hits.map((hit) => hit._id)).toEqual(fault === 'disconnect_after' ? [failedId] : []);
      } finally {
        disconnected.release();
      }
      expect(await attempt).toBeInstanceOf(Error);
    }
  } finally {
    await n.close();
  }
}, 600_000);

async function ordinaryEnrollment(n: Native) {
  const opening = await n.operations.capture({ plan: positive(await n.f.create()), snapshot: 'pit' }, context());
  if (opening.status !== 'preparing') throw new Error('Expected a retained registration for the new query');
  const advance = () => capturedStep(n.f.db, () => n.operations.repairStep(opening.repair, context()));
  const first = await advance();
  expect(first.status).toBe('progress');
  const {
    rows: [cut],
  } = await n.f.db.pool.query<{
    id: string;
    position: number;
    registration: string;
    definition: string;
    keys: string[];
    consumer: string;
  }>(
    `SELECT b.bootstrap::text AS id,b.coverage_after AS position,e.registration,
       b.read_definition::text AS definition,e.creation_consumer AS consumer,
       ARRAY(SELECT input_key FROM semantic.public_filter_key_enrollment k
             WHERE (k.partition_no,k.bootstrap)=(0,b.bootstrap) ORDER BY input_key COLLATE "C") AS keys
     FROM semantic.public_filter_bootstrap b
     JOIN semantic.public_filter_home_enrollment e ON (e.partition_no,e.bootstrap)=(0,b.bootstrap)
     WHERE b.partition_no=0 AND b.read_definition=$1 AND b.account_after=b.coverage_after AND e.complete`,
    [opening.repair.consumer.readDefinition],
  );
  if (!cut || cut.keys.length < 2) throw new Error('Missing original enrollment or compiler closure');
  expect(first.cost).toMatchObject({ statements: 15, inputKeys: 31 + 16 * (33 + 2 * cut.keys.length) });
  const input = {
    bootstrap: cut.id,
    registration: { partition: 0, id: cut.registration },
    readDefinition: cut.definition,
    keys: cut.keys,
    keyLimit: cut.keys.length,
    accounts: false,
  };
  return { opening, cut, input, advance };
}

test('ordinary enrollment recovers lost commits and stops at retained pins and partial keys', async () => {
  const n = await setup();
  try {
    const { cut, input, advance } = await ordinaryEnrollment(n);
    const pool = n.f.db.pool;
    const k = cut.keys.length;
    const frontier = async (home: number) => {
      const { rows } = await pool.query(
        `SELECT b.account_after,b.coverage_after,p.after_home,b.coverage_root=p.root AS same_root,
                b.coverage_generation=p.generation AS same_generation
         FROM semantic.public_filter_bootstrap b JOIN search.public_filter_coverage_preparation p
           ON (p.partition_no,p.bootstrap)=(b.partition_no,b.bootstrap)
         WHERE b.partition_no=0 AND b.bootstrap=$1 AND p.registration=$2`,
        [cut.id, cut.registration],
      );
      expect(rows).toEqual([
        { account_after: home, coverage_after: home, after_home: home, same_root: true, same_generation: true },
      ]);
    };
    const homeState = async (home: number) =>
      (
        await pool.query(
          `SELECT e.complete,e.receipt,e.key_after,c.position::text AS pin
       FROM core.consumer_checkpoint c LEFT JOIN semantic.public_filter_home_enrollment e
         ON (e.partition_no,e.bootstrap)=(c.partition_no,$3::uuid)
       WHERE (c.partition_no,c.consumer)=($1,$2)`,
          [home, cut.consumer, cut.id],
        )
      ).rows[0];
    // The first COMMIT belongs to Access, the second to registration adoption.
    // Drop only its reply, or reject the Access attempt before reaching PostgreSQL.
    const interrupt = async (fault: 'unapplied' | 'access' | 'adoption') => {
      const saved = new Map<PoolClient, PoolClient['query']>();
      const lost = Object.assign(new Error('Enrollment connection lost'), { code: 'ECONNRESET' });
      let uncertain: PoolClient | undefined;
      let releaseError: Error | undefined;
      let laterQueries = 0;
      let commits = 0;
      const acquire = (client: PoolClient) => {
        const query = client.query;
        saved.set(client, query);
        client.query = ((statement: string | { text: string }, ...args: unknown[]) => {
          if (client === uncertain) laterQueries++;
          const dispatch = () => Reflect.apply(query, client, [statement, ...args]);
          const text = typeof statement === 'string' ? statement : statement.text;
          if (text !== 'COMMIT' || ++commits !== (fault === 'adoption' ? 2 : 1)) return dispatch();
          uncertain = client;
          return fault === 'unapplied'
            ? Promise.reject(lost)
            : Promise.resolve(dispatch()).then(() => {
                throw lost;
              });
        }) as PoolClient['query'];
      };
      const release = (error: Error | undefined, client: PoolClient) => {
        if (client === uncertain) releaseError = error;
        const query = saved.get(client);
        if (query) client.query = query;
        saved.delete(client);
      };
      pool.on('acquire', acquire).on('release', release);
      try {
        const step = await advance();
        expect(step.status).toBe('unavailable');
        expect(commits).toBe(fault === 'adoption' ? 2 : 1);
        expect(releaseError).toBe(lost);
        expect(laterQueries).toBe(0);
        // The attempted COMMIT remains charged. A lost reply retires the
        // backend without sending a ROLLBACK of uncertain effect.
        expect(step.cost).toMatchObject(
          fault === 'adoption'
            ? { statements: 14, inputKeys: 26 + 16 * (33 + 2 * k) }
            : { statements: 9, inputKeys: 23 + 16 * (14 + 2 * k), resultWrites: 16 * (3 + k) },
        );
      } finally {
        pool.off('acquire', acquire).off('release', release);
        for (const [client, query] of saved) client.query = query;
      }
    };
    let home = cut.position;
    await interrupt('unapplied');
    await frontier(home);
    expect(await homeState(home)).toBeUndefined();
    await interrupt('access');
    await frontier(home);
    const original = await homeState(home);
    expect(original).toMatchObject({ complete: true, receipt: expect.any(String) });
    const replay = await advance();
    expect(replay.cost).toMatchObject({ statements: 15, inputKeys: 31 + 16 * 31 });
    expect(await homeState(home)).toEqual(original);
    home += 16;
    await frontier(home);
    await interrupt('adoption');
    home += 16;
    await frontier(home);

    // An independent writer has only enrolled the first compiler key one home ahead.
    const partial = await enrollAccountDiscoveryHome(pool, { ...input, partition: home + 1, keyLimit: 1 }, context());
    expect(partial.complete).toBe(false);
    const before = await homeState(home + 1);
    const prefix = await advance();
    expect(prefix.cost).toMatchObject({ statements: 15, inputKeys: 184 + 2 * k });
    await frontier(++home);
    expect(await homeState(home)).toEqual(before);
    expect(await homeState(home + 1)).toBeUndefined();
    // Neither a key between compiler entries nor the end of an unsealed
    // closure can justify issuing a receipt for the remaining slice.
    expect(before).toMatchObject({ complete: false, receipt: null, key_after: cut.keys[0] });
    const setCursor = (after: string) =>
      pool.query(
        'UPDATE semantic.public_filter_home_enrollment SET key_after=$3 WHERE (partition_no,bootstrap)=($1,$2) AND NOT complete',
        [home, cut.id, after],
      );
    try {
      for (const cursor of [cut.keys[0] + ' ', cut.keys.at(-1)!]) {
        expect((await setCursor(cursor)).rowCount).toBe(1);
        const refused = await advance();
        expect(refused.status).toBe('unavailable');
        expect(refused.cost).toMatchObject({ statements: 10, inputKeys: 158, resultWrites: 16 });
        await frontier(home);
        expect(await homeState(home)).toEqual({ ...before, key_after: cursor });
      }
    } finally {
      await setCursor(cut.keys[0]!);
    }
    for (const retained of ['partial', 'pin']) {
      if (retained === 'pin')
        await pool.query('INSERT INTO core.consumer_checkpoint(partition_no,consumer) VALUES ($1,$2)', [
          home,
          cut.consumer,
        ]);
      const staged = await advance();
      expect(staged.status).toBe('progress');
      expect(staged).not.toHaveProperty('preparationAdvanced');
      expect(staged.cost).toMatchObject({
        statements: 14,
        inputKeys: retained === 'partial' ? 163 + 2 * (k - 1) : 167 + 2 * k,
      });
      await frontier(home);
      const sealed = await homeState(home);
      expect(sealed).toMatchObject({ complete: true, receipt: expect.any(String), key_after: cut.keys.at(-1) });
      expect(await homeState(home + 1)).toBeUndefined();
      const adopted = await advance();
      expect(adopted.cost).toMatchObject({ statements: 15, inputKeys: 242 });
      expect(await homeState(home)).toEqual(sealed);
      await frontier(++home);
    }
    // A checkpoint from another epoch must neither admit a fresh original nor let a sibling pass.
    await pool.query(
      `INSERT INTO core.consumer_checkpoint(partition_no,consumer,epoch,position)
       SELECT partition_no,$2,epoch+1,1 FROM core.partition WHERE partition_no=$1`,
      [home, cut.consumer],
    );
    try {
      const refused = await advance();
      expect(refused.status).toBe('unavailable');
      expect(refused.cost).toMatchObject({ statements: 12, inputKeys: 161, resultWrites: 17 });
      await frontier(home);
      expect(await homeState(home)).toEqual({ complete: null, receipt: null, key_after: null, pin: '1' });
      expect(await homeState(home + 1)).toBeUndefined();
    } finally {
      await pool.query('DELETE FROM core.consumer_checkpoint WHERE (partition_no,consumer)=($1,$2)', [
        home,
        cut.consumer,
      ]);
    }
  } finally {
    await n.close();
  }
}, 600_000);

test('ordinary capture enrolls one bounded group per repair and retains one PIT when sealed-cut openers race', async () => {
  const n = await setup();
  try {
    const { opening, cut, input, advance } = await ordinaryEnrollment(n);
    let position = cut.position;
    while (position < 4096) {
      // A shorter committed prefix leaves one genuinely fresh final home.
      if (position >= 4080 && position < 4095) {
        const partitions = Array.from({ length: 4095 - position }, (_, i) => position + i);
        const original = await enrollNewAccountDiscoveryHomes(n.f.db.pool, { ...input, partitions }, context());
        expect(original).toHaveLength(partitions.length);
      }
      const step = await advance();
      expect(step.status).toBe('progress');
      if (position === 4095) expect(step.cost).toMatchObject({ statements: 15, inputKeys: 64 + 2 * cut.keys.length });
      const {
        rows: [after],
      } = await n.f.db.pool.query<{ account: number; coverage: number }>(
        'SELECT account_after AS account, coverage_after AS coverage FROM semantic.public_filter_bootstrap WHERE bootstrap=$1',
        [cut.id],
      );
      if (!after) throw new Error('Lost original bootstrap');
      expect(after.account).toBe(after.coverage);
      expect(after.coverage).toBeGreaterThan(position);
      expect(after.coverage - position).toBeLessThanOrEqual(16);
      if (position >= 4080 && position < 4095) expect(after.coverage).toBe(4095);
      position = after.coverage;
    }
    const {
      rows: [enrolled],
    } = await n.f.db.pool.query(
      `SELECT count(*)::integer AS homes, count(DISTINCT partition_no)::integer AS distinct_homes,
              bool_and(complete AND receipt IS NOT NULL) AS complete
       FROM semantic.public_filter_home_enrollment WHERE bootstrap=$1`,
      [cut.id],
    );
    expect(enrolled).toEqual({ homes: 4096, distinct_homes: 4096, complete: true });
    const bootstrap = '0:' + cut.id;
    expect((await n.binding.recover({ bootstrap }, context())).status).toBe('begun');
    const continuations = await Promise.all([
      n.operations.repairStep(opening.repair, context()),
      n.operations.repairStep(opening.repair, context()),
    ]);
    expect(continuations.some(({ status }) => status === 'progress' || status === 'settled')).toBe(true);
    const adopted = await n.binding.recover({ bootstrap }, context());
    if (adopted.status !== 'adopted') throw new Error('Expected the original sealed bootstrap to adopt its PIT');
    expect(adopted.bootstrap.id).toBe(bootstrap);
    expect(adopted.queried.snapshot.kind).toBe('pit');
    expect(adopted.queried.consumer).toEqual(opening.repair.consumer);
    if (adopted.queried.snapshot.kind !== 'pit') throw new Error('Expected a physical PIT');
    const retained = await n.f.db.pool.query(
      `SELECT o.observation, p.locator
       FROM search.public_filter_observation o
       JOIN search.public_filter_pit p USING (partition_no, observation)
       WHERE o.partition_no=0 AND o.covered=$1 AND o.state='open' AND p.state='owned'`,
      [encodePublicFilterNativeState(adopted.bootstrap.covered)],
    );
    expect(retained.rows).toEqual([
      { observation: adopted.queried.snapshot.observation, locator: adopted.queried.snapshot.pit },
    ]);
  } finally {
    await n.close();
  }
});

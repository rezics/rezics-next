import { expect, expectTypeOf, spyOn, test } from 'bun:test';
import type { Pool } from 'pg';
import { BOUND_AXES, isBound, sumBounds, withinCeiling } from '@rezics/bounds';
import type { NativeOrdinalKey, RawOrdinalCollectionPrefix } from '../../src/library/contract/index.ts';
import type { LeafOptions } from '../../src/semantic/scope-leaf-evidence.ts';
import { createIdentityScopedObservations } from '../../src/semantic/identity-scoped-observations.ts';
import type { IdentityScopedObservations } from '../../src/semantic/identity-scope-types.ts';
import { ScopeWork, scopeAllowance, zeroScopeWork, evaluateScopeSubjects } from '../../src/search/scope-execution.ts';
import { compileCurrentOwnerFilter } from '../../src/search/current-filter-plan.ts';
import { createSearchScopeSource } from '../../src/search/scope-source.ts';
import {
  createSearchScopeOrder,
  sameScopeObservation,
  SEARCH_SCOPE_ORDINAL_OPERATION,
} from '../../src/search/service-scope-order.ts';
import { createSearchScopeForService } from '../../src/search/service-scope.ts';
import { createSearchLibraryScopePort } from '../../src/composition/search-library.ts';

const library = createSearchLibraryScopePort();

const nativePreconnect = globalThis.fetch.preconnect;

// These focused cases require no database and exercise actual owned algorithms and the
// real unimplemented native producer. They do not inject verdicts or manufacture captures.
test('closed ordering API imports the canonical native ordinal key and raw row contract', () => {
  type Order = ReturnType<typeof createSearchScopeOrder>;
  type ScopedObservations = Omit<
    ReturnType<typeof createIdentityScopedObservations>,
    'advanceFrozenLibrarySourceRetirement' | 'advanceTerminalEverythingRetirement'
  >;
  expectTypeOf<Parameters<Order['rawOrdinal']>[1]>().toEqualTypeOf<NativeOrdinalKey | null>();
  expectTypeOf<Awaited<ReturnType<Order['rawOrdinal']>>>().toEqualTypeOf<RawOrdinalCollectionPrefix>();
  expectTypeOf<ScopedObservations>().toEqualTypeOf<
    Pick<IdentityScopedObservations, keyof IdentityScopedObservations>
  >();
  expectTypeOf<Parameters<typeof createSearchScopeForService>[1]>().toEqualTypeOf<LeafOptions>();
});

test('selected ordinal dispatch follows its complete immutable Source ceiling and one-row schedule', () => {
  const plan = SEARCH_SCOPE_ORDINAL_OPERATION(library);
  expect(plan.axes).toEqual(BOUND_AXES);
  expect(plan.rawLimit).toBe(1);
  expect(plan.schedule).toMatchObject({
    definitionGetters: 11,
    membersSnapshots: 4,
    orderCurrentnessReads: 2,
    sourcePrepare: 1,
    ordinalPrefix: 1,
    rawOrdinalRowsMaximum: 1,
    closurePasses: 2,
  });
  expect(plan.nativeStatement).toMatchObject({
    limit: 1,
    requestBytes: expect.any(Number),
    resultBytes: 512,
    work: { engineRequests: 0, statements: 1, candidateKeys: 1 },
  });
  expect(isBound(plan.cost)).toBe(true);
  expect(plan.cost).toEqual(sumBounds(...Object.values(plan.terms)));
  expect(withinCeiling(plan.cost, plan.ceiling)).toBe(true);
  expect(Object.isFrozen(plan)).toBe(true);
  expect(Object.isFrozen(plan.terms)).toBe(true);
});

test('one ledger retains prefix, alias, metadata, native refusal and leaf work without refilling axes', () => {
  const work = new ScopeWork(scopeAllowance(7, 'root'));
  work.consume({ ...zeroScopeWork(), candidateKeys: 2, statements: 1 });
  work.identity({ rows: 3, points: 2, statements: 1, bytes: 16 });
  work.leaf({ keys: 3, points: 1, witnesses: 2, rows: 4, bytes: 64, emptySeeks: 1 });
  expect(work.remaining().remaining.candidateKeys).toBe(2);
  expect(work.leafBudget()?.keys).toBe(2);
  expect(work.receipt().used.identityMetadataRows).toBe(3);
  expect(work.receipt().used.nativeRows).toBe(4);
  expect(() => work.consume({ ...zeroScopeWork(), candidateKeys: 3 })).toThrow(RangeError);
  expect(work.remaining().remaining.candidateKeys).toBe(2);
  expect(() => work.native({ reservationId: 'another-root', used: zeroScopeWork() })).toThrow(TypeError);
});

test('native leaves cap remaining raw keys at 101 and never infer them from ID count', () => {
  const work = new ScopeWork(scopeAllowance(256, 'root'));
  expect(work.leafBudget()?.keys).toBe(101);
  work.leaf({ keys: 100, points: 1, witnesses: 1, rows: 1, bytes: 1, emptySeeks: 1 });
  expect(work.leafBudget()?.keys).toBe(101);
  work.leaf({ keys: 100, points: 1, witnesses: 1, rows: 1, bytes: 1, emptySeeks: 1 });
  expect(work.leafBudget()?.keys).toBe(56);
  work.leaf({ keys: 56, points: 1, witnesses: 1, rows: 1, bytes: 1, emptySeeks: 1 });
  expect(work.leafBudget()).toBeNull();
});

test('a native leaf without witness capacity remains unknown through NOT and returns no invented evidence', async () => {
  const forbiddenPool = new Proxy({} as Pool, {
    get() {
      throw new Error('Native producer performed unexpected I/O');
    },
  });
  const options = new Proxy({} as LeafOptions, {
    get() {
      throw new Error('Missing producer inspected authority');
    },
  });
  const allocation = scopeAllowance(256, 'root');
  const work = new ScopeWork({ ...allocation, remaining: { ...allocation.remaining, witnessKeys: 0 } });
  const result = await evaluateScopeSubjects({
    pool: forbiddenPool,
    options,
    plan: compileCurrentOwnerFilter({
      and: [{ type: { in: ['schema:Book'] } }, { not: { statement: { property: 'schema:inLanguage', in: ['ja'] } } }],
    }),
    basis: 'a'.repeat(64),
    subjects: ['018f0000-0000-7000-8000-00a000000001'],
    reservation: {
      rawKeys: 256,
      native: { points: 256, witnesses: 100, rows: 65536, bytes: 4194304, emptySeeks: 256 },
    },
    work,
  });
  expect(result).toEqual({ values: ['not_proven'], evidence: [], progress: null, resume: null });
  expect(work.receipt().used).toEqual(zeroScopeWork());
});

test('an exhausted or all-zero leaf reservation produces no native dispatch', () => {
  const root = scopeAllowance(256, 'root');
  for (const axis of ['candidateKeys', 'nativeRows', 'nativePoints', 'witnessKeys', 'bytes', 'emptySeeks'] as const) {
    const work = new ScopeWork({ ...root, remaining: { ...root.remaining, [axis]: 0 } });
    expect(work.leafBudget(), axis).toBeNull();
  }
});

test('scoped observation equality includes capture, full source locator and committed revision', () => {
  const observation = {
    key: {
      source: {
        kind: 'public' as const,
        identity: { id: 'native', partition: 1, epoch: 2, configuration: 'registered' },
      },
      scopeId: 'scope',
    },
    captureId: 'retained-cut',
    committedRevision: 7n,
  };
  expect(sameScopeObservation(observation, structuredClone(observation))).toBe(true);
  expect(sameScopeObservation(observation, { ...observation, committedRevision: 8n })).toBe(false);
  expect(sameScopeObservation(observation, { ...observation, captureId: 'another-cut' })).toBe(false);
  expect(
    sameScopeObservation(observation, {
      ...observation,
      key: {
        ...observation.key,
        source: { kind: 'public', identity: { ...observation.key.source.identity, configuration: 'changed' } },
      },
    }),
  ).toBe(false);
});

test('the resolved-service scope preserves prepare prefix evaluate compatibility and adds internal ordinal output', () => {
  type Scope = ReturnType<typeof createSearchScopeSource>;
  expectTypeOf<Parameters<Scope['prepare']>[1]>().extract<undefined>().toEqualTypeOf<undefined>();
  expectTypeOf<Parameters<Scope['prefix']>[1]>().toExtend<{
    afterSubject: string | null;
    quota: number;
    budget: number;
  }>();
  expectTypeOf<Parameters<Scope['ordinalPrefix']>[1]['after']>().toEqualTypeOf<NativeOrdinalKey | null>();
});

test('the resolved engine transport settles exact UTF-8 request and response bytes under one allowance', async () => {
  const { createOpenSearch } = await import('../../src/search/opensearch.ts');
  const payload = { word: '世界' };
  const response = '{"word":"λ"}';
  const used: number[] = [];
  const transport = spyOn(globalThis, 'fetch').mockImplementation(
    Object.assign(async () => new Response(response), { preconnect: nativePreconnect }),
  );
  try {
    const client = createOpenSearch('http://localhost:9200');
    expect(
      await client.request('POST', '/native', payload, {
        work: {
          bytes: 1024,
          deadline: Date.now() + 5000,
          settle(bytes) {
            used.push(bytes);
          },
        },
      }),
    ).toEqual({ status: 200, body: { word: 'λ' } });
    expect(used).toEqual([Buffer.byteLength(JSON.stringify(payload), 'utf8'), Buffer.byteLength(response, 'utf8')]);
  } finally {
    transport.mockRestore();
  }
});

test('an exhausted byte allowance or expired caller deadline dispatches no engine request', async () => {
  const { createOpenSearch, SearchUnavailableError } = await import('../../src/search/opensearch.ts');
  const transport = spyOn(globalThis, 'fetch').mockImplementation(
    Object.assign(async () => new Response('{}'), { preconnect: nativePreconnect }),
  );
  try {
    const client = createOpenSearch('http://localhost:9200');
    for (const work of [
      { bytes: 2, deadline: Date.now() + 5000 },
      { bytes: 1024, deadline: Date.now() - 1 },
    ])
      await expect(
        client.request(
          'POST',
          '/native',
          {},
          {
            work: {
              ...work,
              settle() {
                throw new Error('Dispatched work without allowance');
              },
            },
          },
        ),
      ).rejects.toBeInstanceOf(SearchUnavailableError);
    expect(transport).not.toHaveBeenCalled();
  } finally {
    transport.mockRestore();
  }
});

test('scope response limits and deadlines preserve ordinary transport timeout compatibility', async () => {
  const { createOpenSearch, SearchUnavailableError } = await import('../../src/search/opensearch.ts');
  const transport = spyOn(globalThis, 'fetch').mockImplementation(
    Object.assign(async () => new Response('{"oversized":true}'), { preconnect: nativePreconnect }),
  );
  const timer = spyOn(globalThis, 'setTimeout');
  try {
    const client = createOpenSearch('http://localhost:9200');
    await client.request('GET', '/native', undefined, { timeoutMs: 20000 });
    expect(timer.mock.calls[0]?.[1]).toBe(20000);
    await expect(
      client.request('GET', '/native', undefined, {
        timeoutMs: 20000,
        work: { bytes: 4, deadline: Date.now() + 5000, settle() {} },
      }),
    ).rejects.toBeInstanceOf(SearchUnavailableError);
    expect(timer.mock.calls[1]?.[1]).toBeGreaterThan(0);
    expect(timer.mock.calls[1]?.[1]).toBeLessThanOrEqual(5000);
  } finally {
    transport.mockRestore();
    timer.mockRestore();
  }
});

// Product creation, normal projection and the actual resolved service share native evidence.
test('a real product-created catalogue subject has ordered native scope evidence through the resolved service', async () => {
  const { randomUUID } = await import('node:crypto');
  const { createOpenSearch } = await import('../../src/search/opensearch.ts');
  const { createSearchService } = await import('../../src/search/service.ts');
  const { createKernel, createKernelAccessResolver } = await import('../../src/http/kernel.ts');
  const { subjectSource } = await import('../../src/semantic/search-source.ts');
  const { createSemanticDriver } = await import('../semantic/outcome-driver.ts');
  const { closeOwnedSemanticAuth } = await import('../semantic/outcome-auth.ts');
  const { createSubjectIndex, subjectIndexName, subjectAlias } = await import('../../src/search/indices.ts');
  const { installTemplates } = await import('../../src/search/query.ts');
  const { removeOwnedTemplates } = await import('./support/remove-owned-search.ts');
  const { documentActions, bulkLines } = await import('../../src/search/document.ts');
  const { subjectPartition } = await import('../../src/search/source.ts');
  const search = createOpenSearch(process.env.OPENSEARCH_URL!);
  const prefix = `ordered-${randomUUID().replaceAll('-', '').slice(0, 20)}-`;
  let native:
    | {
        pool: Pool;
        routeKey: Uint8Array;
        access: LeafOptions['access'];
        source: ReturnType<typeof subjectSource>;
        service: ReturnType<typeof createSearchService>;
      }
    | undefined;
  const driver = await createSemanticDriver(
    (config) => {
      const source = subjectSource(config.pool, config.routeKey!);
      const service = createSearchService({
        pool: config.pool,
        client: search,
        prefix,
        source,
        cursors: config.tokens!,
        library,
        ...(config.clock ? { clock: config.clock } : {}),
      });
      const resolver = createKernelAccessResolver({
        pool: config.pool,
        tokens: config.tokens!,
        clock: config.clock ?? (() => new Date()),
        deadlineNow: () => Date.now(),
        ...(config.access ? { access: config.access } : {}),
      });
      return createKernel({
        ...config,
        search: service,
        realmRoleReader: resolver.realmRoleReader,
        access(catalogue) {
          const access = resolver.resolveAccess(catalogue);
          native = { pool: config.pool, routeKey: config.routeKey!, access, source, service };
          return access;
        },
      });
    },
    { strictCleanup: true },
  );
  let created = false;
  let startedInstallation = false;
  try {
    const response = await driver.request(
      'editor',
      'POST',
      '/v1/subjects',
      { type: 'schema:Book', labels: { en: 'Actual ordered scope outcome' } },
      { 'Idempotency-Key': `"${randomUUID()}"` },
    );
    expect(response.status).toBe(201);
    const subject = response.body.subject;
    if (!subject || typeof subject !== 'object' || !('id' in subject) || typeof subject.id !== 'string' || !native)
      throw new Error('The real product did not create a native subject/runtime');
    const resolved = native;
    const id = subject.id;
    const snapshot = await native.source.read(subjectPartition(id), [id]);
    startedInstallation = true;
    await installTemplates(search, prefix);
    await createSubjectIndex(search, prefix, 1);
    created = true;
    await search.bulk(bulkLines(subjectIndexName(prefix, 1), documentActions(snapshot, [id])), {
      query: { refresh: 'wait_for' },
    });
    await search.request('POST', '/_aliases', {
      actions: [{ add: { index: subjectIndexName(prefix, 1), alias: subjectAlias(prefix) } }],
    });
    // The public reader must use the genuine link projection. Only pause its
    // independent relay while registering the 4,096 serializable home steps.
    expect((await driver.request('anonymous', 'GET', `/v1/subjects/${id}`)).status).toBe(200);
    await driver.projection('paused');
    const account = await driver.fixtures.person('editor');
    const deadline = Date.now() + 600000;
    const actor = await native.access.authenticate(account.bearer, { pool: native.pool, deadline });
    const cold = createSearchScopeForService(native.service, {
      access: native.access,
      actor,
      deadline,
      routeKey: native.routeKey,
    });
    const filter = { type: { in: ['schema:Book'] } };
    // This local service has no Search scheduler. Its first request can only retain
    // the public definition and commit the first structural page, never serve it.
    await expect(cold.prepare(filter)).rejects.toMatchObject({ code: 'semantic_not_ready' });
    const { createScopePreparation } = await import('../../src/search/scope-preparation.ts');
    const { IDENTITY_PUBLIC_CAPTURE_PROGRESS } = await import('../../src/semantic/events.ts');
    const initial = await native.pool.query<{
      scope_id: string;
      revision: string;
      capture: string;
      definition_id: string;
    }>(
      `SELECT scope_id,revision::text,frontier->>'captureId' AS capture, definition->'definition'->>'readDefinition' AS definition_id
       FROM search.scope_preparation WHERE partition_no=0 AND prefix=$1
       AND definition->>'kind'='public' AND state='capture' AND frontier->>'value' IS NOT NULL`,
      [prefix],
    );
    expect(initial.rowCount).toBe(1);
    const { scope_id: scopeId, revision: first, capture } = initial.rows[0]!;
    const opening = await native.pool.query<{ phase: string }>(
      `SELECT data->>'phase' AS phase FROM core.outbox
       WHERE type=$1 AND data->>'captureId'=$2 ORDER BY phase`,
      [IDENTITY_PUBLIC_CAPTURE_PROGRESS, capture],
    );
    expect(opening.rows.map(({ phase }) => phase)).toEqual(['advanced', 'exported', 'opened']);
    const config = {
      pool: native.pool,
      prefix,
      access: native.access,
      routeKey: native.routeKey,
      search,
      clock: () => new Date(),
    };
    // The retained ID and verified release alone cannot authorize a different
    // source epoch. A rejected step writes neither the frontier nor an event.
    const { createPublicIdentitySourceCapture, createPublicFilterSourceBinding, publicFilterSource } =
      await import('../../src/search/native-bindings.ts');
    const binding = createPublicFilterSourceBinding(native.pool, native.routeKey, native.access);
    const resolvedInput = await binding.readDefinition?.(
      { source: publicFilterSource(config), id: initial.rows[0]!.definition_id },
      { deadline },
    );
    if (resolvedInput?.status !== 'resolved') throw new Error('Public scope lost its native definition');
    const exact = resolvedInput.definition;
    const drift = await createPublicIdentitySourceCapture(config).capturePage({
      definition: { ...exact, source: { ...exact.source, epoch: exact.source.epoch + 1 } },
      frontier: null,
      retainedCaptureId: capture,
      inputLimit: 1,
      context: { deadline },
    });
    expect(drift).toMatchObject({ status: 'changed', cost: { frontierWrites: 0, resultWrites: 0 } });
    const producer = createScopePreparation(config);
    // Only a newly committed source step can supply another dispatch.
    // An unchanged or refused step is terminal, even before the test deadline.
    let revision: string | null = first;
    for (let step = 0; step < 4 * 4096 && revision; step++) {
      if (Date.now() >= deadline) throw new Error('Native scope producer deadline elapsed');
      const next = await producer.run(scopeId, revision, process.env);
      if (next === revision) throw new Error('Native scope producer made no structural progress');
      revision = next;
    }
    expect(revision).toBeNull();
    // A stale dispatch cannot spend another turn or publish a new observation.
    expect(await producer.run(scopeId, first, process.env)).toBeNull();
    const settled = await native.pool.query<{ state: string; complete: boolean; home: number }>(
      `SELECT p.state,c.complete,c.home FROM search.scope_preparation p
       JOIN semantic.identity_public_capture c ON c.partition_no=p.partition_no AND c.capture_id=($3::text)::uuid
       WHERE p.partition_no=0 AND p.prefix=$1 AND p.scope_id=$2 AND p.observation->>'captureId'=$3::text`,
      [prefix, scopeId, capture],
    );
    expect(settled.rows).toEqual([{ state: 'ready', complete: true, home: 4096 }]);
    await driver.projection('running');
    // A background capture is not an Access decision. Mint the actual native
    // read time and authenticate the same account for the new request.
    const { mintReadTime, releaseOperationalTime } = await import('../../src/command/command.ts');
    const { withConnection } = await import('../../src/database/pool.ts');
    await driver.fixtures.renewCredential(account, 10_000);
    const currentActor = await native.access.authenticate(account.bearer, { pool: native.pool, deadline });
    expect(currentActor).toEqual(actor);
    const nativeT = await withConnection(native.pool, (client) => mintReadTime(client));
    try {
      const scope = createSearchScopeForService(native.service, {
        access: native.access,
        actor: currentActor,
        deadline,
        routeKey: native.routeKey,
        nativeT,
      });
      const allocation = scopeAllowance(256, 'insufficient-authority');
      const constrained = new ScopeWork({
        ...allocation,
        remaining: { ...allocation.remaining, identityMetadataRows: 1000 },
      });
      const reservation = {
        rawKeys: 256,
        native: { points: 4096, witnesses: 8192, rows: 65536, bytes: 4194304, emptySeeks: 256 },
      };
      const withheld = await evaluateScopeSubjects({
        pool: native.pool,
        options: { access: native.access, actor: currentActor, deadline, routeKey: native.routeKey, nativeT },
        plan: compileCurrentOwnerFilter(filter),
        basis: 'f'.repeat(64),
        subjects: [id],
        reservation,
        work: constrained,
      });
      // The signed-in inverse lookup requires 1,001 metadata keys. It cannot
      // borrow the spare candidate keys or turn an unread denial into success.
      expect(withheld.values).toEqual(['not_proven']);
      expect(constrained.receipt().used.identityMetadataRows).toBeLessThanOrEqual(1000);
      expect(constrained.remaining().remaining.candidateKeys).toBeGreaterThan(0);
      const prepared = await scope.prepare(filter);
      const page = await scope.prefix(prepared, { afterSubject: null, quota: 1, budget: 2 });
      expect(page.hits.map((hit) => hit.id)).toEqual([id]);
      const evaluation = await scope.evaluate(prepared, [id], reservation);
      const charged = scope.work(evaluation).used;
      expect(charged.identityMetadataRows).toBeGreaterThan(1000);
      expect(charged.identityMetadataRows).toBeLessThanOrEqual(allocation.remaining.identityMetadataRows);
      expect(charged.candidateKeys).toBe(evaluation.usage.keys);
      expect(evaluation.values).toEqual([true]);
      expect(evaluation.basis).toEqual(prepared.basis);
      expect(evaluation.usage.keys).toBeLessThanOrEqual(256);
      expect((await driver.request('anonymous', 'GET', `/v1/subjects/${id}`)).status).toBe(200);
      expect(() =>
        createSearchScopeForService(
          { ...resolved.service },
          { access: resolved.access, actor, deadline, routeKey: resolved.routeKey },
        ),
      ).toThrow();
    } finally {
      releaseOperationalTime(nativeT);
    }
  } finally {
    if (created) await search.request('DELETE', `/${subjectIndexName(prefix, 1)}`);
    if (startedInstallation) await removeOwnedTemplates(search, prefix);
    await driver.close();
    await closeOwnedSemanticAuth();
  }
}, 600000);

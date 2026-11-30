import { expect, test } from 'bun:test';
import type { PoolClient, QueryConfig } from 'pg';
import { fixture, nativeProducer, readContext, statement } from './support/public-filter-source.ts';
import {
  createPublicFilterSourceBinding,
  readNativePublicFilterPublicationCompletion,
} from '../../src/semantic/public-filter-source-binding.ts';
import { createSubjectSourceKeyPages } from '../../src/semantic/subject-source-key-pages.ts';
import { createSearchGenerationPublication } from '../../src/search/generation-publication.ts';
import { decodeGenerationPublicationQueried } from '../../src/search/generation-publication-pin.ts';
import type { RetainedRepairPage } from '../../src/search/public-filter-custody-contract.ts';
import {
  createPublicFilterCustody,
  decodePublicFilterNativeState,
  encodePublicFilterNativeState,
  readPublicFilterRepairSettlement,
} from '../../src/search/public-filter-custody.ts';
import { createOpenSearch, OpenSearchError, SearchUnavailableError } from '../../src/search/opensearch.ts';
import { createSubjectIndex, subjectAlias, subjectIndexName, subjectGenerations } from '../../src/search/indices.ts';
import { createSearchWriterGuard } from '../../src/search/writer-guard.ts';
import { createRatedSubjectSource } from '../../src/search/rated-source.ts';
import { subjectListingSource } from '../../src/library/listing-counts.ts';
import { subjectConsumer } from '../../src/search/runner.ts';
import { createDefaultPublicFilterRuntime } from '../../src/search/public-runtime.ts';
import { PUBLIC_PREPARATION_BUDGET_MS } from '../../src/search/public-preparation-store.ts';
import { PUBLIC_FILTER_REPAIR_ACK_BATCH_LIMIT } from '../../src/semantic/public-filter-repair-chain.ts';
import { anchorRoute, partitionOf, routeOf } from '../../src/route/route.ts';

// Each publication certifies its entire Source population. A different case's retained Subjects belong to a separate database.
test('generation restart keeps the original Source proof through lost observation, dispatch and drained replies', async () => {
  const f = await fixture({ isolated: true });
  const { publicFilterSource } = await nativeProducer();
  const source = publicFilterSource(f.config);
  const search = createOpenSearch(process.env.OPENSEARCH_URL!);
  const prefix = `source-publish-${crypto.randomUUID().slice(0, 8)}-`;
  const target = subjectIndexName(prefix, 2);
  const workerContext = () => ({ deadline: Date.now() + PUBLIC_PREPARATION_BUDGET_MS });
  const custody = createPublicFilterCustody(f.db.pool);
  type HeldCopy = {
    phase: string;
    pass: string;
    fence: string;
    frontier: string;
    bootstrap: string;
    execution: string;
  };
  const heldCopy = async (job: string): Promise<HeldCopy> =>
    (
      await f.db.admin.query<HeldCopy>(
        `SELECT j.phase,j.pass::text,j.fence,j.bootstrap,j.execution,g.publication_revision::text AS frontier
         FROM search.generation_publication j JOIN search.identity_writer_gate g
           ON (g.partition_no,g.physical_target,g.publication_fence)=(j.partition_no,j.physical_target,j.fence::uuid)
         WHERE j.partition_no=0 AND j.job=$1`,
        [job],
      )
    ).rows[0]!;
  let unavailableDrains = 0;
  let confirmedOutages = 0;
  let beforeOutage: HeldCopy | undefined;
  let failInventory = false;
  let rejectedInventoryReads = 0;
  const observedClients = new WeakSet<PoolClient>();
  f.db.pool.on('acquire', (client) => {
    if (observedClients.has(client)) return;
    observedClients.add(client);
    const query = client.query.bind(client);
    client.query = ((sql: unknown, ...args: unknown[]) => {
      // Keep the fixture's real transaction/parameters. PostgreSQL must reject the inventory read.
      const statement = typeof sql === 'object' && sql !== null && 'text' in sql ? sql.text : sql;
      if (
        failInventory &&
        typeof statement === 'string' &&
        statement.includes('WITH RECURSIVE occupied(home, ordinal)')
      ) {
        rejectedInventoryReads++;
        const text = statement.replace('FROM search.identity_writer', 'FROM pg_temp.unavailable_writer');
        sql = typeof sql === 'string' ? text : { ...Object(sql), text, name: undefined };
      }
      return Reflect.apply(query, undefined, [sql, ...args]);
    }) as typeof client.query;
  });
  let readerBlocked = false;
  let reader: { observation: string; token: string } | undefined;
  let readerPayload: string | null;
  let observationLost = false,
    dispatchLost = false,
    drainLost = false;
  let book: string;
  let lateBody: readonly unknown[] | undefined;
  let lateChanged = false;
  let original:
    | Extract<
        Awaited<ReturnType<typeof readNativePublicFilterPublicationCompletion>>,
        { status: 'pending' | 'complete' }
      >['publication']
    | undefined;
  const nativeQuery = f.db.pool.query.bind(f.db.pool);
  f.db.pool.query = ((sql: unknown, ...args: unknown[]) => {
    const result = Reflect.apply(nativeQuery, undefined, [sql, ...args]);
    if (observationLost || typeof sql !== 'string' || !sql.includes('SET publication_job=')) return result;
    return Promise.resolve(result).then(() => {
      observationLost = true;
      throw new Error('Lost generation Source association reply');
    });
  }) as typeof f.db.pool.query;
  const transport: typeof search = {
    request: search.request.bind(search),
    async bulk<T = unknown>(lines: readonly unknown[], options?: Parameters<typeof search.bulk>[1]) {
      if (observationLost && !lateBody) {
        const at = lines.findIndex((line) => (line as { index?: { _id: string } }).index?._id === book);
        if (at >= 0) lateBody = structuredClone(lines.slice(at, at + 2));
      }
      const result = await search.bulk<T>(lines, options);
      if (observationLost && !dispatchLost) {
        dispatchLost = true;
        throw new SearchUnavailableError('Lost original native dispatch reply');
      }
      return result;
    },
  };
  const nativeWriter = (searchTransport: typeof search) =>
    createSearchWriterGuard({
      pool: f.db.pool,
      search: searchTransport,
      index: target,
      consumer: subjectConsumer(prefix, 2),
      source: createRatedSubjectSource(f.db.pool, f.config.routeKey).source,
      listing: subjectListingSource(f.db.pool),
    });
  const project = async (id: string) => {
    const partition = partitionOf(routeOf(id)!);
    const head = await f.db.pool.query<{ position: string }>(
      'SELECT position::text FROM core.partition WHERE partition_no=$1',
      [partition],
    );
    await nativeWriter(search).write(partition, [id], BigInt(head.rows[0]!.position));
  };
  let changedUnderFence: { id: string; fence: string; pass: string } | undefined;
  let releasedForSourceChange = false;
  const open = () => {
    const writer = nativeWriter(transport);
    const fence = writer.fencePublication.bind(writer);
    Object.assign(writer, {
      async fencePublication(...args: Parameters<typeof fence>) {
        if (!readerBlocked) {
          const binding = createPublicFilterSourceBinding(f.db.pool, f.config.routeKey, f.config.access);
          const complete = await readNativePublicFilterPublicationCompletion(
            binding,
            { job: args[0].job },
            readContext(),
          );
          if (complete.status !== 'complete') throw new Error(complete.reason);
          const acquired = await custody.acquire(complete.publication.queried, { deadline: Date.now() + 300000 });
          if (acquired.status !== 'acquired') throw new Error(acquired.reason);
          reader = acquired.use;
          readerPayload = (
            await f.db.pool.query(
              'SELECT prepared_rows FROM search.public_filter_observation WHERE partition_no=0 AND observation=$1',
              [reader.observation],
            )
          ).rows[0].prepared_rows;
        }
        return fence(...args);
      },
    });
    const drain = writer.drainPublication.bind(writer);
    Object.assign(writer, {
      async drainPublication(...args: Parameters<typeof drain>) {
        if (unavailableDrains < 2) {
          beforeOutage ??= await heldCopy(args[0].job);
          expect(beforeOutage.fence).toBe(args[0].fence);
          failInventory = true;
          try {
            const unavailable = await drain(...args);
            unavailableDrains++;
            return unavailable;
          } finally {
            failInventory = false;
          }
        }
        const result = await drain(...args);
        if (reader) {
          expect(result.status).toBe('draining');
          const binding = createPublicFilterSourceBinding(f.db.pool, f.config.routeKey, f.config.access);
          const complete = await readNativePublicFilterPublicationCompletion(
            binding,
            { job: args[0].job },
            readContext(),
          );
          if (complete.status !== 'complete') throw new Error(complete.reason);
          expect((await custody.acquire(complete.publication.queried, readContext())).status).not.toBe('acquired');
          expect(
            (
              await f.db.pool.query(
                'SELECT prepared_rows FROM search.public_filter_observation WHERE partition_no=0 AND observation=$1',
                [reader.observation],
              )
            ).rows[0].prepared_rows,
          ).toBe(readerPayload);
          expect((await custody.release(reader, readContext())).status).toBe('released');
          reader = undefined;
          readerBlocked = true;
        }
        if (result.status === 'drained' && !drainLost) {
          drainLost = true;
          const id = await f.create();
          await f.propose(book, id);
          changedUnderFence = { id, fence: args[0].fence, pass: (await heldCopy(args[0].job)).pass };
          throw new SearchUnavailableError('Lost completed native drain reply');
        }
        return result;
      },
    });
    const binding = createPublicFilterSourceBinding(f.db.pool, f.config.routeKey, f.config.access);
    return createSearchGenerationPublication({
      pool: f.db.pool,
      search: transport,
      source,
      sourceKeys: createSubjectSourceKeyPages(f.db.pool, f.config.routeKey, f.config.access),
      binding,
      readPublicationCompletion: (request, context) =>
        readNativePublicFilterPublicationCompletion(binding, request, context),
      clock: f.config.clock,
      meaning: f.meaning,
      writerGuard: writer,
    });
  };
  try {
    book = await f.create('schema:Book');
    await createSubjectIndex(search, prefix, 1);
    await createSubjectIndex(search, prefix, 2);
    await search.request('POST', '/_aliases', {
      actions: [{ add: { index: subjectIndexName(prefix, 1), alias: subjectAlias(prefix) } }],
    });
    // The normal relay owns the first settled projection before publication can inspect this home.
    await project(book);
    await search.request('POST', `/${target}/_refresh`);
    const binding = createPublicFilterSourceBinding(f.db.pool, f.config.routeKey, f.config.access);
    const resolved = await binding.resolve(
      {
        source,
        meaning: f.meaning,
        capture: {
          sort: 'id',
          size: 1,
          filterDocument: undefined,
          text: undefined,
          catalogueCoverage: true,
          catalogueNameSort: true,
        },
      },
      readContext(),
    );
    if (resolved.status !== 'resolved') throw new Error(resolved.reason);
    const registered = await custody.register(
      {
        definition: resolved.definition,
        physicalTarget: target,
        consumerGeneration: '2',
        projectionGeneration: resolved.definition.readDefinition,
      },
      search,
      readContext(),
    );
    if (registered.status !== 'registered') throw new Error(registered.reason);
    let publication = open();
    const prepared = await publication.prepare(registered.consumer, workerContext());
    if (prepared.status !== 'preparing') throw new Error(prepared.reason);
    const job = prepared.job;
    let activated = false;
    for (let step = 0; step < 40000; step++) {
      const progress = await publication.step(job, workerContext());
      if (progress.status === 'reconciled') {
        const result = await publication.activate(job, workerContext());
        if (unavailableDrains > confirmedOutages) {
          expect(rejectedInventoryReads).toBe(unavailableDrains);
          expect(result).toMatchObject({ status: 'unavailable', reason: 'dependency_unavailable' });
          expect(await heldCopy(job.job)).toEqual(beforeOutage!);
          expect((await subjectGenerations(search, prefix)).active).toBe(1);
          confirmedOutages++;
        }
        if (result.status === 'activated') {
          activated = true;
          break;
        }
      }
      if (changedUnderFence && !releasedForSourceChange) {
        const released = await f.db.admin.query<{ pass: string }>(
          `SELECT j.pass::text FROM search.generation_publication j JOIN search.identity_writer_gate g
             USING(partition_no,physical_target) WHERE j.job=$1 AND g.publication_released_fence=$2
             AND g.publication_fence IS NULL`,
          [job.job, changedUnderFence.fence],
        );
        if (released.rowCount) {
          expect(BigInt(released.rows[0]!.pass)).toBeGreaterThan(BigInt(changedUnderFence.pass));
          expect((await subjectGenerations(search, prefix)).active).toBe(1);
          // The real source changed while the prior fence held. Its waiting ordinary projections can now settle.
          await project(changedUnderFence.id);
          await project(book);
          releasedForSourceChange = true;
        }
      }
      if (observationLost && !original) {
        const completion = await readNativePublicFilterPublicationCompletion(binding, { job: job.job }, readContext());
        expect('publication' in completion).toBe(true);
        if (!('publication' in completion)) throw new Error(completion.reason);
        original = completion.publication;
        // A current native change is repaired without substituting a new cut or execution.
        await f.propose(book, await f.create());
      }
      if (lateBody && !lateChanged) {
        await f.propose(book, await f.create());
        lateChanged = true;
      }
      // Reopen native factories after every bounded call, including all three lost replies.
      await publication.close();
      publication = open();
      const active = (await subjectGenerations(search, prefix)).active;
      if (active === 2) {
        // OpenSearch commits the alias under the original intent before the next turn confirms metadata.
        expect(await heldCopy(job.job)).toMatchObject({
          phase: 'intent',
          bootstrap: original!.bootstrap,
          execution: original!.execution,
        });
      } else expect(active).toBe(1);
    }
    await publication.close();
    expect({ activated, observationLost, dispatchLost, drainLost }).toEqual({
      activated: true,
      observationLost: true,
      dispatchLost: true,
      drainLost: true,
    });
    const completed = await readNativePublicFilterPublicationCompletion(binding, { job: job.job }, readContext());
    expect(completed.status).toBe('complete');
    if (completed.status !== 'complete') throw new Error(completed.reason);
    expect(confirmedOutages).toBe(2);
    expect(releasedForSourceChange).toBe(true);
    expect(readerBlocked).toBe(true);
    expect(completed.publication).toEqual(original!);
    expect(completed.observation.routingComplete).toBe(true);
    expect(completed.observation.unacknowledged).toEqual([]);
    const proof = (
      await f.db.pool.query(
        `SELECT o.consumer_work,o.prepared_rows,o.expires_at::text FROM search.public_filter_observation o
         JOIN search.public_filter_registration r ON (r.partition_no,r.id)=(o.partition_no,o.registration)
         WHERE r.physical_target=$1`,
        [target],
      )
    ).rows;
    // Temporary materialization has retired; only payload-free original proof custody remains.
    expect(proof).toHaveLength(1);
    expect(decodePublicFilterNativeState(proof[0].prepared_rows)).toEqual([]);
    expect(decodePublicFilterNativeState(proof[0].consumer_work)).toMatchObject({
      execution: job.job,
      materializing: null,
      dispatch: null,
      queried: original!.queried,
    });
    expect(proof[0].expires_at).toBe(String(Number.MAX_SAFE_INTEGER));
    expect((await subjectGenerations(search, prefix)).active).toBe(2);
    expect((await custody.acquire(completed.publication.queried, readContext())).status).not.toBe('acquired');
    expect(lateChanged).toBe(true);
    const current = await search.request('GET', `/${target}/_doc/${book}`);
    const late = await search.bulk<{ items: { index: { status: number } }[] }>(lateBody!);
    expect(late.items[0]!.index.status).toBe(409);
    expect((await search.request('GET', `/${target}/_doc/${book}`)).body).toEqual(current.body);
    const restarted = open();
    expect((await restarted.activate(job, readContext())).status).toBe('activated');
    await restarted.close();
  } finally {
    try {
      await custody.close();
      for (const generation of [1, 2]) {
        try {
          await search.request('DELETE', `/${subjectIndexName(prefix, generation)}`);
        } catch (error) {
          if (!(error instanceof OpenSearchError && error.status === 404 && error.type === 'index_not_found_exception'))
            throw error;
        }
      }
    } finally {
      await f.close();
    }
  }
}, 1200000);

test('an unfenced engine page completes after exact inline replay of an advanced Subject home', async () => {
  const f = await fixture({ isolated: true });
  const search = createOpenSearch(process.env.OPENSEARCH_URL!);
  const prefix = `source-inline-replay-${crypto.randomUUID().slice(0, 8)}-`;
  const target = subjectIndexName(prefix, 1);
  const runtime = createDefaultPublicFilterRuntime({ ...f.config, search, prefix });
  const writer = createSearchWriterGuard({
    pool: f.db.pool,
    search,
    index: target,
    consumer: subjectConsumer(prefix, 1),
    source: createRatedSubjectSource(f.db.pool, f.config.routeKey).source,
    listing: subjectListingSource(f.db.pool),
  });
  try {
    const book = await f.create('schema:Book');
    const person = await f.create('schema:Person');
    const position = async (id: string) =>
      (
        await f.db.pool.query<{ position: string }>('SELECT position::text FROM core.partition WHERE partition_no=$1', [
          partitionOf(routeOf(id)!),
        ])
      ).rows[0]!.position;
    await createSubjectIndex(search, prefix, 1);
    const admitted = await runtime.preparePublication(1, readContext());
    if (admitted.status !== 'preparing') throw new Error(admitted.reason);
    const { job } = admitted;
    expect(await runtime.publication.step(job, readContext())).toMatchObject({
      status: 'unready',
      reason: 'source_pending',
    });
    const enrollmentStep = await runtime.publication.step(
      job,
      { deadline: Date.now() + PUBLIC_PREPARATION_BUDGET_MS },
      { enrollSource: true },
    );
    expect(enrollmentStep).toMatchObject({ status: 'progress', sourceAdvanced: true });
    const {
      rows: [enrollment],
    } = await f.db.pool.query<{
      state: string;
      coverage_after: number;
      opened_observation: boolean;
    }>(
      `SELECT b.state,b.coverage_after,EXISTS (
         SELECT FROM search.public_filter_observation o
         JOIN search.public_filter_registration r ON (r.partition_no,r.id)=(o.partition_no,o.registration)
         WHERE r.physical_target=j.physical_target
       ) AS opened_observation
       FROM search.generation_publication j
       JOIN semantic.public_filter_bootstrap b
         ON b.partition_no=j.source_home AND b.read_definition::text=j.binding->>'readDefinition'
       WHERE j.partition_no=0 AND j.job=$1`,
      [job.job],
    );
    expect(enrollment).toMatchObject({ state: 'capturing', opened_observation: false });
    expect(enrollment!.coverage_after).toBeGreaterThan(0);
    const reconciliation = async () =>
      (
        await f.db.pool.query(
          'SELECT revision,phase,home,after_route,after_id,pit,engine_after FROM search.generation_publication WHERE job=$1',
          [job.job],
        )
      ).rows[0];
    const retained = await reconciliation();
    expect(await runtime.publication.step(job, readContext(), { enrollSource: true })).toMatchObject({
      status: 'progress',
      sourceAdvanced: true,
    });
    expect(await reconciliation()).toEqual(retained);
    expect(await subjectGenerations(search, prefix)).toMatchObject({ active: null });
    for (const id of [book, person]) await writer.write(partitionOf(routeOf(id)!), [id], BigInt(await position(id)));
    const publication = async () =>
      (
        await f.db.pool.query<{ phase: string; pit: string | null; has_cursor: boolean }>(
          'SELECT phase,pit,engine_after IS NOT NULL AS has_cursor FROM search.generation_publication WHERE job=$1',
          [job.job],
        )
      ).rows[0]!;
    for (let turn = 0; turn < 24 && !(await publication()).pit; turn++) {
      expect((await runtime.publication.step(job, readContext())).status).toBe('progress');
    }
    const before = await publication();
    expect(before).toMatchObject({ phase: 'engine', has_cursor: false });
    expect(before.pit).toBeTruthy();

    const original = await position(book);
    await f.propose(book, person);
    const advanced = await position(book);
    expect(BigInt(advanced)).toBeGreaterThan(BigInt(original));
    expect((await runtime.publication.step(job, readContext())).status).toBe('progress');
    expect(await publication()).toMatchObject({ phase: 'engine', has_cursor: true });
    const witness = await f.db.pool.query<{ position: string }>(
      'SELECT position::text FROM search.generation_publication_home WHERE (partition_no,job)=($1,$2)',
      [partitionOf(routeOf(book)!), job.job],
    );
    expect(witness.rows).toEqual([{ position: advanced }]);
    expect((await subjectGenerations(search, prefix)).active).toBeNull();
  } finally {
    try {
      await runtime.close();
    } finally {
      try {
        await search.request('DELETE', `/${target}`);
      } finally {
        await f.close();
      }
    }
  }
}, 120_000);

test('native publication starts repair from the original adopted Source execution and acknowledges a bounded prefix', async () => {
  const f = await fixture({ isolated: true });
  const search = createOpenSearch(process.env.OPENSEARCH_URL!);
  const prefix = `source-repair-start-${crypto.randomUUID().slice(0, 8)}-`;
  const target = subjectIndexName(prefix, 1);
  const runtime = createDefaultPublicFilterRuntime({ ...f.config, search, prefix });
  try {
    const keyInFirstHome = () => {
      let key: string;
      do {
        key = crypto.randomUUID();
      } while (
        partitionOf(anchorRoute(f.config.routeKey, [f.accounts.editor, 'subject.create', key].join('\n'))) !== 0
      );
      return key;
    };
    const author = await f.create('schema:Person', {}, keyInFirstHome());
    const book = await f.create(
      'schema:Book',
      { 'schema:author': [statement('schema:author', author)] },
      keyInFirstHome(),
    );
    const partition = partitionOf(routeOf(book)!);
    expect(partition).toBe(0);
    const { publicFilterSource } = await nativeProducer();
    const independent = publicFilterSource({ ...f.config, pool: f.db.openPool() });
    await createSubjectIndex(search, prefix, 1);
    const writer = createSearchWriterGuard({
      pool: f.db.pool,
      search,
      index: target,
      consumer: subjectConsumer(prefix, 1),
      source: createRatedSubjectSource(f.db.pool, f.config.routeKey).source,
      listing: subjectListingSource(f.db.pool),
    });
    const position = await f.db.pool.query<{ position: string }>(
      'SELECT position::text FROM core.partition WHERE partition_no=$1',
      [partition],
    );
    await writer.write(partition, [author, book], BigInt(position.rows[0]!.position));
    const deadline = Date.now() + 200_000;
    const context = () => ({ deadline: Math.min(deadline, Date.now() + PUBLIC_PREPARATION_BUDGET_MS) });
    const publication = await runtime.preparePublication(1, context());
    if (publication.status !== 'preparing') throw new Error(publication.reason);
    const { job } = publication;
    const registration = await f.db.pool.query<{ definition: string }>(
      'SELECT definition FROM search.public_filter_registration WHERE partition_no=0 AND physical_target=$1',
      [target],
    );
    const retained = decodePublicFilterNativeState<{ data: { meaning: { release: unknown } } }>(
      registration.rows[0]!.definition,
    );
    expect(retained.data.meaning.release).toEqual({ authority: 'semantic.readRelease', digest: f.meaning.digest });
    const observed = new WeakSet<PoolClient>();
    const receiverCommits: { authorityReads: number; prefix: unknown[] }[] = [];
    let lostReceiverReply = false;
    let lostAdvance: { advance: string; version: bigint } | undefined;
    const linkStarts: number[] = [];
    const sourceChanges: string[] = [];
    const foldedPages: number[] = [];
    let changedFold = false;
    let competingFailure: unknown;
    f.db.pool.on('acquire', (client: PoolClient) => {
      if (observed.has(client)) return;
      observed.add(client);
      const query = client.query.bind(client);
      let authorityReads = 0;
      let prefix: unknown[] | undefined;
      let checkedLinks = false;
      let folded: number | undefined;
      client.query = ((sql: unknown, ...args: unknown[]) => {
        const statement = sql && typeof sql === 'object' && 'text' in sql ? (sql as QueryConfig) : undefined;
        const text = statement?.text ?? (typeof sql === 'string' ? sql : '');
        if (!lostAdvance && statement?.text.includes('INSERT INTO semantic.public_filter_repair_step')) {
          const state = statement.values?.find((value) => typeof value === 'string' && value.startsWith('["object",'));
          if (state) {
            const record = decodePublicFilterNativeState<{
              scanAdvance?: true;
              next: { subject: string | null; advance: string; version: bigint };
            }>(state);
            if (record.scanAdvance && record.next.subject === book) {
              lostAdvance = { advance: record.next.advance, version: record.next.version };
              // Fail the actual receipt INSERT after the separately committed command.
              sql = {
                ...statement,
                text: statement.text.replace(
                  'INSERT INTO semantic.public_filter_repair_step',
                  'INSERT INTO pg_temp.lost_repair_step',
                ),
              };
            }
          }
        }
        if (text === 'BEGIN' || text === 'ROLLBACK') {
          authorityReads = 0;
          prefix = undefined;
          checkedLinks = false;
          folded = undefined;
        }
        if (text.includes('WITH next AS MATERIALIZED') && text.includes('has_repairs,intent::jsonb')) {
          const values = (statement?.values ?? args[0]) as unknown[];
          linkStarts.push(Number(values[3]));
          checkedLinks = true;
        }
        if (text.includes('UPDATE search.public_filter_repair_verification SET progress=$5')) {
          const values = (statement?.values ?? args[0]) as unknown[];
          const progress = decodePublicFilterNativeState<{ after: number; page: number | null; winners: unknown }>(
            String(values[4]),
          );
          if (progress.after >= 0 && progress.page === null && !progress.winners) folded = progress.after;
        }
        if (statement?.text.includes('acknowledged_settlement=$7')) {
          if (statement.text.includes('FOR SHARE OF t') && statement.text.includes('FOR UPDATE OF r')) authorityReads++;
          prefix = structuredClone(statement.values);
        }
        const response = Reflect.apply(query, undefined, [sql, ...args]);
        if ((checkedLinks || folded !== undefined) && text === 'COMMIT') {
          const replace = checkedLinks ? sourceChanges.length < 2 : !changedFold;
          if (folded !== undefined) {
            foldedPages.push(folded);
            changedFold = true;
            folded = undefined;
          }
          checkedLinks = false;
          if (replace)
            return Promise.resolve(response)
              .then(async (committed) => {
                // Another consumer replaces projection bookkeeping after an original link or verified effect commits.
                const authority = async () =>
                  (
                    await f.db.admin.query<{ version: string }>(
                      "SELECT sum(revision)::text AS version FROM search.public_filter_repair_authority WHERE physical_target='@source'",
                    )
                  ).rows[0]!.version;
                const before = await authority();
                const competing = await independent.readPublicFilterProjectionPage({
                  subject: book,
                  meaning: f.meaning,
                  inputLimit: 32,
                  frontier: null,
                  context: readContext(),
                });
                expect(competing.status).toBe('complete');
                const after = await authority();
                expect(BigInt(after)).toBeGreaterThan(BigInt(before));
                sourceChanges.push(after);
                return committed;
              })
              .catch((error) => {
                competingFailure = error;
                throw error;
              });
        }
        if (sql !== 'COMMIT' || !prefix) return response;
        const committed = { authorityReads, prefix };
        return Promise.resolve(response).then((result) => {
          receiverCommits.push(committed);
          if (!lostReceiverReply) {
            lostReceiverReply = true;
            throw Object.assign(new Error('Lost committed receiver ACK reply'), { code: '08006' });
          }
          return result;
        });
      }) as typeof client.query;
    });
    const query = f.db.pool.query.bind(f.db.pool);
    const commitsAtSourceCas: number[] = [];
    let lostAckReply = false;
    f.db.pool.query = ((sql: unknown, ...args: unknown[]) => {
      const sourceCas = typeof sql === 'string' && sql.includes('SET ack_after=$6');
      if (sourceCas) commitsAtSourceCas.push(receiverCommits.length);
      const response = Reflect.apply(query, undefined, [sql, ...args]);
      if (lostAckReply || !sourceCas) return response;
      return Promise.resolve(response).then((result) => {
        if (result.rowCount !== 1) return result;
        lostAckReply = true;
        throw Object.assign(new Error('Lost committed Source ACK frontier reply'), { code: '08006' });
      });
    }) as typeof f.db.pool.query;
    let activate = false;
    let boundAttempts = 0;
    let acknowledged = 0;
    let searchPages = 0;
    let batchedScans = false;
    let last: { status: string; reason?: string; cost?: unknown } = { status: 'registered' };
    for (let turn = 0; turn < 500 && Date.now() < deadline; turn++) {
      if (!activate) {
        const step = await runtime.publication.step(job, context(), { enrollSource: true });
        last = { status: step.status, ...('reason' in step && { reason: step.reason }), cost: step.cost };
        activate = step.status === 'reconciled';
        continue;
      }
      const recoveringReceiver = !lostReceiverReply;
      const recoveringAck = !lostAckReply;
      const result = await runtime.publication.activate(job, context());
      last = { status: result.status, ...('reason' in result && { reason: result.reason }), cost: result.cost };
      if (result.status === 'preparing' && result.next === 'step') activate = false;
      const source = await f.db.pool.query<{
        state: string;
        observation: string;
        execution: string;
        root: boolean;
        ack_after: number;
        bootstrap: string;
        repair_settlement: string | null;
      }>(
        `SELECT b.bootstrap::text,b.state,b.publication_observation AS observation,b.publication_execution AS execution,
                EXISTS(SELECT 1 FROM semantic.public_filter_repair_step r
                  WHERE (r.partition_no,r.bootstrap,r.execution)=(b.partition_no,b.bootstrap,b.publication_execution)
                  AND r.predecessor IS NULL) AS root,
                COALESCE(t.ack_after,0) AS ack_after,e.repair_settlement
           FROM semantic.public_filter_bootstrap b
           LEFT JOIN search.public_filter_execution e
             ON (e.partition_no,e.observation,e.id)=(0,b.publication_observation,b.publication_execution)
           LEFT JOIN semantic.public_filter_repair_step t
             ON (t.partition_no,t.bootstrap,t.execution)=(b.partition_no,b.bootstrap,b.publication_execution)
             AND t.complete AND t.verified_root IS NOT NULL AND t.verified_next IS NULL
          WHERE (b.partition_no,b.publication_job)=(0,$1::uuid)`,
        [job.job],
      );
      const original = source.rows[0];
      if (original?.state !== 'adopted') continue;
      const pages = original.repair_settlement
        ? decodePublicFilterNativeState<{ pages: number }>(original.repair_settlement).pages
        : 0;
      if (!batchedScans && pages - searchPages >= 2) {
        const scans = await f.db.pool.query<{ state: string }>(
          `SELECT state FROM semantic.public_filter_repair_step
           WHERE (partition_no,bootstrap,execution)=(0,$1,$2)
             AND verified_ordinal>$3 AND verified_ordinal<=$4 AND input_limit=128`,
          [original.bootstrap, original.execution, searchPages, pages],
        );
        const fullScans = scans.rows.filter(({ state }) => {
          const { scan, input, next } = decodePublicFilterNativeState<{
            scan?: { kind: string; homes: number };
            input: { partition: number };
            next: { partition: number };
          }>(state);
          return scan?.kind === 'semantic' && scan.homes === 128 && next.partition === input.partition + 128;
        });
        if (fullScans.length >= 2) {
          expect(result.cost.inputKeys).toBeLessThanOrEqual(1000);
          batchedScans = true;
        }
      }
      searchPages = pages;
      expect(original.execution).toBe(job.job);
      expect(original.observation).toMatch(/^0:/);
      if (!original.root) {
        if (++boundAttempts === 8) break;
        continue;
      }
      const advanced = original.ack_after - acknowledged;
      expect(advanced).toBeGreaterThanOrEqual(0);
      expect(advanced).toBeLessThanOrEqual(PUBLIC_FILTER_REPAIR_ACK_BATCH_LIMIT);
      acknowledged = original.ack_after;
      if (recoveringReceiver && lostReceiverReply) {
        expect(advanced).toBe(0);
        expect(commitsAtSourceCas).toEqual([]);
        expect(result).toMatchObject({ status: 'preparing', next: 'activate', advanced: false });
        continue;
      }
      if (recoveringAck && lostAckReply) {
        expect(advanced).toBeGreaterThan(0);
        expect(commitsAtSourceCas).toEqual([2]);
        const [first, retry] = receiverCommits;
        expect(first!.authorityReads).toBe(1);
        expect(retry!.authorityReads).toBe(1);
        // Native budget can change a retry's width. It still starts at the
        // original Source frontier and preserves every overlapping receipt.
        expect(retry!.prefix.slice(0, 2)).toEqual(first!.prefix.slice(0, 2));
        expect(retry!.prefix.slice(3, 8)).toEqual(first!.prefix.slice(3, 8));
        const firstHomes = JSON.parse(String(first!.prefix[2])) as unknown[];
        const retryHomes = JSON.parse(String(retry!.prefix[2])) as unknown[];
        const overlap = Math.min(firstHomes.length, retryHomes.length);
        expect(overlap).toBeGreaterThan(0);
        expect(retryHomes.slice(0, overlap)).toEqual(firstHomes.slice(0, overlap));
        expect(retry!.prefix[8]).toBe(original.ack_after);
        expect(result).toMatchObject({ status: 'preparing', next: 'activate', advanced: false });
        expect(result.cost.inputKeys).toBeLessThanOrEqual(1000);
        continue;
      }
      if (advanced < 2) continue;
      expect(lostAckReply).toBe(true);
      expect(result).toMatchObject({ status: 'preparing', next: 'activate', advanced: true });
      expect(result.cost.inputKeys).toBeLessThanOrEqual(1000);
      const receipts = await f.db.pool.query<{ homes: number }>(
        `SELECT count(*)::int AS homes
         FROM search.public_filter_coverage_home h
         JOIN search.public_filter_coverage_baseline b
           ON (b.partition_no,b.registration,b.source_home,b.bootstrap)=
              (h.partition_no,h.registration,h.source_home,h.acknowledged_baseline)
         WHERE h.acknowledged_baseline=$1 AND h.acknowledged_observation=$2 AND h.acknowledged_execution=$3
           AND h.acknowledged_settlement IS NOT NULL AND h.source_home<$4
           AND h.acknowledged_position=b.source_position
           AND h.acknowledged_native_enqueue=b.native_enqueue_revision
           AND h.acknowledged_native_revision IS NOT DISTINCT FROM b.native_revision
           AND h.acknowledged_native_claim_revision IS NOT DISTINCT FROM b.native_claim_revision`,
        [original.bootstrap, original.observation, original.execution, acknowledged],
      );
      expect(receipts.rows[0]?.homes).toBe(acknowledged);
      const binding = createPublicFilterSourceBinding(f.db.pool, f.config.routeKey, f.config.access);
      const exhausted = await readNativePublicFilterPublicationCompletion(binding, { job: job.job }, context(), {
        inputKeys: 1000,
        bytes: 0,
      });
      expect(exhausted).toMatchObject({ status: 'unavailable', reason: 'owner_unavailable', cost: { inputKeys: 0 } });
      const frontier = await f.db.pool.query<{ ack_after: number }>(
        `SELECT ack_after FROM semantic.public_filter_repair_step
         WHERE (partition_no,bootstrap,execution)=(0,$1,$2) AND complete
           AND verified_root IS NOT NULL AND verified_next IS NULL`,
        [original.bootstrap, original.execution],
      );
      expect(frontier.rows).toEqual([{ ack_after: acknowledged }]);
      const batched = await runtime.publication.activate(job, context(), { batchSource: true });
      expect(batched).toMatchObject({ status: 'preparing', next: 'activate', sourceAdvanced: true });
      if (batched.status !== 'preparing' || !batched.additionalSourceCosts?.length)
        throw new Error('Expected independently budgeted Source turns in the same activation');
      for (const turn of [batched.cost, ...batched.additionalSourceCosts]) {
        expect(turn.inputKeys).toBeLessThanOrEqual(1000);
      }
      expect(receiverCommits.every(({ authorityReads }) => authorityReads === 1)).toBe(true);
      expect(batchedScans).toBe(true);
      expect(lostAdvance).toBeDefined();
      const advances = await f.db.pool.query<{ step: string; position: string; original: boolean }>(
        `SELECT a.step::text, a.position::text, a.native_xid IS NOT NULL AND a.transaction_id IS NOT NULL AND
             EXISTS (SELECT FROM core.outbox e WHERE (e.partition_no,e.position,e.epoch)=(a.partition_no,a.position,a.owner_epoch)
               AND e.type='com.rezics.semantic.public-source.advanced.v1' AND e.subject=a.subject_id::text
               AND e.data->>'bootstrap'=a.bootstrap::text AND e.data->>'execution'=a.execution) AS original
         FROM semantic.public_filter_repair_advance a
         WHERE (a.partition_no,a.bootstrap,a.execution,a.subject_id)=($1,$2,$3,$4)`,
        [partition, original.bootstrap, original.execution, book],
      );
      expect(advances.rows).toEqual([
        { step: lostAdvance!.advance, position: String(lostAdvance!.version), original: true },
      ]);
      const afterBatch = await f.db.pool.query<{ ack_after: number }>(
        `SELECT ack_after FROM semantic.public_filter_repair_step
         WHERE (partition_no,bootstrap,execution)=(0,$1,$2) AND complete
           AND verified_root IS NOT NULL AND verified_next IS NULL`,
        [original.bootstrap, original.execution],
      );
      expect(afterBatch.rows[0]!.ack_after - acknowledged).toBeGreaterThan(PUBLIC_FILTER_REPAIR_ACK_BATCH_LIMIT);
      // The receiver verifies the locally retained page chain after all 4,096 home ACKs.
      let verified: { linked: number; after: number; winners: { done: boolean } | null } | undefined;
      for (let turn = 0; turn < 160 && Date.now() < deadline; turn++) {
        await runtime.publication.activate(job, context(), { batchSource: true });
        const row = (
          await f.db.pool.query<{ progress: string | null }>(
            `SELECT progress FROM search.public_filter_repair_verification
             WHERE (partition_no,observation,execution)=(0,$1,$2)`,
            [original.observation, original.execution],
          )
        ).rows[0];
        if (row?.progress) verified = decodePublicFilterNativeState(row.progress);
        if (verified?.winners?.done) break;
      }
      if (competingFailure) throw competingFailure;
      expect(sourceChanges, JSON.stringify({ foldedPages, verified, linkStarts, pages })).toHaveLength(3);
      expect(verified?.linked).toBe(pages - 1);
      expect(verified?.after).toBe(pages - 1);
      expect(verified?.winners?.done).toBe(true);
      expect(foldedPages.length).toBeGreaterThan(0);
      expect(new Set(foldedPages).size).toBe(foldedPages.length);
      expect(linkStarts).toEqual(Array.from({ length: Math.ceil(pages / 32) }, (_, chunk) => 32 * chunk - 1));
      const queried = decodeGenerationPublicationQueried(
        (
          await f.db.pool.query<{ queried: string }>('SELECT queried FROM search.generation_publication WHERE job=$1', [
            job.job,
          ])
        ).rows[0]!.queried,
      );
      const privacy = async () =>
        BigInt(
          (
            await f.db.pool.query<{ version: string }>(
              "SELECT sum(revision)::text AS version FROM search.public_filter_repair_authority WHERE physical_target='@privacy'",
            )
          ).rows[0]!.version,
        );
      const beforeHide = await privacy();
      const repairs = await f.db.pool.query<{ intent: string }>(
        `SELECT intent FROM search.public_filter_repair_page
         WHERE (partition_no,observation,execution)=(0,$1,$2) AND has_repairs`,
        [original.observation, original.execution],
      );
      const bookPage = repairs.rows
        .map(({ intent }) => decodePublicFilterNativeState<RetainedRepairPage>(intent))
        .find((page) => page.repairs.some((repair) => repair.source.subject === book));
      if (!bookPage) throw new Error('Missing the original Book projection');
      const readBookStep = () =>
        binding.readRepairStep(
          {
            bootstrap: `0:${original.bootstrap}`,
            queried,
            execution: original.execution,
            predecessor: bookPage.predecessor,
          },
          context(),
        );
      expect((await readBookStep()).status).toBe('verified');
      await f.post(`/v1/subjects/${book}:hide`, { reason: 'Changed disclosure after verified repair' });
      expect(await privacy()).toBeGreaterThan(beforeHide);
      expect((await readBookStep()).status).not.toBe('verified');
      expect(
        (await readPublicFilterRepairSettlement(f.db.pool, { queried, execution: original.execution }, context()))
          .status,
      ).not.toBe('settled');
      console.info(
        'Native original Source acknowledgement prefix',
        JSON.stringify({
          job: job.job,
          observation: original.observation,
          acknowledged,
          advanced,
          inputKeys: result.cost.inputKeys,
        }),
      );
      return;
    }
    const terminal = await f.db.pool.query<{
      phase: string;
      source_state: string | null;
      source_ordinal: string | null;
      source_complete: boolean | null;
      ack_after: number | null;
      repair_settlement: string | null;
    }>(
      `SELECT j.phase,b.state AS source_state,t.verified_ordinal::text AS source_ordinal,
              t.complete AS source_complete,t.ack_after,e.repair_settlement
       FROM search.generation_publication j
       LEFT JOIN semantic.public_filter_bootstrap b ON (b.partition_no,b.publication_job)=(0,j.job)
       LEFT JOIN semantic.public_filter_repair_step t
         ON (t.partition_no,t.bootstrap,t.execution)=(b.partition_no,b.bootstrap,b.publication_execution)
         AND t.verified_root IS NOT NULL AND t.verified_next IS NULL
       LEFT JOIN search.public_filter_execution e
         ON (e.partition_no,e.observation,e.id)=(0,b.publication_observation,b.publication_execution)
       WHERE (j.partition_no,j.job)=(0,$1)`,
      [job.job],
    );
    const { repair_settlement, ...source } = terminal.rows[0] ?? {};
    const settlement = repair_settlement
      ? decodePublicFilterNativeState<{ pages: number; closed: boolean; fence?: unknown }>(repair_settlement)
      : undefined;
    throw new Error(
      `Original Source repair did not acknowledge a batch: ${JSON.stringify({
        job: job.job,
        acknowledged,
        last,
        source,
        searchSettlement: settlement && {
          pages: settlement.pages,
          closed: settlement.closed,
          fenced: !!settlement.fence,
        },
      })}`,
    );
  } finally {
    try {
      await runtime.close();
    } finally {
      try {
        await search.request('DELETE', `/${target}`);
      } finally {
        await f.close();
      }
    }
  }
}, 240_000);

test('publication repairs a newer settled Subject writer under its original Source acknowledgement', async () => {
  const f = await fixture({ isolated: true });
  const search = createOpenSearch(process.env.OPENSEARCH_URL!);
  const prefix = `source-renew-writer-${crypto.randomUUID().slice(0, 8)}-`;
  const target = subjectIndexName(prefix, 1);
  const runtime = createDefaultPublicFilterRuntime({ ...f.config, search, prefix });
  const context = () => ({ deadline: Date.now() + PUBLIC_PREPARATION_BUDGET_MS });
  try {
    const author = await f.create();
    const book = await f.create('schema:Book', { 'schema:author': [statement('schema:author', author)] });
    const home = partitionOf(routeOf(book)!);
    await createSubjectIndex(search, prefix, 1);
    const writer = createSearchWriterGuard({
      pool: f.db.pool,
      search,
      index: target,
      consumer: subjectConsumer(prefix, 1),
      source: createRatedSubjectSource(f.db.pool, f.config.routeKey).source,
      listing: subjectListingSource(f.db.pool),
    });
    for (const subject of [author, book]) await writer.write(partitionOf(routeOf(subject)!), [subject], 0n);
    const admitted = await runtime.preparePublication(1, context());
    if (admitted.status !== 'preparing') throw new Error(admitted.reason);
    const { job } = admitted;
    const binding = createPublicFilterSourceBinding(f.db.pool, f.config.routeKey, f.config.access);
    const completion = () => readNativePublicFilterPublicationCompletion(binding, { job: job.job }, context());
    const retained = async () =>
      (
        await f.db.pool.query(
          `SELECT j.bootstrap,j.observation,j.execution,t.step,t.verified_root,t.ack_after
       FROM search.generation_publication j
       LEFT JOIN semantic.public_filter_repair_step t ON (t.partition_no,t.bootstrap,t.execution)=(0,substring(j.bootstrap from 3)::uuid,j.execution)
         AND t.complete AND t.verified_root IS NOT NULL AND t.verified_next IS NULL
       WHERE (j.partition_no,j.job)=(0,$1)`,
          [job.job],
        )
      ).rows[0]!;
    const readWriter = async () =>
      (
        await f.db.pool.query(
          `SELECT writer_transaction_id,settled_transaction_id,repair_locator,repair_receipt
       FROM search.identity_writer WHERE (partition_no,physical_target,original_id)=($1,$2,$3)`,
          [home, target, book],
        )
      ).rows[0]!;
    const effect = async () =>
      (
        await f.db.pool.query(
          `SELECT page,item,receipt FROM search.public_filter_repair_effect
       WHERE (partition_no,observation,execution)=(0,$1,$2) ORDER BY page,item`,
          [(await retained()).observation, job.job],
        )
      ).rows;
    let next: 'step' | 'activate' = 'step';
    let original: Awaited<ReturnType<typeof retained>> | undefined;
    let historicalEffects: Awaited<ReturnType<typeof effect>> | undefined;
    let last: unknown;
    for (let turn = 0; turn < 900; turn++) {
      if (next === 'step') {
        const result = await runtime.publication.step(job, context(), { enrollSource: true });
        last = result;
        if (result.status === 'reconciled') next = 'activate';
        continue;
      }
      const result = await runtime.publication.activate(job, context());
      last = result;
      if (result.status === 'preparing' && result.next) next = result.next;
      const proof = await retained();
      if (proof.ack_after > 0 && !original) {
        original = proof;
        historicalEffects = await effect();
        const originalPage = (
          await f.db.pool.query<{ intent: string; queried: string }>(
            `SELECT p.intent,j.queried FROM search.generation_publication j
             JOIN search.public_filter_repair_page p ON (p.partition_no,p.observation,p.execution,p.ordinal)=
               (j.partition_no,j.observation,j.execution,0) WHERE (j.partition_no,j.job)=(0,$1)`,
            [job.job],
          )
        ).rows[0]!;
        const firstPage = decodePublicFilterNativeState<{ sourceStep: string; predecessor: string | null }>(
          originalPage.intent,
        );
        expect(firstPage.predecessor).toBeNull();
        const setFirstPage = (intent: string) =>
          f.db.pool.query(
            `UPDATE search.public_filter_repair_page SET intent=$3
             WHERE (partition_no,observation,execution,ordinal)=(0,$1,$2,0)`,
            [proof.observation, proof.execution, intent],
          );
        // The retained terminal and all writers are intact, but the original first edge now loops to itself.
        await setFirstPage(encodePublicFilterNativeState({ ...firstPage, predecessor: firstPage.sourceStep }));
        try {
          expect(
            await readPublicFilterRepairSettlement(
              f.db.pool,
              { queried: decodeGenerationPublicationQueried(originalPage.queried), execution: proof.execution },
              context(),
            ),
          ).toMatchObject({ status: 'unready', reason: 'binding_mismatch' });
          expect((await subjectGenerations(search, prefix)).active).toBeNull();
        } finally {
          await setFirstPage(originalPage.intent);
        }
        const first = await readWriter();
        expect(first.repair_receipt).toBeString();
        await writer.write(home, [book], 0n);
        const newer = await readWriter();
        expect(newer).toMatchObject({ repair_locator: first.repair_locator, repair_receipt: first.repair_receipt });
        expect(newer.writer_transaction_id).not.toBe(first.writer_transaction_id);
        expect((await completion()).status).toBe('pending');
        expect(await retained()).toEqual(original);
        expect((await subjectGenerations(search, prefix)).active).toBeNull();
        const historical = historicalEffects[0]!;
        const effectKey = [proof.observation, job.job, historical.page, historical.item];
        await f.db.pool.query(
          `DELETE FROM search.public_filter_repair_effect WHERE (partition_no,observation,execution,page,item)=(0,$1,$2,$3,$4)`,
          effectKey,
        );
        try {
          expect(await runtime.publication.activate(job, context())).toMatchObject({
            status: 'preparing',
            advanced: false,
          });
          expect(await readWriter()).toEqual(newer);
          expect(await retained()).toEqual(original);
        } finally {
          await f.db.pool.query(
            `INSERT INTO search.public_filter_repair_effect(partition_no,observation,execution,page,item,receipt) VALUES (0,$1,$2,$3,$4,$5)`,
            [...effectKey, historical.receipt],
          );
        }
        let fresh = await readWriter();
        for (let turn = 0; turn < 64 && fresh.repair_receipt === first.repair_receipt; turn++) {
          const renewed = await runtime.publication.activate(job, context());
          expect(renewed.status).toBe('preparing');
          fresh = await readWriter();
          expect(await retained()).toEqual(original);
        }
        expect(fresh.repair_locator).toBe(first.repair_locator);
        expect(fresh.repair_receipt).not.toBe(first.repair_receipt);
        expect(fresh.writer_transaction_id).not.toBe(newer.writer_transaction_id);
        expect(await retained()).toEqual(original);
        expect(await effect()).toEqual(historicalEffects);
        const winner = (
          await search.request<{ _source: Record<string, unknown>; _version: number }>('GET', `/${target}/_doc/${book}`)
        ).body;
        const replaceWinner = async (document: Record<string, unknown>) => {
          const result = await search.bulk<{ errors: boolean }>(
            [
              { index: { _index: target, _id: book, version: winner._version, version_type: 'external_gte' } },
              document,
            ],
            { query: { refresh: 'wait_for' } },
          );
          expect(result).toMatchObject({ errors: false });
          expect((await search.request('GET', `/${target}/_doc/${book}`)).body).toMatchObject({ _source: document });
        };
        await replaceWinner({ ...winner._source, names: ['Wrong book'] });
        try {
          expect((await completion()).status).toBe('pending');
          expect(await retained()).toEqual(original);
          expect((await subjectGenerations(search, prefix)).active).toBeNull();
        } finally {
          await replaceWinner(winner._source);
        }
      }
      if (result.status === 'activated') {
        expect(original).toBeDefined();
        expect(proof).toEqual({ ...original, ack_after: 4096 });
        if (!historicalEffects) throw new Error('Missing original Source repair effects');
        expect(await effect()).toEqual(historicalEffects);
        expect((await subjectGenerations(search, prefix)).active).toBe(1);
        return;
      }
    }
    throw new Error(`Subject renewal did not activate: ${JSON.stringify({ retained: await retained(), last })}`);
  } finally {
    try {
      await runtime.close();
    } finally {
      try {
        await search.request('DELETE', `/${target}`);
      } finally {
        await f.close();
      }
    }
  }
}, 420_000);

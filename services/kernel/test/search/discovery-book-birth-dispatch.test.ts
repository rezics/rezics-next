import { expect, test } from 'bun:test';
import { runCommand } from '../../src/command/command.ts';
import { createKernelCreditSearchSource } from '../../src/composition/runtime-defaults.ts';
import { withQueryAccounting, type QueryAccounting } from '../../src/database/pool.ts';
import { startRelays } from '../../src/events/relays.ts';
import { withScheduledRelay } from '../../src/events/scheduled-checkpoints.ts';
import { newId, partitionOf, routeOf } from '../../src/route/route.ts';
import { createDiscoveryProjection, nativeDiscoveryRegistry } from '../../src/search/account-discovery.ts';
import { searchIdentityWriterChanged } from '../../src/search/identity-epoch-participant-events.ts';
import { subjectConsumer } from '../../src/search/consumer-name.ts';
import { createSubjectIndex, subjectIndexName } from '../../src/search/indices.ts';
import { createSearchWriterGuard } from '../../src/search/writer-guard.ts';
import { createDiscoveryIndexer, createSubjectIndexer } from '../../src/search/indexer.ts';
import type { OpenSearch } from '../../src/search/opensearch.ts';
import { createRatedSubjectSource } from '../../src/search/rated-source.ts';
import { subjectTarget } from '../../src/semantic/subject.ts';
import { statement } from '../semantic/support/public-filter-source.ts';
import { explainPlanEntries, walkPlanTree } from '../support/growth-plan-walk.ts';
import { createSubjectRelayFixture } from './coverage-fixture.ts';
import { createDiscoveryFixture } from './support/discovery-fixture.ts';

test('a busy dispatch home keeps its own custody and the scheduled backlog preserves every physical winner', async () => {
  const f = await createDiscoveryFixture(
    'dispatch-' + crypto.randomUUID().slice(0, 8) + '-',
    'active',
    createSubjectRelayFixture,
  );
  const { pool, admin, index, target, listing } = f;
  const consumer = 'test_dispatch_' + crypto.randomUUID().replaceAll('-', '');
  try {
    const { source } = createRatedSubjectSource(pool, f.routeKey, createKernelCreditSearchSource(pool, f.routeKey));
    const registry = await nativeDiscoveryRegistry(pool, f.routeKey, source);
    const widths: number[] = [];
    let refreshes = 0;
    const search: OpenSearch = {
      ...f.search,
      async request<T>(...args: Parameters<OpenSearch['request']>) {
        if (args[1] === `/${index}/_refresh`) refreshes++;
        return f.search.request<T>(...args);
      },
      async bulkRaw<T>(...args: Parameters<NonNullable<OpenSearch['bulkRaw']>>) {
        expect(args[1]?.query?.refresh).toBe('false');
        const body = args[0];
        expect(Buffer.byteLength(body)).toBeLessThanOrEqual(256 * 1024);
        const width = body.trim().split('\n').length / 2;
        expect(width).toBeLessThanOrEqual(8);
        widths.push(width);
        return f.search.bulkRaw!<T>(...args);
      },
    };
    const projection = createDiscoveryProjection({ pool, search, registry, target, listing });
    const ids = new Map<number, string>();
    const { subject: tag } = await f.post('/v1/subjects', { type: 'skos:Concept', labels: { en: 'Sea stories' } });
    await admin.query(
      `INSERT INTO core.consumer_checkpoint(partition_no,consumer,epoch,position)
      SELECT partition_no,$1,CASE WHEN position=0 THEN NULL ELSE epoch END,position FROM core.partition`,
      [consumer],
    );
    async function create() {
      let key: string, home: number;
      do {
        key = crypto.randomUUID();
        home = partitionOf(subjectTarget(f.routeKey, f.accountId, key).route);
      } while (ids.has(home));
      const {
        subject: { id },
      } = await f.post(
        '/v1/subjects',
        {
          type: 'schema:Book',
          labels: { en: key },
          statements: {
            'schema:keywords': [statement('schema:keywords', tag.id)],
            'schema:wordCount': [statement('schema:wordCount', { amount: '+100000', unit: '1' })],
          },
        },
        key,
      );
      expect(partitionOf(routeOf(id)!)).toBe(home);
      ids.set(home, id);
      return home;
    }
    // Existing tests stall settlement. Instead exclude the first original
    // at intent acquisition and let its two siblings dispatch without it.
    const blocked = await create(),
      one = await create(),
      two = await create();
    // Multiple positions need not imply multiple changes to the projected document.
    const maintenance = await runCommand(pool, { maintenance: true, partition: one }, async () => ({
      value: null,
      events: searchIdentityWriterChanged(),
    }));
    const gate = Promise.withResolvers<void>();
    let members = 0;
    const paired = createDiscoveryIndexer(
      pool,
      {
        ...projection,
        createBookBirthAdmission() {
          const admit = projection.createBookBirthAdmission();
          return (home: number) => {
            const member = admit(home);
            return {
              ...member,
              async dispatch(write: Parameters<typeof member.dispatch>[0]) {
                if (++members === 3) gate.resolve();
                await gate.promise;
                return member.dispatch(write);
              },
            };
          };
        },
      },
      consumer,
    );
    const held = await admin.connect();
    await held.query('SELECT pg_advisory_lock(hashtext($1),$2::integer)', [index, blocked]);
    const running = [blocked, one, two].map((home) => withScheduledRelay(pool, () => paired.run(home)));
    try {
      await Promise.race([gate.promise, ...running]);
      expect(members).toBe(3);
      const others = await Promise.all(running.slice(1));
      expect(others.map((r) => r.status)).toEqual(['read', 'read']);
      expect(others[0]).toMatchObject({ position: maintenance.position });
      expect(widths).toEqual([2]);
      const { rows } = await admin.query(`SELECT source_id,settled FROM search.discovery_copy WHERE prefix=$1`, [
        target.prefix,
      ]);
      expect(rows.every((row) => row.settled)).toBe(true);
      expect(rows.map((row) => row.source_id).sort()).toEqual([ids.get(one)!, ids.get(two)!].sort());
    } finally {
      gate.resolve();
      held.release(true);
      await Promise.allSettled(running);
    }
    expect((await running[0]!).status).toBe('read');
    expect(widths).toEqual([2, 1]);

    // Real scanner, rated Source, engine and readmission. No barrier or
    // timing assumption about which homes meet on an actual busy worker.
    const count = 32;
    for (let i = 0; i < count; i++) await create();
    widths.length = 0;
    refreshes = 0;
    const completed = new Set<number>();
    const done = Promise.withResolvers<void>();
    const costs = { sql: 0, attempts: 0, settlements: 0 };
    const probes = new Map<string, { sql: string; operands: unknown[] }>();
    const observe: QueryAccounting = {
      connection: (dispatch) => dispatch(),
      async query(sql, operands, dispatch) {
        if (sql.includes('AS no_credit_keys') && sql.includes('AS has_base_release'))
          probes.set('subject', { sql, operands: [...operands] });
        if (sql.includes('INSERT INTO search.discovery_copy') && sql.includes('fresh AS MATERIALIZED'))
          probes.set('discovery_copy', { sql, operands: [...operands] });
        return dispatch();
      },
    };
    const relay = createDiscoveryIndexer(pool, projection, consumer);
    const scheduler = await withQueryAccounting(
      {
        connection: (dispatch) => dispatch(),
        async query(sql, operands, dispatch) {
          costs.sql++;
          if (sql.includes('INSERT INTO search.discovery_copy')) costs.attempts++;
          if (sql.includes('UPDATE search.discovery_copy c SET settled=true')) costs.settlements++;
          return observe.query(sql, operands, dispatch);
        },
      },
      async () =>
        startRelays(pool, [relay], {
          concurrency: 8,
          maxTransportHomes: 8,
          maxParkedVisibilityHomes: 8,
          intervalMs: 100,
          observeSchedule(edge) {
            if (edge.kind !== 'release' || edge.outcome === 'parked' || !ids.has(edge.partition)) return;
            if (edge.outcome !== 'read') done.reject(new Error('Discovery release ' + edge.outcome));
            else completed.add(edge.partition);
            if (completed.size === count) done.resolve();
          },
        }),
    );
    const timer = setTimeout(() => done.reject(new Error('Discovery homes did not drain')), 25_000);
    try {
      await done.promise;
    } finally {
      clearTimeout(timer);
      await scheduler.stop();
    }
    expect(widths.reduce((n, k) => n + k, 0)).toBe(count);
    expect(refreshes).toBeGreaterThan(0);
    console.info('Scheduled Discovery birth dispatch', JSON.stringify({ count, widths, refreshes, ...costs }));
    const { rows } = await admin.query(
      `SELECT c.source_id,c.position::text,c.book_write_sequence::text AS sequence,
       c.book_write_primary_term::text AS term,c.book_write_index_uuid AS uuid,c.book_write_allocation AS incarnation,
       c.book_rank_filter->'terms'->1 AS non_ascii,
       c.settled,cp.epoch=o.epoch AND cp.position>=o.position AS covered FROM search.discovery_copy c
       JOIN core.consumer_checkpoint cp ON cp.partition_no=c.route/16 AND cp.consumer=$2
       JOIN core.outbox o ON o.partition_no=cp.partition_no AND o.subject=c.source_id::text AND o.type='com.rezics.subject.created.v1'
       WHERE c.prefix=$1 AND c.kind='schema:Book'`,
      [target.prefix, consumer],
    );
    expect(rows.length).toBe(ids.size);
    const hits = await f.search.request<{
      hits: { hits: { _source: { id: string }; _version: number; _seq_no: number; _primary_term: number }[] };
    }>('POST', `/${index}/_search`, {
      size: ids.size,
      version: true,
      seq_no_primary_term: true,
      query: { match_all: {} },
    });
    const winners = new Map(hits.body.hits.hits.map((hit) => [hit._source.id, hit]));
    expect([...winners.keys()].sort()).toEqual([...ids.values()].sort());
    for (const row of rows) {
      const hit = winners.get(row.source_id)!;
      expect(row).toEqual({
        source_id: hit._source.id,
        settled: true,
        non_ascii: 0,
        covered: true,
        position: String(hit._version),
        sequence: String(hit._seq_no),
        term: String(hit._primary_term),
        uuid: target.uuid,
        incarnation: target.incarnation,
      });
    }
    // A ready cohort should only probe its own keys as unrelated Books grow.
    // Reuse exact statements and bindings from the real owner. All copies now
    // exist, so a fresh admission must refuse them without a new attempt.
    await withQueryAccounting(observe, () => source.readBookIndexCohort!([...ids.values()].slice(0, 2)));
    pool.once('acquire', (client) => {
      const query = client.query;
      client.query = ((...args: unknown[]) => {
        client.query = query;
        const request = args[0] as { name?: string; text: string; values: unknown[] };
        if (request.name === 'semantic_initial_book_opening_v1')
          probes.set('initial', { sql: request.text, operands: request.values });
        return Reflect.apply(query, client, args);
      }) as typeof client.query;
    });
    expect((await source.readBookIndexCohort!([...ids.values()].slice(0, 2), true)).size).toBe(2);
    expect([...probes.keys()].sort()).toEqual(['discovery_copy', 'initial', 'subject']);
    const client = await admin.connect();
    try {
      await client.query('BEGIN');
      const visits: { relation: string; size: number; scans: string[]; examined: number }[] = [];
      let prior = 0;
      for (const size of [1024, 8192]) {
        const unrelated = Array.from({ length: size - prior }, (_, i) => newId(((i + prior) * 4051) % 65536));
        prior = size;
        await client.query(
          `WITH subjects AS (
          INSERT INTO semantic.subject(route,subject_id,type,recorded_transaction_id,current_release)
          SELECT get_byte(uuid_send(id),10)*256+get_byte(uuid_send(id),11), id, 'schema:Book', gen_random_uuid(),
                 (SELECT current_release FROM semantic.subject LIMIT 1)
            FROM unnest($1::uuid[]) id
          RETURNING route,subject_id
        )
        INSERT INTO search.discovery_copy(route,source_id,prefix,generation,kind)
        SELECT route,subject_id,$2,1,'schema:Book' FROM subjects`,
          [unrelated, target.prefix],
        );
        await client.query('ANALYZE semantic.subject, search.discovery_copy');
        for (const [relation, { sql, operands }] of probes) {
          const result = await client.query('EXPLAIN (ANALYZE, BUFFERS, FORMAT JSON) ' + sql, operands);
          const scans: string[] = [];
          let examined = 0;
          for (const { plan } of explainPlanEntries(result.rows[0]['QUERY PLAN'])) {
            for (const { node } of walkPlanTree(plan)) {
              if (
                node['Relation Name'] !== (relation === 'initial' ? 'subject' : relation) ||
                !Number(node['Actual Loops'])
              )
                continue;
              scans.push(String(node['Node Type']));
              examined +=
                Number(node['Actual Loops']) *
                (Number(node['Actual Rows']) + Number(node['Rows Removed by Filter'] ?? 0));
            }
          }
          visits.push({ relation, size, scans, examined });
        }
      }
      console.info('Scheduled Book key probes', JSON.stringify(visits));
      for (const { scans, examined } of visits) {
        expect(scans.length).toBeGreaterThan(0);
        expect(scans).not.toContain('Seq Scan');
        expect(examined).toBeLessThanOrEqual(8);
      }
    } finally {
      await client.query('ROLLBACK');
      client.release();
    }
  } finally {
    await f.close();
  }
}, 120_000);

test('each native scheduled indexer uses the bounded original after its own admission', async () => {
  const f = await createDiscoveryFixture(
    'initial-' + crypto.randomUUID().slice(0, 8) + '-',
    'active',
    createSubjectRelayFixture,
  );
  const { pool, admin, listing, search, target } = f;
  try {
    const { source } = createRatedSubjectSource(pool, f.routeKey, createKernelCreditSearchSource(pool, f.routeKey));
    const registry = await nativeDiscoveryRegistry(pool, f.routeKey, source);
    const projection = createDiscoveryProjection({ pool, listing, search, target, registry });
    const prefix = f.fresh();
    await createSubjectIndex(search, prefix, 1);
    const consumer = subjectConsumer(prefix, 1);
    const mixed = 'paired_' + crypto.randomUUID().replaceAll('-', '');
    const index = subjectIndexName(prefix, 1);
    const options = { pool, search, source, listing, consumer, index };
    const writer = createSearchWriterGuard({ ...options, recoverRelayEnrollment: true });
    const subject = createSubjectIndexer({ ...options, writer });
    const discovery = createDiscoveryIndexer(pool, projection, mixed);
    const { subject: tag } = await f.post('/v1/subjects', { type: 'skos:Concept', labels: { en: 'Ocean' } });
    let key: string;
    let home: number;
    do {
      key = crypto.randomUUID();
      home = partitionOf(subjectTarget(f.routeKey, f.accountId, key).route);
    } while (home === partitionOf(routeOf(tag.id)!));
    await admin.query(
      `INSERT INTO core.consumer_checkpoint(partition_no,consumer,epoch,position)
       SELECT partition_no,role,CASE WHEN position=0 THEN NULL ELSE epoch END,position
       FROM core.partition CROSS JOIN unnest($1::text[]) AS role WHERE partition_no=$2`,
      [[consumer, mixed], home],
    );
    const {
      subject: { id },
    } = await f.post(
      '/v1/subjects',
      {
        type: 'schema:Book',
        labels: { en: 'Publication observation' },
        statements: {
          'schema:keywords': [statement('schema:keywords', tag.id)],
          'schema:wordCount': [statement('schema:wordCount', { amount: '+100000', unit: '1' })],
        },
      },
      key,
    );
    const calls: string[] = [];
    const watched = new WeakSet<object>();
    pool.on('acquire', (client) => {
      if (watched.has(client)) return;
      watched.add(client);
      const query = client.query;
      client.query = ((...args: unknown[]) => {
        const statement = args[0] as { name?: string };
        if (statement?.name) calls.push(statement.name);
        return Reflect.apply(query, client, args);
      }) as typeof client.query;
    });
    for (const relay of [subject, discovery]) {
      calls.length = 0;
      const advanced = await withScheduledRelay(pool, () => relay.run(home), relay.consumer);
      expect(advanced).toMatchObject({ status: 'read' });
      const opened = calls.indexOf('semantic_initial_book_opening_v1');
      expect(opened).toBeGreaterThanOrEqual(0);
      expect(calls.indexOf('semantic_search_source_relation_headers_v1')).toBeGreaterThan(opened);
      expect(calls.indexOf('library_book_index_listings_v1')).toBeGreaterThan(
        calls.indexOf('semantic_empty_book_credit_close_v3'),
      );
      expect(calls.indexOf('semantic_empty_book_credit_close_v3')).toBeGreaterThan(opened);
      expect(calls).not.toContain('semantic_search_book_opening_headers_v1');
      if (relay === subject) {
        expect(calls.indexOf('projection_search_subject_reserve_v1')).toBeGreaterThanOrEqual(0);
        expect(calls.indexOf('projection_search_subject_reserve_v1')).toBeLessThan(opened);
        expect(calls.indexOf('projection_search_subject_launch_v1')).toBeGreaterThan(opened);
      }
    }
    const settled = await admin.query(
      `SELECT w.dispatch_state,w.visible_as_observation,c.settled,
        w.source_position=c.position AS same_version FROM search.identity_writer w
        JOIN search.discovery_copy c ON c.source_id=w.original_id
        WHERE w.physical_target=$1 AND c.prefix=$2 AND w.original_id=$3`,
      [index, target.prefix, id],
    );
    expect(settled.rows).toEqual([
      { dispatch_state: 'settled', visible_as_observation: true, settled: true, same_version: true },
    ]);
  } finally {
    await f.close();
  }
}, 120_000);

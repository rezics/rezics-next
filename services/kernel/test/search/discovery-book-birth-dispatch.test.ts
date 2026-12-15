import { expect, test } from 'bun:test';
import { runCommand } from '../../src/command/command.ts';
import { createKernelCreditSearchSource } from '../../src/composition/runtime-defaults.ts';
import { withQueryAccounting } from '../../src/database/pool.ts';
import { startRelays } from '../../src/events/relays.ts';
import { withScheduledRelay } from '../../src/events/scheduled-checkpoints.ts';
import { partitionOf, routeOf } from '../../src/route/route.ts';
import { createDiscoveryProjection, nativeDiscoveryRegistry } from '../../src/search/account-discovery.ts';
import { searchIdentityWriterChanged } from '../../src/search/identity-epoch-participant-events.ts';
import { createDiscoveryIndexer } from '../../src/search/indexer.ts';
import type { OpenSearch } from '../../src/search/opensearch.ts';
import { createRatedSubjectSource } from '../../src/search/rated-source.ts';
import { subjectTarget } from '../../src/semantic/subject.ts';
import { statement } from '../semantic/support/public-filter-source.ts';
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
    const maintenance = await runCommand(pool, { partition: one }, async () => ({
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
    const relay = createDiscoveryIndexer(pool, projection, consumer);
    const scheduler = await withQueryAccounting(
      {
        connection: (dispatch) => dispatch(),
        async query(sql, _operands, dispatch) {
          costs.sql++;
          if (sql.includes('INSERT INTO search.discovery_copy')) costs.attempts++;
          if (sql.includes('UPDATE search.discovery_copy c SET settled=true')) costs.settlements++;
          return dispatch();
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
  } finally {
    await f.close();
  }
}, 120_000);

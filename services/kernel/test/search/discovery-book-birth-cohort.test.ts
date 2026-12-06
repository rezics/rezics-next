import { test } from 'bun:test';
import assert from 'node:assert/strict';
import { setTimeout as delay } from 'node:timers/promises';
import type { PoolClient } from 'pg';
import { withQueryAccounting } from '../../src/database/pool.ts';
import { fixture } from '../semantic/support/public-filter-source.ts';
import { partitionOf, routeOf } from '../../src/route/route.ts';
import { subjectTarget } from '../../src/semantic/subject.ts';
import { subjectSource } from '../../src/semantic/search-source.ts';
import { withRelayTransportParking } from '../../src/events/relay-transport.ts';
import { createDiscoveryProjection, DiscoveryPhysicalTargetChangedError } from '../../src/search/account-discovery.ts';
import { discoveryIndexDefinition } from '../../src/search/discovery-documents.ts';
import { createDiscoveryRegistry } from '../../src/search/discovery-registry.ts';
import { createDiscoveryIndexer } from '../../src/search/indexer.ts';
import { discoveryIndexName } from '../../src/search/indices.ts';
import type { OpenSearch } from '../../src/search/opensearch.ts';

async function exerciseBookRefreshCohort(mode: 'moved' | 'busy' | 'physical') {
  const f = await fixture({ isolated: true, bookSearchFacets: true });
  const pool = f.db.pool;
  const q = (statement: string, ...values: unknown[]) => f.db.admin.query(statement, values);
  const consumer = 'book_cross_home_' + crypto.randomUUID().replaceAll('-', '');
  const target = {
    prefix: 'cross-book-' + crypto.randomUUID().slice(0, 8) + '-',
    generation: 1,
    uuid: crypto.randomUUID(),
    incarnation: crypto.randomUUID(),
  };
  const index = discoveryIndexName(target.prefix, 1);
  const canonical = discoveryIndexDefinition().mappings;
  const mapping = { ...canonical, _meta: { ...canonical._meta, incarnation: target.incarnation } };
  const parked = Promise.withResolvers<void>();
  const refresh = Promise.withResolvers<void>();
  const readingBack = Promise.withResolvers<void>();
  const finishReadback = Promise.withResolvers<void>();
  const settling = Promise.withResolvers<void>();
  const finishSettlement = Promise.withResolvers<void>();
  const peersParked = Promise.withResolvers<void>();
  const parkedHomes = new Set<number>();
  const visibilityHomes = new Set<number>();
  const settlementWaiters = new Set<number>();
  const noRead = async (): Promise<never> => assert.fail('Unexpected owner read');
  const running: Promise<unknown>[] = [];
  let busyOwner: PoolClient | undefined;
  try {
    const homes = new Set<number>();
    const books: { home: number; id: string; before: string; through: string }[] = [];
    for (let i = 0; i < 3; i++) {
      let receipt: string;
      let home: number;
      do {
        receipt = crypto.randomUUID();
        home = partitionOf(subjectTarget(f.config.routeKey, f.accounts.editor, receipt).route);
      } while (homes.has(home % 4));
      homes.add(home % 4);
      const id = await f.create('schema:Book', {}, receipt);
      assert.equal(partitionOf(routeOf(id)!), home);
      const birth = await q(
        "SELECT epoch,position::text FROM core.outbox WHERE partition_no=$1 AND subject=$2 AND type='com.rezics.subject.created.v1'",
        home,
        id,
      );
      assert.equal(birth.rows.length, 1);
      const through = BigInt(birth.rows[0].position);
      const before = String(through - 1n);
      await q(
        'INSERT INTO core.consumer_checkpoint(partition_no,consumer,epoch,position) VALUES($1,$2,$3,$4)',
        home,
        consumer,
        through === 1n ? null : birth.rows[0].epoch,
        before,
      );
      const batchEnd = (await q('SELECT position::text FROM core.partition WHERE partition_no=$1', home)).rows[0]
        .position;
      books.push({ home, id, before, through: String(batchEnd) });
    }
    await q(
      "INSERT INTO search.discovery_generation(prefix,generation,index_uuid,incarnation,state,kinds) VALUES($1,1,$2,$3,'active',ARRAY['schema:Book'])",
      target.prefix,
      target.uuid,
      target.incarnation,
    );
    const readbacks: string[][] = [];
    const stored = new Map<
      string,
      { _id: string; _index: string; _version: string; _source: { id: string }; _seq_no: number; _primary_term: number }
    >();
    let refreshes = 0;
    let groupReadBack = false;
    let postReadbackPhysicalChecks = 0;
    const search: OpenSearch = {
      bulk: noRead,
      async request<T>(method: string, path: string, body?: unknown) {
        if (method === 'GET' && path === '/' + index) {
          if (groupReadBack) postReadbackPhysicalChecks++;
          const uuid = groupReadBack && mode === 'physical' ? 'replaced-allocation' : target.uuid;
          return {
            status: 200,
            body: {
              [index]: {
                mappings: mapping,
                settings: { index: { uuid, number_of_shards: '1', number_of_replicas: '0' } },
              },
            } as T,
          };
        }
        if (method === 'GET' && path === '/' + index + '/_mapping')
          return { status: 200, body: { [index]: { mappings: mapping } } as T };
        if (method === 'POST' && path === '/' + index + '/_refresh') {
          refreshes++;
          await refresh.promise;
          return { status: 200, body: { _shards: { total: 1, successful: 1, failed: 0 } } as T };
        }
        if (method === 'POST' && path === '/' + index + '/_analyze') {
          const { text } = body as { text: string[] };
          let offset = 0;
          const tokens = text.map((name, position) => {
            const token = {
              token: name.toLowerCase(),
              position,
              start_offset: offset,
              end_offset: offset + name.length,
            };
            offset += name.length + 1;
            return token;
          });
          return { status: 200, body: { tokens } as T };
        }
        if (method === 'POST' && path === '/' + index + '/_search') {
          const request = body as { seq_no_primary_term?: boolean; query: { ids?: { values: string[] } } };
          const ids = request.query.ids?.values;
          const hits = (ids ?? []).toReversed().map((id) => {
            const hit = stored.get(id)!;
            return hit._source.id === books[2]!.id ? { ...hit, _seq_no: 50 } : hit;
          });
          if (ids) {
            assert.equal(request.seq_no_primary_term, true);
            readbacks.push(ids);
            if (ids.length === books.length) {
              assert.equal(parkedHomes.size, books.length);
              const homeLocks = await q(
                'SELECT home,pg_try_advisory_xact_lock(hashtext($1),home) AS clear FROM unnest($2::integer[]) h(home) ORDER BY home',
                index,
                books.map(({ home }) => home),
              );
              assert.deepEqual(
                homeLocks.rows.map(({ clear }) => clear),
                [true, true, true],
              );
              const generation = await q('SELECT pg_try_advisory_xact_lock(hashtextextended($1,0)) AS clear', index);
              assert.equal(generation.rows[0]?.clear, true);
              readingBack.resolve();
              await finishReadback.promise;
              groupReadBack = true;
            } else {
              assert.equal(mode, 'busy');
              assert.deepEqual(
                hits.map(({ _source }) => _source.id),
                [books[0]!.id],
              );
            }
          }
          return {
            status: 200,
            body: {
              timed_out: false,
              _shards: { total: 1, successful: 1, failed: 0, skipped: 0 },
              hits: { hits, total: { value: hits.length, relation: 'eq' } },
            } as T,
          };
        }
        return assert.fail('Unexpected Discovery request ' + method + ' ' + path);
      },
      async bulkRaw<T>(body: string) {
        const [{ index: metadata }, document] = body
          .trim()
          .split('\n')
          .map((line) => JSON.parse(line));
        assert.equal(stored.has(metadata._id), false);
        const hit = {
          _index: index,
          _id: metadata._id,
          _version: String(metadata.version),
          _source: document,
          _seq_no: stored.size,
          _primary_term: 1,
        };
        stored.set(metadata._id, hit);
        if (mode === 'moved' && document.id === books[0]!.id)
          return {
            errors: true,
            items: [
              {
                index: {
                  _index: index,
                  _id: hit._id,
                  status: 409,
                  error: {
                    type: 'version_conflict_engine_exception',
                    reason: 'same version already applied',
                    index,
                    index_uuid: target.uuid,
                    shard: '0',
                  },
                },
              },
            ],
          } as T;
        return {
          errors: false,
          items: [
            {
              index: {
                _index: index,
                _id: hit._id,
                _version: hit._version,
                status: 201,
                result: 'created',
                _seq_no: hit._seq_no,
                _primary_term: hit._primary_term,
                _shards: { total: 1, successful: 1, failed: 0 },
              },
            },
          ],
        } as T;
      },
    };
    const registry = createDiscoveryRegistry({
      release: f.meaning.release,
      semantic: {
        source: subjectSource(pool, f.config.routeKey),
        hydrate: noRead,
        icons: Object.fromEntries(Object.keys(f.meaning.release.types).map((kind) => [kind, 'book'])),
      },
      accounts: {
        source: { read: noRead, count: noRead, page: noRead },
        hydrate: noRead,
        labels: { en: 'Accounts' },
        icon: 'account',
      },
    });
    const projection = createDiscoveryProjection({
      pool,
      search,
      registry,
      target,
      listing: {
        async read() {
          return new Map();
        },
      },
    });
    const relay = createDiscoveryIndexer(pool, projection, consumer);
    let copySettlements = 0;
    for (const book of books) {
      running.push(
        withQueryAccounting(
          {
            connection: (dispatch) => dispatch(),
            query(sql, _operands, dispatch) {
              if (!sql.includes('UPDATE search.discovery_copy c SET settled=true') || ++copySettlements !== 1)
                return dispatch();
              assert.equal(postReadbackPhysicalChecks, 1, 'shared settlement checks the allocation once under custody');
              assert.equal(settlementWaiters.has(book.home), false);
              settling.resolve();
              return finishSettlement.promise.then(dispatch);
            },
          },
          () =>
            withRelayTransportParking(
              pool,
              async (send, phase) => {
                if (phase !== 'visibility') return send();
                if (visibilityHomes.has(book.home)) {
                  settlementWaiters.add(book.home);
                  if (settlementWaiters.size === books.length - 1) peersParked.resolve();
                  return send();
                }
                visibilityHomes.add(book.home);
                parkedHomes.add(book.home);
                if (parkedHomes.size === books.length) parked.resolve();
                try {
                  await parked.promise;
                  return await send();
                } finally {
                  parkedHomes.delete(book.home);
                }
              },
              () => relay.run(book.home),
            ),
        ),
      );
    }
    const settled = Promise.allSettled(running);
    await Promise.race([parked.promise, settled.then((value) => assert.fail(JSON.stringify(value)))]);
    assert.equal(stored.size, 3);
    const copies = () =>
      q(
        `SELECT source_id::text,settled,book_write_attempt,book_write_sequence::int AS sequence,
           book_write_primary_term::int AS term,book_write_index_uuid AS uuid,book_write_allocation AS allocation
         FROM search.discovery_copy WHERE prefix=$1`,
        target.prefix,
      );
    assert.equal((await copies()).rows.filter((copy) => !copy.settled && copy.book_write_attempt).length, 3);
    refresh.resolve();
    await Promise.race([readingBack.promise, settled.then((value) => assert.fail(JSON.stringify(value)))]);
    const delayed = books[0]!;
    if (mode === 'moved') {
      const updated = await q(
        'UPDATE search.discovery_copy SET book_write_attempt=gen_random_uuid() WHERE prefix=$1 AND source_id=$2',
        target.prefix,
        delayed.id,
      );
      assert.equal(updated.rowCount, 1);
    } else if (mode === 'busy') {
      busyOwner = await f.db.admin.connect();
      await busyOwner.query('SELECT pg_advisory_lock(hashtext($1),$2::integer)', [index, delayed.home]);
    }
    finishReadback.resolve();
    if (mode === 'physical') {
      for (const outcome of await settled) {
        assert.equal(outcome.status, 'rejected');
        assert.ok(outcome.reason instanceof DiscoveryPhysicalTargetChangedError);
      }
      assert.equal(postReadbackPhysicalChecks, 1);
      assert.equal(copySettlements, 0);
      assert.deepEqual(
        (await copies()).rows.map(({ settled }) => settled),
        [false, false, false],
      );
      const checkpoints = await q(
        'SELECT partition_no,position::text FROM core.consumer_checkpoint WHERE consumer=$1',
        consumer,
      );
      assert.deepEqual(
        new Map(checkpoints.rows.map(({ partition_no, position }) => [partition_no, position])),
        new Map(books.map(({ home, before }) => [home, before])),
      );
      return;
    }
    const settlementTimeout = new AbortController();
    try {
      await Promise.race([
        Promise.all([settling.promise, peersParked.promise]),
        delay(5_000, undefined, { signal: settlementTimeout.signal }).then(() =>
          assert.fail('Discovery peers did not park while shared native settlement was held'),
        ),
      ]);
      const waiting = await q(
        'SELECT partition_no,position::text FROM core.consumer_checkpoint WHERE consumer=$1',
        consumer,
      );
      assert.deepEqual(
        new Map(waiting.rows.map(({ partition_no, position }) => [partition_no, position])),
        new Map(books.map(({ home, before }) => [home, before])),
      );
      const held = await q(
        `SELECT bool_and(NOT pg_try_advisory_xact_lock(hashtext($1),home)) AS homes_held,
                NOT pg_try_advisory_xact_lock(hashtextextended($1,0)) AS generation_held
         FROM unnest($2::integer[]) slot(home)`,
        index,
        books.map(({ home }) => home),
      );
      assert.deepEqual(held.rows, [{ homes_held: true, generation_held: true }]);
    } finally {
      settlementTimeout.abort();
      finishSettlement.resolve();
    }
    if (busyOwner) {
      const timeout = new AbortController();
      try {
        await Promise.race([
          Promise.all(running.slice(1)),
          delay(5_000, undefined, { signal: timeout.signal }).then(() =>
            assert.fail('Independent homes stayed blocked'),
          ),
        ]);
      } finally {
        timeout.abort();
      }
      const pending = await q(
        'SELECT position::text FROM core.consumer_checkpoint WHERE partition_no=$1 AND consumer=$2',
        delayed.home,
        consumer,
      );
      assert.equal(pending.rows[0]?.position, delayed.before);
      assert.equal(copySettlements, 1);
      assert.deepEqual(
        readbacks.map((ids) => ids.length),
        [3],
      );
      await busyOwner.query('SELECT pg_advisory_unlock(hashtext($1),$2::integer)', [index, delayed.home]);
      busyOwner.release();
      busyOwner = undefined;
    }
    const outcomes = await settled;
    assert.deepEqual(
      outcomes.map(({ status }) => status),
      [mode === 'moved' ? 'rejected' : 'fulfilled', 'fulfilled', 'fulfilled'],
    );
    if (mode === 'moved')
      assert.match(
        String((outcomes[0] as PromiseRejectedResult).reason),
        /(?:intent|Book copy) changed before settlement/,
      );
    for (const book of books) {
      const checkpoint = await q(
        'SELECT position::text FROM core.consumer_checkpoint WHERE partition_no=$1 AND consumer=$2',
        book.home,
        consumer,
      );
      assert.equal(checkpoint.rows[0]?.position, mode === 'moved' && book === delayed ? book.before : book.through);
    }
    const finalCopies = new Map((await copies()).rows.map((copy) => [copy.source_id, copy]));
    assert.deepEqual(
      books.map(({ id }) => finalCopies.get(id)?.settled),
      [mode === 'busy', true, true],
    );
    const persisted = finalCopies.get(books[1]!.id)!;
    const matching = [...stored.values()].find((hit) => hit._source.id === books[1]!.id)!;
    assert.deepEqual(
      [persisted.sequence, persisted.term, persisted.uuid, persisted.allocation],
      [matching._seq_no, matching._primary_term, target.uuid, target.incarnation],
    );
    if (mode === 'moved') assert.equal(finalCopies.get(delayed.id)?.sequence, null);
    assert.equal(finalCopies.get(books[2]!.id)?.sequence, null);
    assert.equal(refreshes, 1);
    assert.deepEqual(
      readbacks.map((ids) => ids.length),
      mode === 'moved' ? [3] : [3, 1],
    );
    assert.equal(copySettlements, mode === 'moved' ? 1 : 2, 'verified homes share the first native copy settlement');
  } finally {
    // Release the writer even if the independent homes failed to move.
    busyOwner?.release(true);
    parked.resolve();
    refresh.resolve();
    finishReadback.resolve();
    finishSettlement.resolve();
    await Promise.allSettled(running);
    await f.close();
  }
}

test.each(['moved', 'busy'] as const)(
  'a Book refresh cohort settles valid homes together with a %s home',
  exerciseBookRefreshCohort,
);

test('a replaced physical Book index refuses every cohort settlement and checkpoint', () =>
  exerciseBookRefreshCohort('physical'));

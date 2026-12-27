import { test } from 'bun:test';
import assert from 'node:assert/strict';
import { withQueryAccounting } from '../../src/database/pool.ts';
import { fixture, snak, statement } from '../semantic/support/public-filter-source.ts';
import { newId, partitionOf, routeOf } from '../../src/route/route.ts';
import { subjectSource } from '../../src/semantic/search-source.ts';
import { subjectTarget } from '../../src/semantic/subject.ts';
import { GLOBAL_CONTEXT } from '../../src/semantic/definitions.ts';
import {
  startRelays,
  type RelayProjectionObservation,
  type RelayScheduleObservation,
} from '../../src/events/relays.ts';
import { withRelayTransportParking } from '../../src/events/relay-transport.ts';
import { createDiscoveryProjection } from '../../src/search/account-discovery.ts';
import { retainDiscoveryCopyIntent } from '../../src/search/discovery-copy-intent.ts';
import { absentBookRankFilter } from '../../src/search/discovery-book-rank-filter.ts';
import { discoveryIndexDefinition } from '../../src/search/discovery-documents.ts';
import { createDiscoveryRegistry } from '../../src/search/discovery-registry.ts';
import { createDiscoveryIndexer } from '../../src/search/indexer.ts';
import { discoveryIndexName } from '../../src/search/indices.ts';
import type { OpenSearch } from '../../src/search/opensearch.ts';

test.each([
  ['ordinary', '+0'],
  ['ordinary', '-0'],
  ['credit-partial', '+0'],
  ['superseded', '-0'],
  ['readback-lost', '+0'],
  ['changed-target', null],
  ['mixed-target', '+0'],
  ['multi-copy-target', '+0'],
] as const)('Book birth retains its original copy proof through %s publication with word count %s', publish);

async function publish(
  mode:
    | 'ordinary'
    | 'credit-partial'
    | 'superseded'
    | 'readback-lost'
    | 'changed-target'
    | 'mixed-target'
    | 'multi-copy-target',
  amount: '+0' | '-0' | null,
) {
  const f = await fixture({ isolated: true, bookSearchFacets: true });
  const pool = f.db.pool;
  const q = (statement: string, ...values: unknown[]) => f.db.admin.query(statement, values);
  const target = {
    prefix: 'birth-' + crypto.randomUUID() + '-',
    generation: 1,
    uuid: crypto.randomUUID(),
    incarnation: crypto.randomUUID(),
  };
  const index = discoveryIndexName(target.prefix, target.generation);
  const consumer = 'book_birth_' + crypto.randomUUID().replaceAll('-', '');
  const noRead = async (): Promise<never> => {
    throw new Error('Unexpected Discovery operation');
  };
  const canonical = discoveryIndexDefinition().mappings;
  const mapping = { ...canonical, _meta: { ...canonical._meta, incarnation: target.incarnation } };
  const liveCut = async () =>
    (await q('SELECT search.discovery_book_rank_copy_cut($1,$2) AS cut', index, target.uuid)).rows[0]?.cut;
  const waitForBulk = mode === 'mixed-target' || mode === 'multi-copy-target';
  const replicas = mode === 'multi-copy-target' ? 1 : 0;
  const reverseCredit =
    mode === 'ordinary' && amount === '+0'
      ? { started: Promise.withResolvers<void>(), reply: Promise.withResolvers<void>() }
      : undefined;
  try {
    const receipt = crypto.randomUUID();
    const wordCount = 'schema:wordCount';
    const tag = waitForBulk || reverseCredit || mode === 'readback-lost' ? await f.create('skos:Concept') : undefined;
    let existing: string | undefined;
    if (mode === 'mixed-target') {
      const home = partitionOf(subjectTarget(f.config.routeKey, f.accounts.editor, receipt).route);
      for (let probe = 0; probe < 65_536; probe++) {
        const key = 'mixed-birth-publication-' + probe;
        if (partitionOf(subjectTarget(f.config.routeKey, f.accounts.editor, key).route) !== home) continue;
        existing = await f.create('schema:Book', {}, key);
        break;
      }
      assert.ok(existing, 'find a same-home Book key');
    }
    const statements = {
      ...(amount !== null && { [wordCount]: [statement(wordCount, { amount, unit: '1' })] }),
      ...(tag && { 'schema:keywords': [statement('schema:keywords', tag)] }),
    };
    const id = await f.create('schema:Book', statements, receipt);
    assert.equal(await f.create('schema:Book', statements, receipt), id);
    const route = routeOf(id)!;
    const home = partitionOf(route);
    const key = { owner: 'semantic', kind: 'schema:Book', route, id } as const;
    const births = await q(
      `SELECT position::text,epoch FROM core.outbox
     WHERE partition_no=$1 AND subject=$2 AND type='com.rezics.subject.created.v1'`,
      home,
      id,
    );
    assert.equal(births.rows.length, 1);
    const through = BigInt(births.rows[0]!.position);
    await q(
      `INSERT INTO core.consumer_checkpoint(partition_no,consumer,epoch,position)
     VALUES($1,$2,CASE WHEN $4::bigint=0 THEN NULL ELSE $3::integer END,$4)`,
      home,
      consumer,
      births.rows[0]!.epoch,
      String(through - 1n),
    );
    await q(
      `INSERT INTO search.discovery_generation(prefix,generation,index_uuid,incarnation,state,kinds)
     VALUES($1,1,$2,$3,'active',ARRAY['schema:Book'])`,
      target.prefix,
      target.uuid,
      target.incarnation,
    );
    if (existing) {
      const property = 'schema:keywords';
      const { candidate } = await f.post(`/v1/subjects/${existing}/candidates`, {
        statement: {
          ...statement(property, tag),
          references: [{ parts: [snak('schema:url', 'https://example.test/evidence')] }],
        },
      });
      await f.post(`/v1/subjects/${existing}/candidates/${candidate}:accept`, {
        context: GLOBAL_CONTEXT,
        expected_head: null,
      });
      await f.post(`/v1/subjects/${existing}:adopt`, {
        context: GLOBAL_CONTEXT,
        property,
        target: tag,
        mode: 'replace',
        selection: [{ candidate, rank: 'normal' }],
        expected_head: null,
      });
    }
    const batchEnd = BigInt(
      (await q('SELECT position::text FROM core.partition WHERE partition_no=$1', home)).rows[0].position,
    );
    const copy = async (original = id) =>
      (
        await q(
          `SELECT book_rank_previous_filter AS previous,book_rank_filter AS planned,settled,position::text,
            book_rank_revision::text AS "rankRevision"
         FROM search.discovery_copy WHERE (route,source_id,prefix,generation,kind)=($1,$2,$3,1,'schema:Book')`,
          routeOf(original),
          original,
          target.prefix,
        )
      ).rows[0];
    const lane = async () =>
      (
        await q(
          `SELECT revision::text,book_rank_tip::text AS tip,cardinality(book_rank_history) AS transitions
           FROM search.public_filter_repair_authority WHERE (physical_target,lane)=($1,$2)`,
          index,
          home % 4,
        )
      ).rows[0];
    const before = await liveCut();
    assert.ok(before);
    let writes = 0;
    let refreshes = 0;
    let parked = false;
    let partialCredit = mode === 'credit-partial';
    let replaceAtFinalCheck = false;
    let attemptedCopies: readonly { id: string; version: string }[] | undefined;
    let applied: { _id: string; _index: string; _version: string; _source: unknown } | undefined;
    const checkpoint = async () =>
      (
        await q(
          'SELECT position::text FROM core.consumer_checkpoint WHERE (partition_no,consumer)=($1,$2)',
          home,
          consumer,
        )
      ).rows[0]?.position;
    const writersAvailable = async () =>
      (
        await q(
          'SELECT pg_try_advisory_xact_lock(hashtext($1),$2::integer) AS home, pg_try_advisory_xact_lock(hashtextextended($1,0)) AS generation',
          index,
          home,
        )
      ).rows[0];
    const search: OpenSearch = {
      bulk: noRead,
      async request<T>(method: string, path: string, body?: unknown) {
        if (method === 'GET' && path === '/' + index) {
          const uuid = replaceAtFinalCheck ? crypto.randomUUID() : target.uuid;
          replaceAtFinalCheck = false;
          return {
            status: 200,
            body: {
              [index]: {
                mappings: mapping,
                settings: { index: { uuid, number_of_shards: '1', number_of_replicas: String(replicas) } },
              },
            } as T,
          };
        }
        if (method === 'GET' && path === '/' + index + '/_mapping')
          return { status: 200, body: { [index]: { mappings: mapping } } as T };
        if (method === 'POST' && path === '/' + index + '/_refresh') {
          refreshes++;
          assert.ok(applied);
          const recovering = writes === 2;
          assert.equal(parked, true);
          assert.deepEqual(await writersAvailable(), { home: true, generation: true });
          assert.equal(await checkpoint(), String(through - 1n));
          assert.equal((await copy())?.settled, false);
          if (mode === 'superseded' && !recovering) {
            const replaced = await q(
              `UPDATE search.discovery_copy SET book_write_attempt=gen_random_uuid()
             WHERE (route,source_id,prefix,generation,kind)=($1,$2,$3,1,'schema:Book') AND NOT settled`,
              route,
              id,
              target.prefix,
            );
            assert.equal(replaced.rowCount, 1);
          }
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
          const { query } = body as { query: { ids?: { values: string[] }; bool?: { filter: unknown[] } } };
          const ids = query.ids;
          if (ids) {
            assert.ok(applied);
            assert.deepEqual(ids.values, [applied._id]);
            assert.equal(refreshes, writes);
            assert.equal(parked, !waitForBulk);
            assert.deepEqual(await writersAvailable(), { home: !waitForBulk, generation: !waitForBulk });
            assert.equal((await copy())?.settled, false);
            assert.equal(await checkpoint(), String(through - 1n));
            if (mode === 'readback-lost' && writes === 1) throw new Error('Lost Discovery Book readback reply');
            if (mode === 'changed-target' && writes === 1) replaceAtFinalCheck = true;
          } else if (reverseCredit) {
            assert.deepEqual(query.bool?.filter.at(-1), {
              nested: { path: 'credited_names', query: { terms: { 'credited_names.targetId': [id] } } },
            });
            reverseCredit.started.resolve();
            await reverseCredit.reply.promise;
          } else if (partialCredit) {
            partialCredit = false;
            return {
              status: 200,
              body: {
                timed_out: false,
                _shards: { total: 2, successful: 1, failed: 1, skipped: 0 },
                hits: { hits: [] },
              } as T,
            };
          }
          return {
            status: 200,
            body: {
              timed_out: false,
              _shards: { total: 1, successful: 1, failed: 0, skipped: 0 },
              hits: { hits: ids ? [applied] : [], total: { value: ids ? 1 : 0, relation: 'eq' } },
            } as T,
          };
        }
        throw new Error(`Unexpected Discovery request ${method} ${path}`);
      },
      async bulkRaw<T>(body: string, options?: Parameters<NonNullable<OpenSearch['bulkRaw']>>[1]) {
        writes++;
        assert.equal(options?.query?.refresh, waitForBulk ? 'wait_for' : 'false');
        assert.equal(parked, false);
        assert.deepEqual(await writersAvailable(), { home: false, generation: false });
        const lines = body
          .trim()
          .split('\n')
          .map((line) => JSON.parse(line));
        const documents = lines.filter((_, i) => i % 2 === 1);
        assert.deepEqual(documents.map(({ id }) => id).sort(), (existing ? [id, existing] : [id]).sort());
        const item = documents.findIndex((document) => document.id === id) * 2;
        const [metadata, document] = lines.slice(item, item + 2);
        assert.equal(document.id, id);
        if (amount !== null) {
          assert.ok(document.statements.includes(`${wordCount}=${amount}`));
          assert.deepEqual(
            document.facts.filter((fact: { property: string }) => fact.property === wordCount),
            [{ property: wordCount, amount: 0, unit: '1', qualifiers: [] }],
          );
        }
        const staged = await copy();
        assert.deepEqual(staged?.previous, absentBookRankFilter);
        assert.deepEqual(staged?.planned?.wordCount, amount === null ? [] : [0, 0]);
        assert.equal(staged?.settled, false);
        assert.deepEqual(await liveCut(), amount === null ? before : null);
        if (tag && !waitForBulk && writes === 1) {
          // The relation overflow marker leaves the keyword range unbounded.
          assert.equal(staged?.planned?.keywords, null);
          assert.equal(staged?.rankRevision, null);
          assert.deepEqual(await lane(), { revision: '1', tip: '0', transitions: 0 });
        }
        const effect = {
          _id: metadata.index._id,
          _index: index,
          _version: String(metadata.index.version),
          _source: document,
        };
        if (waitForBulk) {
          const copies = documents.map((_, i) => ({
            id: lines[i * 2].index._id as string,
            version: String(lines[i * 2].index.version),
          }));
          if (attemptedCopies) assert.deepEqual(copies, attemptedCopies, 'retry the exact unconfirmed versions');
          else attemptedCopies = copies;
          if (writes === 1) replaceAtFinalCheck = true;
          return {
            errors: false,
            items: copies.map(({ id, version }) => ({
              index: {
                _index: index,
                _id: id,
                _version: version,
                status: 201,
                result: 'created',
                _seq_no: 1,
                _primary_term: 1,
                _shards: { total: 1 + replicas, successful: 1 + replicas, failed: 0 },
              },
            })),
          } as T;
        }
        if (writes === 2) {
          assert.notEqual(mode, 'ordinary');
          assert.deepEqual(applied, effect);
          return {
            errors: true,
            items: [
              {
                index: {
                  _index: index,
                  _id: metadata.index._id,
                  status: 409,
                  error: {
                    index,
                    index_uuid: target.uuid,
                    shard: '0',
                    type: 'version_conflict_engine_exception',
                    reason: 'same version already applied',
                  },
                },
              },
            ],
          } as T;
        }
        applied = effect;
        return {
          errors: false,
          items: [
            {
              index: {
                _index: index,
                _id: metadata.index._id,
                _version: String(metadata.index.version),
                status: 201,
                result: 'created',
                _seq_no: 1,
                _primary_term: 1,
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
    const run = () =>
      withRelayTransportParking(
        pool,
        async (send) => {
          assert.equal(parked, false);
          parked = true;
          try {
            return await send();
          } finally {
            parked = false;
          }
        },
        () => relay.run(home),
      );
    if (mode === 'credit-partial') {
      await assert.rejects(run(), /OpenSearch shard completion metadata is missing, malformed, incomplete or failed/);
      assert.equal(writes, 0);
      assert.equal(await copy(), undefined);
      assert.equal(await checkpoint(), String(through - 1n));
    } else if (mode !== 'ordinary') {
      await assert.rejects(
        run(),
        mode === 'superseded'
          ? /Discovery write intent changed before settlement/
          : mode === 'readback-lost'
            ? /Lost Discovery Book readback reply/
            : /Discovery physical incarnation is no longer writable/,
      );
      assert.equal(await checkpoint(), String(through - 1n));
      assert.equal((await copy())?.settled, false);
      if (mode === 'readback-lost') {
        assert.equal(await liveCut(), null);
        assert.deepEqual(await lane(), { revision: '1', tip: '0', transitions: 0 });
      }
      if (waitForBulk) {
        assert.equal(await liveCut(), null);
        if (existing) assert.equal((await copy(existing))?.settled, false);
      }
    }
    if (reverseCredit) {
      await q(
        `INSERT INTO core.consumer_checkpoint(partition_no,consumer,epoch,position)
         SELECT partition_no,$2,CASE WHEN position=0 THEN NULL ELSE epoch END,position
         FROM core.partition WHERE partition_no<>$1`,
        home,
        consumer,
      );
      const completed = Promise.withResolvers<string>();
      const keyRead = Promise.withResolvers<void>();
      const releaseKeyRead = Promise.withResolvers<void>();
      const parkedForCredit = Promise.withResolvers<void>();
      const schedule: RelayScheduleObservation[] = [];
      const phases: RelayProjectionObservation[] = [];
      const scheduler = await withQueryAccounting(
        {
          connection: (dispatch) => dispatch(),
          async query(sql, _operands, dispatch) {
            if (sql.includes('UNION SELECT source_id::text,route,kind FROM search.discovery_copy')) {
              keyRead.resolve();
              await releaseKeyRead.promise;
            }
            return dispatch();
          },
        },
        async () =>
          startRelays(pool, [relay], {
            concurrency: 1,
            maxTransportHomes: 2,
            intervalMs: 60_000,
            observeSchedule(edge) {
              schedule.push(edge);
              if (edge.kind === 'claim' && edge.partition === home) parked = false;
              if (edge.kind !== 'release' || edge.partition !== home) return;
              if (edge.outcome === 'parked') {
                parked = true;
                parkedForCredit.resolve();
              } else completed.resolve(edge.outcome);
            },
            observeProjection: (edge) => phases.push(edge),
          }),
      );
      const timeout = setTimeout(
        () => completed.reject(new Error('Discovery did not overlap reverse credit and key lookup')),
        5000,
      );
      let releasedCreditAt: number;
      try {
        const earlyRelease = completed.promise.then((outcome) =>
          assert.fail(`Discovery released the home before reverse credit: ${outcome}`),
        );
        await Promise.race([Promise.all([keyRead.promise, reverseCredit.started.promise]), earlyRelease]);
        assert.equal(parked, false);
        releaseKeyRead.resolve();
        await Promise.race([parkedForCredit.promise, earlyRelease]);
        assert.equal(parked, true);
        assert.deepEqual(await writersAvailable(), { home: true, generation: true });
        assert.equal(writes, 0);
        assert.equal(await copy(), undefined);
        assert.equal(await checkpoint(), String(through - 1n));
        releasedCreditAt = performance.now();
        reverseCredit.reply.resolve();
        assert.equal(await completed.promise, 'read');
      } finally {
        clearTimeout(timeout);
        releaseKeyRead.resolve();
        reverseCredit.reply.resolve();
        await scheduler.stop();
      }
      assert.deepEqual(
        phases.map(({ progress }) => progress.phase),
        ['read', 'read_complete', 'apply', 'apply_complete', 'checkpoint', 'checkpoint_advanced'],
      );
      assert.deepEqual(phases[1]!.progress, {
        phase: 'read_complete',
        checkpointBefore: String(through - 1n),
        checkpointEpoch: through === 1n ? null : births.rows[0]!.epoch,
        firstValidated: String(through),
        validatedThrough: String(batchEnd),
        validatedEpoch: births.rows[0]!.epoch,
        envelopes: Number(batchEnd - through + 1n),
        fastCheckpointCommitted: false,
      });
      const initial = schedule.find((edge) => edge.kind === 'claim' && edge.partition === home);
      const creditResumed = schedule.find((edge) => edge.kind === 'claim' && edge.partition === home && edge.resumed);
      const resumed = schedule.findLast((edge) => edge.kind === 'claim' && edge.partition === home && edge.resumed);
      assert.ok(initial && creditResumed?.kind === 'claim' && resumed && creditResumed !== resumed);
      assert.equal(creditResumed.parkedGrantSequence, initial.sequence);
      assert.ok(creditResumed.transportSettledAtMs !== undefined);
      assert.ok(releasedCreditAt <= creditResumed.transportSettledAtMs);
      assert.ok(creditResumed.transportSettledAtMs <= creditResumed.atMs);
      assert.equal(phases[0]!.grantSequence, initial.sequence);
      assert.equal(phases.at(-1)!.grantSequence, resumed.sequence);
      assert.ok(
        phases.every(
          (edge) => edge.session === initial.session && edge.consumer === consumer && edge.partition === home,
        ),
      );
    } else {
      assert.equal((await run()).status, 'read');
    }
    assert.equal(writes, mode === 'ordinary' || mode === 'credit-partial' ? 1 : 2);
    assert.equal(refreshes, waitForBulk ? 0 : writes);
    assert.equal(BigInt(await checkpoint()), batchEnd);
    const recorded = await copy();
    assert.ok(recorded?.settled);
    assert.equal(recorded?.previous, null);
    if (mode === 'ordinary' && tag) assert.deepEqual(await lane(), { revision: '2', tip: '2', transitions: 1 });
    if (mode === 'readback-lost') assert.deepEqual(await lane(), { revision: '3', tip: '3', transitions: 2 });
    if (amount === null) assert.deepEqual(await liveCut(), before);
    else {
      assert.ok(BigInt(recorded.rankRevision) > BigInt(before.lanes[home % 4]));
      const current = await liveCut();
      assert.ok(BigInt(current.lanes[home % 4]) >= BigInt(recorded.rankRevision));
      if (existing) assert.equal((await copy(existing))?.settled, true);
      else assert.equal(current.lanes[home % 4], recorded.rankRevision);
      assert.deepEqual(
        current.lanes.filter((_: string, lane: number) => lane !== home % 4),
        before.lanes.filter((_: string, lane: number) => lane !== home % 4),
      );
    }

    if (waitForBulk) return;
    const intent = {
      position: BigInt(recorded.position),
      revision: 0n,
      deleted: false,
      repair: false,
      bookRankFilter: { keywords: null, wordCount: [] },
    } as const;
    const restoreTarget = { ...target, prefix: target.prefix + 'rewound-' };
    const populatedTarget = { ...target, prefix: target.prefix + 'populated-' };
    const lostReplyTarget = { ...target, prefix: target.prefix + 'lost-reply-' };
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      const pending = async (prefix: string) =>
        (
          await client.query(
            `SELECT c.book_rank_previous_filter AS previous,a.book_rank_tip::text AS tip
             FROM search.discovery_copy c JOIN search.public_filter_repair_authority a
               ON (a.physical_target,a.lane)=(c.prefix||'discovery-g'||c.generation,(c.route/16)%4)
             WHERE (c.route,c.source_id,c.prefix,c.generation,c.kind)=($1,$2,$3,1,$4) AND NOT c.settled`,
            [route, id, prefix, key.kind],
          )
        ).rows[0];
      assert.ok((await retainDiscoveryCopyIntent(client, key, lostReplyTarget, intent))?.retained);
      assert.ok(
        (await retainDiscoveryCopyIntent(client, key, lostReplyTarget, { ...intent, bookBirth: true }))?.retained,
      );
      assert.deepEqual(await pending(lostReplyTarget.prefix), { previous: null, tip: '2' });
      assert.ok(
        (
          await retainDiscoveryCopyIntent(client, key, populatedTarget, {
            ...intent,
            bookBirth: true,
            bookRankFilter: { keywords: [newId(0)], wordCount: [150, 150] },
          })
        )?.retained,
      );
      assert.deepEqual(await pending(populatedTarget.prefix), { previous: absentBookRankFilter, tip: '0' });
      assert.ok(
        (await retainDiscoveryCopyIntent(client, key, populatedTarget, { ...intent, bookBirth: true }))?.retained,
      );
      assert.deepEqual(await pending(populatedTarget.prefix), { previous: null, tip: '2' });

      await client.query(`UPDATE dbos.workflow_writer_fence_domain SET
      revision=revision+1,restore_generation=gen_random_uuid() WHERE singleton`);
      assert.ok(
        (await retainDiscoveryCopyIntent(client, key, restoreTarget, { ...intent, bookBirth: true }))?.retained,
      );
      assert.deepEqual(await pending(restoreTarget.prefix), { previous: null, tip: '1' });
    } finally {
      try {
        await client.query('ROLLBACK');
      } finally {
        client.release();
      }
    }
    await q(
      'DELETE FROM search.discovery_copy WHERE (route,source_id,prefix,generation,kind)=($1,$2,$3,1,$4)',
      route,
      id,
      target.prefix,
      key.kind,
    );
    assert.ok((await retainDiscoveryCopyIntent(pool, key, target, { ...intent, bookBirth: true }))?.retained);
    assert.equal((await copy())?.previous, null, 'an exact Source birth cannot recover lost native inventory');
    assert.equal(await liveCut(), null);
  } finally {
    await f.close();
  }
}

import { expect, test } from 'bun:test';
import { createHmac, randomUUID } from 'node:crypto';
import { Pool, type PoolClient, type QueryConfig } from 'pg';
import { bundledRelease } from '@rezics/definitions/bundled';
import { withBoundedReadOnlyTransaction, withQueryAccounting } from '../../src/database/pool.ts';
import { newId } from '../../src/route/route.ts';
import { bootstrapRelease } from '../../src/semantic/definitions.ts';
import {
  activateBookRankGrant,
  bookRankGrantCurrentForDisclosure,
  readActiveBookRankGrant,
  reserveBookRankGrant,
  retireBookRankGrant,
} from '../../src/search/book-rank-grant-custody.ts';
import { createBookRankPublisher } from '../../src/search/book-rank-publication.ts';
import { observeDiscoveryShardCheckpoint } from '../../src/search/discovery-shard-custody.ts';
import { CALENDAR_INDEX_FORMAT } from '../../src/search/release-search-calendar.ts';
import {
  createBookRankReceiver,
  type BookRankGrant,
  type BookRankReceiver,
} from '../../src/search/book-rank-receiver.ts';
import {
  adoptBookRankWindow,
  bookRankWindowCutCurrent,
  newBookRankWindowCursor,
  readBookRankWindowHits,
  readCurrentBookRankWindow,
} from '../../src/search/book-rank-window.ts';
import { discoveryConsumer } from '../../src/search/consumer-name.ts';
import { readBookDiscoveryScope } from '../../src/search/discovery-owner-registry.ts';
import { readDiscoveryBookRankDelta } from '../../src/search/discovery-book-rank-delta.ts';
import { retainDiscoveryCopyIntent } from '../../src/search/discovery-copy-intent.ts';
import { discoveryDocumentId } from '../../src/search/discovery-documents.ts';
import { compileDiscoveryCapture } from '../../src/search/discovery-filter.ts';
import { lockDiscoveryGenerationTransaction } from '../../src/search/discovery-physical-admission.ts';
import type {
  DiscoveryConsumerCaptureInput,
  DiscoveryEngineHit,
  DiscoveryRegistry,
} from '../../src/search/discovery.ts';
import { encode } from '../../src/search/public-filter-codec.ts';
import { stepRetainedObservationErasure } from '../../src/search/public-filter-custody.ts';
import { retireScrubbedBookRankWindow } from '../../src/search/public-preparation-store.ts';
import {
  advanceDiscoveryAllocationWithBirth,
  observeEmptyDiscoveryPrimary,
  prepareDiscoveryRankBirth,
} from '../../src/search/discovery-rank-birth.ts';
import {
  advanceDiscoveryRankReadiness,
  recordDiscoveryPopulationReady,
} from '../../src/search/discovery-rank-readiness.ts';
import { createOpenSearch, SearchUnavailableError, type OpenSearch } from '../../src/search/opensearch.ts';
import { openIsolatedDatabase } from '../support/isolated-database.ts';

const turn = () => ({ deadline: Date.now() + 5_000 });
const accountRoute = 51;
const keys = { request: Buffer.alloc(32, 1), receipt: Buffer.alloc(32, 2) };
const grantMigration = new URL(
  '../../db/search/migrations/20261205110000_book_rank_grant_custody.sql',
  import.meta.url,
);

async function erasedAccount(pool: Pool) {
  const id = newId(accountRoute);
  await pool.query(
    "INSERT INTO access.account(route,account_id,kind,state,transaction_id) VALUES($1,$2,'actor','deleted',$2)",
    [accountRoute, id],
  );
  return id;
}

const tombstone = (client: PoolClient | Pool, id: string) =>
  client.query('INSERT INTO access.erasure(route,account_id,version,at) VALUES($1,$2,1,now())', [accountRoute, id]);
const ack = (client: PoolClient | Pool, id: string, participant = 'search') =>
  client.query(
    "INSERT INTO access.erasure_acknowledgement(route,account_id,participant,outcome) VALUES($1,$2,$3,'none')",
    [accountRoute, id, participant],
  );

async function publishedBook(pool: Pool, prefix: string, state: 'ready' | 'allocated' = 'ready', writerWitness = true) {
  await bootstrapRelease(pool, bundledRelease);
  const {
    rows: [release],
  } = await pool.query<{ head: number; digest: string }>(
    'SELECT head,digest FROM semantic.definition_activation WHERE route=0 ORDER BY head DESC LIMIT 1',
  );
  const target = { prefix, generation: 1, uuid: randomUUID(), incarnation: randomUUID() };
  const index = prefix + 'discovery-g1';
  const named = {
    registration: randomUUID().replaceAll('-', '').repeat(2),
    definition: randomUUID(),
    consumer: 'book-rank-test',
  };
  const bootstrap = randomUUID();
  const published = {
    ...named,
    bootstrap,
    release_digest: release!.digest,
    release_head: release!.head,
    enrollment_root: 'book-enrollment',
    receiver_generation: '1',
    receiver_receipt: 'exact-book-receipt',
    engine_checkpoint: 'exact-engine-checkpoint',
    can_replay: true,
    retention_current: true,
  };
  await pool.query(
    `INSERT INTO search.discovery_generation (prefix,generation,index_uuid,incarnation,kinds,state)
     VALUES ($1,1,$2,$3,ARRAY['schema:Book'],$4)`,
    [target.prefix, state === 'ready' ? target.uuid : null, target.incarnation, state],
  );
  if (writerWitness)
    await pool.query('INSERT INTO search.generation_publication_lock(physical_target) VALUES($1)', [index]);
  await pool.query(
    `INSERT INTO search.discovery_book_view
     (prefix,generation,index_uuid,incarnation,release_head,release_digest,registration,definition,bootstrap,receiver_receipt)
     VALUES ($1,1,$2,$3,$4,$5,$6,$7,$8,$9)`,
    [
      target.prefix,
      target.uuid,
      target.incarnation,
      published.release_head,
      published.release_digest,
      published.registration,
      published.definition,
      bootstrap,
      published.receiver_receipt,
    ],
  );
  return { target, named, published };
}

function scorerFor(
  { target }: Awaited<ReturnType<typeof publishedBook>>,
  history = 'native-history',
  lifetime?: string,
) {
  const boot = randomUUID();
  const reader = randomUUID();
  const index = target.prefix + 'discovery-g' + target.generation;
  const claims = JSON.stringify({
    boot,
    reader,
    index,
    index_uuid: target.uuid,
    nonce: randomUUID(),
    history_uuid: history,
    ...(lifetime && { lifetime }),
  });
  const mac = createHmac('sha256', keys.receipt)
    .update('reader_capture\n' + claims)
    .digest('hex');
  return {
    boot,
    reader,
    index,
    indexUuid: target.uuid,
    history,
    ...(lifetime && { lifetime }),
    receipt: { claims, mac },
  };
}

test('a committed Book grant survives lost activation and blocks Search acknowledgement until its signed drain', async () => {
  const isolated = await openIsolatedDatabase();
  const pool = new Pool({ connectionString: isolated.url, max: 4 });
  let allowActivation = false;
  let allowDrain = false;
  const activationIds: string[] = [];
  const fenceTokens: string[] = [];
  let nativeGrant: unknown;
  const engine = Bun.serve({
    hostname: '127.0.0.1',
    port: 0,
    async fetch(request) {
      const path = new URL(request.url).pathname;
      const wire = (await request.json()) as { claims: string; mac: string };
      const { active: limit, fence, ...tuple } = JSON.parse(wire.claims);
      const fencing = path.endsWith('/fence_reserved');
      if (fencing) {
        fenceTokens.push(fence);
        expect(tuple).toEqual(nativeGrant);
      } else {
        expect(path).toBe('/_rezics_book_rank/activate_reserved');
        activationIds.push(tuple.id);
        if (nativeGrant) expect(tuple).toEqual(nativeGrant);
        nativeGrant = tuple;
        if (!allowActivation) return Response.json({}, { status: 503 });
      }
      const pending = fencing && !allowDrain;
      const claims = JSON.stringify({
        ...tuple,
        limit,
        fence: fence ?? null,
        mode: fencing ? (pending ? 'pending' : 'drained') : 'active',
        spent: pending ? 1 : 0,
        active: pending ? 1 : 0,
        readers: pending ? 1 : 0,
        waiting: 0,
        uncertain: 0,
      });
      const domain = fencing ? 'fence_receipt' : 'activation_receipt';
      const mac = createHmac('sha256', keys.receipt)
        .update(domain + '\n' + claims)
        .digest('hex');
      return Response.json({ claims, mac });
    },
  });
  const receiver = createBookRankReceiver(createOpenSearch(engine.url.toString()), keys);
  const tx = await pool.connect();
  try {
    const selection = await publishedBook(pool, 'rank-custody-');
    const scope = await readBookDiscoveryScope(pool, selection.target.prefix, turn().deadline);
    expect(scope?.scope).toMatchObject(selection.target);
    expect(Object.hasOwn(scope!, 'rankGrantHint')).toBe(false);
    expect(
      (await readBookDiscoveryScope(pool, selection.target.prefix, turn().deadline, true))?.rankGrantHint,
    ).toBeNull();
    const scorer = scorerFor(selection);
    const reserve = reserveBookRankGrant(scorer, { slots: 4, active: 1, expires: Date.now() + 60_000 });
    await tx.query('BEGIN');
    const reserveWrongTarget = reserveBookRankGrant(
      { ...scorer, indexUuid: randomUUID() },
      {
        slots: 1,
        active: 1,
        expires: Date.now() + 60_000,
      },
    );
    expect(await reserveWrongTarget(tx, selection)).toBeUndefined();
    const grant = await reserve(tx, selection);
    expect(grant?.epoch).toBe(1);
    expect(await activateBookRankGrant(pool, receiver, grant!.id, turn())).toBe(false);
    expect(activationIds).toEqual([]);
    await tx.query('COMMIT');
    expect(
      (await readBookDiscoveryScope(pool, selection.target.prefix, turn().deadline, true))?.rankGrantHint,
    ).toBeNull();
    expect(await activateBookRankGrant(pool, receiver, grant!.id, turn())).toBe(false);
    allowActivation = true;
    expect(await activateBookRankGrant(pool, receiver, undefined, turn())).toBe(true);
    expect(activationIds).toEqual([grant!.id, grant!.id]);
    const hinted = await readBookDiscoveryScope(pool, selection.target.prefix, turn().deadline, true);
    const { id, boot, reader, epoch, expires } = grant!;
    expect(hinted?.rankGrantHint).toEqual({ id, boot, reader, epoch, expires });
    expect(hinted?.scope).toEqual(scope?.scope);
    expect(await activateBookRankGrant(pool, receiver, grant!.id, turn())).toBe(true);
    expect(activationIds).toHaveLength(2);
    expect(await retireBookRankGrant(pool, receiver, turn(), { erasurePrefix: selection.target.prefix })).toBe('clear');
    expect(fenceTokens).toEqual([]);

    const { target, named } = selection;
    const consumer = {
      catalogue: null,
      physicalTarget: scorer.index,
      incarnation: target.uuid,
      consumerGeneration: named.registration,
      projectionGeneration: named.definition,
      meaningDigest: selection.published.release_digest,
      readDefinition: named.definition,
    };
    await pool.query(
      'INSERT INTO search.public_filter_target(partition_no,physical_target,incarnation) VALUES(0,$1,$2)',
      [consumer.physicalTarget, consumer.incarnation],
    );
    await pool.query(
      `INSERT INTO search.public_filter_registration(partition_no,id,physical_target,consumer,definition,state)
       VALUES(0,$1,$2,$3,$4,'active')`,
      [named.registration, consumer.physicalTarget, encode(consumer), named.definition],
    );
    const hits = Array.from({ length: 2 }, (_, ordinal): DiscoveryEngineHit => {
      const id = newId(accountRoute);
      return {
        key: { owner: 'semantic', kind: 'schema:Book', route: accountRoute, id },
        index: scorer.index,
        sourcePosition: '1',
        revision: '1',
        matched: [],
        sort: [2 - ordinal, id, 'schema:Book', id],
      };
    });
    const cursor = newBookRankWindowCursor(consumer, 1);
    const adoption = {
      grant: { ...grant!, registration: named.registration, erasureRevision: '0' },
      prefix: target.prefix,
      attempt: randomUUID(),
      requestDigest: 'a'.repeat(64),
      parentDigest: 'b'.repeat(64),
      hits,
    };
    const submitted: string[] = [];
    await withQueryAccounting(
      {
        query(sql, _values, dispatch) {
          submitted.push(sql);
          return dispatch();
        },
        connection: (dispatch) => dispatch(),
      },
      () => adoptBookRankWindow(pool, { ...adoption, cursor, ...turn() }),
    );
    expect(submitted).toHaveLength(7);
    expect(submitted.filter((sql) => sql.includes('search.write_book_rank_window('))).toHaveLength(1);
    expect(submitted.at(-1)).toBe('COMMIT');

    const replay = newBookRankWindowCursor(consumer, 1);
    await expect(adoptBookRankWindow(pool, { ...adoption, cursor: replay, ...turn() })).rejects.toMatchObject({
      code: 'search_restart_required',
    });
    async function storedWindow(cursor: typeof replay) {
      const {
        rows: [window],
      } = await tx.query<{
        prepared: boolean;
        observation: boolean;
        segments: boolean;
        receipt: boolean;
      }>(
        `SELECT EXISTS (SELECT FROM search.public_filter_prepared WHERE partition_no=0 AND build=$1) AS prepared,
                EXISTS (SELECT FROM search.public_filter_observation WHERE partition_no=0 AND observation=$2) AS observation,
                EXISTS (SELECT FROM search.public_filter_preparation_segment WHERE partition_no=0 AND build=$1) AS segments,
                EXISTS (SELECT FROM search.book_rank_window WHERE partition_no=0 AND observation=$2) AS receipt`,
        [cursor.execution, cursor.queried.snapshot.observation],
      );
      return window;
    }
    const absent = { prepared: false, observation: false, segments: false, receipt: false };
    expect(await storedWindow(replay)).toEqual(absent);
    const rejectedExpiry = newBookRankWindowCursor(consumer, 1);
    await expect(
      adoptBookRankWindow(pool, {
        ...adoption,
        cursor: rejectedExpiry,
        attempt: randomUUID(),
        prefix: 'another-prefix-',
        ...turn(),
      }),
    ).rejects.toMatchObject({ code: 'search_restart_required' });
    expect(await storedWindow(rejectedExpiry)).toEqual(absent);
    // The retained observation covers the cursor even beyond the original permit's expiry.
    const saved = await readCurrentBookRankWindow(tx, cursor, grant!.expires + 1);
    expect(saved).toMatchObject({
      id: grant!.id,
      rawCount: 2,
      requestDigest: adoption.requestDigest,
      globalCutUnavailable: false,
    });
    expect(await readBookRankWindowHits(tx, cursor, saved!)).toEqual(hits);

    const keyword = newId(accountRoute);
    const capture = {
      representation: 'discovery-v1',
      comparator: 'mixed-public-v1',
      sort: 'relevance',
      size: 3,
      pageSize: 1,
      text: { kind: 'term', value: 'test title' },
      filterDocument: {
        and: [
          { type: { in: ['schema:Book'] } },
          { statement: { property: 'schema:keywords', in: [keyword] } },
          { statement: { property: 'schema:wordCount', range: { unit: '1', gte: 100 } } },
        ],
      },
      overflowProperties: ['schema:keywords', 'schema:wordCount'],
    } satisfies DiscoveryConsumerCaptureInput;
    const registry = {
      entries: [{ owner: 'semantic', kind: 'schema:Book' }],
      key: (value: unknown) => value,
    } as unknown as DiscoveryRegistry;
    const requestCapture = encode(compileDiscoveryCapture(capture, registry, bundledRelease));
    const deltaCalls: string[] = [];
    let matching: string | undefined;
    const delta = (scoped = false) =>
      readDiscoveryBookRankDelta({
        queried: cursor.queried,
        target,
        capture,
        requestCapture,
        registry,
        meaning: { digest: consumer.meaningDigest, release: bundledRelease },
        remainingInputs: 160,
        retainedWindow: true,
        scoped,
        read: (statement, values) => {
          deltaCalls.push(statement.name);
          return tx.query({ ...statement, values });
        },
        reserve() {},
        search: {
          async request<T>(_method: string, _path: string, body?: unknown) {
            if (!matching) throw new Error('A disjoint Book does not require an engine comparison');
            expect(body).toMatchObject({
              query: { bool: { filter: [{ ids: { values: [matching] } }, expect.anything()] } },
              version: true,
            });
            return {
              status: 200,
              body: {
                _shards: { total: 1, successful: 1, skipped: 0, failed: 0 },
                timed_out: false,
                hits: {
                  hits: [{ _index: scorer.index, _id: matching, _version: 1, matched_queries: ['book_rank_possible'] }],
                },
              } as T,
            };
          },
          async bulk() {
            throw new Error('A cursor cannot write engine state');
          },
        },
      });
    await tx.query('BEGIN');
    const stable = await delta();
    expect(stable.status).toBe('stable');
    if (stable.status !== 'stable' || !stable.cuts) throw new Error('Missing stable copy cut');
    expect(saved?.stableCut).toEqual(stable.cuts.current);
    const disclosure = (current: Readonly<Record<string, unknown>>) =>
      bookRankWindowCutCurrent(tx, { cursor, window: saved!, capture: requestCapture, current, ...turn() });
    const outside = { id: newId(accountRoute), route: accountRoute, kind: 'schema:Book' };
    const edit = {
      deleted: false,
      repair: false,
      bookRankFilter: {
        keywords: [newId(accountRoute)],
        wordCount: [150, 300] as const,
      },
    };
    expect(
      (await retainDiscoveryCopyIntent(tx, outside, target, { ...edit, position: 1n, revision: 1n }))?.retained,
    ).toBe(true);
    await tx.query(
      `UPDATE search.discovery_copy SET settled=true
       WHERE (route,source_id,prefix,generation,kind)=($1,$2,$3,$4,'schema:Book')`,
      [outside.route, outside.id, target.prefix, target.generation],
    );
    const settled = await delta();
    if (settled.status !== 'disjoint') throw new Error('Settled disjoint Book was unproven');
    expect(await readCurrentBookRankWindow(tx, cursor, turn().deadline)).toMatchObject({
      stableCut: null,
      globalCutUnavailable: false,
    });
    expect(await disclosure(stable.cuts.current)).toBe(false);
    expect(await disclosure(settled.cuts.current)).toBe(true);
    expect(
      (await retainDiscoveryCopyIntent(tx, outside, target, { ...edit, position: 2n, revision: 2n }))?.retained,
    ).toBe(true);
    const duringIntent = await readCurrentBookRankWindow(tx, cursor, turn().deadline);
    expect(duringIntent).toMatchObject({ stableCut: null, globalCutUnavailable: true });
    deltaCalls.length = 0;
    const pendingDelta = await delta(duringIntent!.globalCutUnavailable);
    if (pendingDelta.status !== 'disjoint') throw new Error('Known disjoint Book edit was unproven');
    expect(pendingDelta.cuts.current.scope).toBe(true);
    expect(deltaCalls).toEqual(['search_discovery_book_window_rank_delta_scoped_v2']);
    expect(await disclosure(settled.cuts.current)).toBe(true);
    expect(await disclosure(pendingDelta.cuts.current)).toBe(true);

    const settle = (id: string) =>
      tx.query(
        `UPDATE search.discovery_copy SET settled=true
         WHERE (route,source_id,prefix,generation,kind)=($1,$2,$3,$4,'schema:Book')`,
        [accountRoute, id, target.prefix, target.generation],
      );
    await settle(outside.id);
    const settledBeforeProbe = await delta(duringIntent!.globalCutUnavailable);
    if (settledBeforeProbe.status !== 'disjoint') throw new Error('Settled Book no longer proved disjoint');
    expect(settledBeforeProbe.cuts.current.scope).toBeUndefined();
    expect(await disclosure(pendingDelta.cuts.current)).toBe(true);
    expect(await disclosure(settled.cuts.current)).toBe(true);
    expect(await disclosure(settledBeforeProbe.cuts.current)).toBe(true);

    // A burst outside both facets leaves the saved Book order usable without engine verification.
    for (let index = 0; index < 24; index++) {
      const id = newId(accountRoute);
      const copy = { id, route: accountRoute, kind: 'schema:Book' };
      expect(
        (await retainDiscoveryCopyIntent(tx, copy, target, { ...edit, position: 1n, revision: 1n }))?.retained,
      ).toBe(true);
      await settle(id);
    }
    const burst = await delta();
    if (burst.status !== 'disjoint') throw new Error('Disjoint Book burst was unproven');
    expect(await disclosure(burst.cuts.current)).toBe(true);
    expect(await readBookRankWindowHits(tx, cursor, saved!)).toEqual(hits);

    const inside = { id: newId(accountRoute), route: accountRoute, kind: 'schema:Book' as const };
    expect(
      (
        await retainDiscoveryCopyIntent(tx, inside, target, {
          ...edit,
          position: 1n,
          revision: 1n,
          bookRankFilter: { keywords: [keyword], wordCount: [150, 300] },
        })
      )?.retained,
    ).toBe(true);
    expect(await disclosure(burst.cuts.current)).toBe(false);
    await settle(inside.id);
    matching = discoveryDocumentId(registry, { ...inside, owner: 'semantic' });
    expect((await delta()).status).toBe('changed');
    expect(await disclosure(burst.cuts.current)).toBe(false);

    // The last copy is now disjoint, but its intervening matching revision still prevents disclosure.
    expect(
      (await retainDiscoveryCopyIntent(tx, inside, target, { ...edit, position: 2n, revision: 2n }))?.retained,
    ).toBe(true);
    await settle(inside.id);
    expect(await disclosure(burst.cuts.current)).toBe(false);
    await tx.query('ROLLBACK');

    const expiry = {
      registration: named.registration,
      incarnation: consumer.incarnation,
      build: cursor.execution,
      generation: '1',
    };
    const copy = { ...expiry, partition: 0, observation: cursor.queried.snapshot.observation };
    let removed = false;
    for (let step = 0; step < 6 && !removed; step++)
      removed = (await stepRetainedObservationErasure(pool, copy, undefined, turn())).state === 'removed';
    expect(removed).toBe(true);
    expect(await readCurrentBookRankWindow(tx, cursor, Date.now())).toBeUndefined();
    expect((await pool.query('SELECT 1 FROM search.book_rank_window WHERE grant_id=$1', [grant!.id])).rowCount).toBe(0);
    expect(await retireScrubbedBookRankWindow(pool, { ...expiry, expiresAt: 0 }, turn().deadline)).toBe(true);

    const [, down] = (await Bun.file(grantMigration).text()).split('-- migrate:down');
    await tx.query('BEGIN');
    await expect(tx.query(down!)).rejects.toThrow('Book rank custody requires a forward migration after issuance');
    await tx.query('ROLLBACK');

    const account = await erasedAccount(pool);
    await tombstone(pool, account);
    await tx.query('BEGIN ISOLATION LEVEL SERIALIZABLE');
    await tx.query('SELECT erasure_revision FROM search.book_rank_admission');
    expect(
      (
        await pool.query(
          "INSERT INTO access.erasure_late_item(route,account_id,participant,locator) VALUES($1,$2,'search','book-rank-test')",
          [accountRoute, account],
        )
      ).rowCount,
    ).toBe(1);
    await expect(ack(tx, account)).rejects.toMatchObject({ code: '40001' });
    await tx.query('ROLLBACK');
    await expect(ack(pool, account)).rejects.toMatchObject({ code: 'RX001' });
    expect((await ack(pool, account, 'auth')).rowCount).toBe(1);
    await expect(reserve(tx, selection)).rejects.toBeInstanceOf(SearchUnavailableError);
    expect(await retireBookRankGrant(pool, receiver, turn(), { erasurePrefix: 'custody-' })).toBe('clear');
    expect(fenceTokens).toEqual([]);
    expect(await retireBookRankGrant(pool, undefined, turn())).toBe('pending');
    expect(await retireBookRankGrant(pool, receiver, turn(), { erasurePrefix: selection.target.prefix })).toBe(
      'pending',
    );
    await expect(ack(pool, account)).rejects.toMatchObject({ code: 'RX001' });
    expect(fenceTokens).toHaveLength(1);
    const {
      rows: [pending],
    } = await pool.query('SELECT state,fence,activation_receipt FROM search.book_rank_grant WHERE id=$1', [grant!.id]);
    expect(pending).toMatchObject({ state: 'fencing', fence: fenceTokens[0] });
    await expect(
      pool.query("UPDATE search.book_rank_grant SET state='retired',drain_receipt=activation_receipt WHERE id=$1", [
        grant!.id,
      ]),
    ).rejects.toMatchObject({ code: '23514' });

    allowDrain = true;
    expect(await retireBookRankGrant(pool, receiver, turn(), { erasurePrefix: selection.target.prefix })).toBe(
      'retired',
    );
    expect(fenceTokens).toEqual([pending!.fence, pending!.fence]);
    expect(await retireBookRankGrant(pool, receiver, turn())).toBe('clear');
    expect((await ack(pool, account)).rowCount).toBe(1);
    expect(
      (await pool.query('SELECT state,drain_receipt FROM search.book_rank_grant WHERE id=$1', [grant!.id])).rows[0],
    ).toMatchObject({ state: 'retired', drain_receipt: { operation: 'fence', mode: 'drained' } });
    await expect(pool.query('TRUNCATE search.book_rank_grant CASCADE')).rejects.toMatchObject({ code: '23514' });
    await tx.query('BEGIN');
    await expect(tx.query(down!)).rejects.toThrow('Book rank custody requires a forward migration after issuance');
    await tx.query('ROLLBACK');
  } finally {
    await tx.query('ROLLBACK').catch(() => {});
    tx.release();
    engine.stop(true);
    await pool.end();
    await isolated.close();
  }
}, 30_000);

test('first deletion excludes an older reservation and remains closed after an actual late item', async () => {
  const isolated = await openIsolatedDatabase();
  const pool = new Pool({ connectionString: isolated.url, max: 3 });
  const writer = await pool.connect();
  const publisher = await pool.connect();
  try {
    const selection = await publishedBook(pool, 'rank-cut-');
    const account = await erasedAccount(pool);
    const reserve = reserveBookRankGrant(scorerFor(selection), {
      slots: 1,
      active: 1,
      expires: Date.now() + 60_000,
    });
    await writer.query('BEGIN');
    await tombstone(writer, account);
    await publisher.query('BEGIN');
    await expect(reserve(publisher, selection)).rejects.toBeInstanceOf(SearchUnavailableError);
    await publisher.query('ROLLBACK');
    await writer.query('COMMIT');
    await expect(reserve(publisher, selection)).rejects.toBeInstanceOf(SearchUnavailableError);
    const late = await pool.query(
      "INSERT INTO access.erasure_late_item(route,account_id,participant,locator) VALUES($1,$2,'search','book-rank-test')",
      [accountRoute, account],
    );
    expect(late.rowCount).toBe(1);
    expect((await pool.query('SELECT erasure_revision FROM search.book_rank_admission')).rows).toEqual([
      { erasure_revision: '1' },
    ]);
    await expect(pool.query('UPDATE search.book_rank_admission SET erasure_revision=0')).rejects.toMatchObject({
      code: '23514',
    });
    expect((await ack(pool, account)).rowCount).toBe(1);
  } finally {
    await publisher.query('ROLLBACK').catch(() => {});
    await writer.query('ROLLBACK').catch(() => {});
    publisher.release();
    writer.release();
    await pool.end();
    await isolated.close();
  }
}, 30_000);

test('migration backfills permanent erasure history before admitting a first grant', async () => {
  const isolated = await openIsolatedDatabase();
  const pool = new Pool({ connectionString: isolated.url });
  try {
    const migration = await Bun.file(grantMigration).text();
    const [up, down] = migration.split('-- migrate:down');
    const birth = await Bun.file(
      new URL('../../db/search/migrations/20261205120000_discovery_rank_clean_birth.sql', import.meta.url),
    ).text();
    const [birthUp, birthDown] = birth.split('-- migrate:down');
    const readiness = await Bun.file(
      new URL('../../db/search/migrations/20261205130000_discovery_rank_mixed_settlement.sql', import.meta.url),
    ).text();
    const [readinessUp, readinessDown] = readiness.split('-- migrate:down');
    const retry = await Bun.file(
      new URL('../../db/search/migrations/20261205140000_retry_discovery_rank_readiness.sql', import.meta.url),
    ).text();
    const [retryUp, retryDown] = retry.split('-- migrate:down');
    await pool.query(`BEGIN;\n${retryDown}\n${readinessDown}\n${birthDown}\n${down}\nCOMMIT;`);
    const account = await erasedAccount(pool);
    await tombstone(pool, account);
    await pool.query(`BEGIN;\n${up}\n${birthUp}\n${readinessUp}\n${retryUp}\nCOMMIT;`);
    expect((await pool.query('SELECT erasure_revision FROM search.book_rank_admission')).rows).toEqual([
      { erasure_revision: '1' },
    ]);
    expect((await ack(pool, account)).rowCount).toBe(1);
  } finally {
    await pool.end();
    await isolated.close();
  }
}, 30_000);

test('post-erasure Book rank requires the same settled mixed primary and a current signed scorer', async () => {
  const db = await openIsolatedDatabase();
  const pool = new Pool({ connectionString: db.url, max: 5 });
  const olderWriter = await pool.connect();
  try {
    const selection = await publishedBook(pool, 'rank-mixed-', 'allocated');
    const { target } = selection;
    const index = target.prefix + 'discovery-g1';
    const account = await erasedAccount(pool);
    await tombstone(pool, account);
    await pool.query('UPDATE access.erasure SET completed_at=now() WHERE (route,account_id)=($1,$2)', [
      accountRoute,
      account,
    ]);
    await olderWriter.query('BEGIN ISOLATION LEVEL SERIALIZABLE');
    expect((await olderWriter.query('SELECT birth_tracking FROM search.book_rank_admission')).rows).toEqual([
      { birth_tracking: false },
    ]);
    const intent = await prepareDiscoveryRankBirth(pool, target, turn().deadline);
    expect(intent).toBeDefined();
    const late = (client: Pool | PoolClient, locator: string) =>
      client.query(
        "INSERT INTO access.erasure_late_item(route,account_id,participant,locator) VALUES($1,$2,'search',$3)",
        [accountRoute, account, locator],
      );
    await expect(late(olderWriter, 'older-snapshot')).rejects.toMatchObject({ code: '40001' });
    await olderWriter.query('ROLLBACK');

    let history = 'native-history';
    let sequence = -1;
    let observations = 0;
    const engine: OpenSearch = {
      async request<T>(_method: string, path: string) {
        observations++;
        expect(path).toBe('/' + index + '/_stats/docs');
        return {
          status: 200,
          body: {
            _shards: { total: 1, successful: 1, failed: 0 },
            indices: {
              [index]: {
                uuid: target.uuid,
                shards: {
                  0: [
                    {
                      routing: { primary: true, node: 'native-node', state: 'STARTED', relocating_node: null },
                      commit: { user_data: { history_uuid: history } },
                      retention_leases: { primary_term: 1 },
                      docs: { count: sequence < 0 ? 0 : 1, deleted: 0 },
                      seq_no: { max_seq_no: sequence, local_checkpoint: sequence, global_checkpoint: sequence },
                    },
                  ],
                },
              },
            },
          } as T,
        };
      },
      async bulk() {
        throw new Error('The ready check observes the physical writer');
      },
    };
    const primary = await observeEmptyDiscoveryPrimary(engine, index, target.uuid);
    expect(primary).toBeDefined();
    const capability = { physicalTarget: index, uuid: target.uuid, incarnation: target.incarnation, witnesses: {} };
    await pool.query(advanceDiscoveryAllocationWithBirth, [
      target.prefix,
      target.generation,
      target.uuid,
      JSON.stringify(capability),
      target.incarnation,
      intent!.attempt,
      JSON.stringify(primary),
    ]);
    await pool.query("UPDATE search.discovery_generation SET state='reconciling' WHERE prefix=$1", [target.prefix]);
    const consumer = discoveryConsumer(target.prefix, target.generation);
    const checkpoint = (first: number) =>
      pool.query(
        `INSERT INTO core.consumer_checkpoint(partition_no,consumer,epoch,position)
       SELECT partition_no,$1,CASE WHEN position=0 THEN NULL ELSE epoch END,position
       FROM core.partition WHERE partition_no BETWEEN $2 AND 4095 ON CONFLICT DO NOTHING`,
        [consumer, first],
      );
    const finish = (owners: string[], last = 4095) =>
      pool.query(
        `INSERT INTO search.discovery_population(partition_no,prefix,generation,owner,complete,certified,
        reconcile_position,native_complete)
       SELECT h,$1,1,owner,true,true,0,owner NOT IN ('accounts','semantic')
       FROM generate_series(0,$3::integer) h CROSS JOIN unnest($2::text[]) owner`,
        [target.prefix, owners, last],
      );
    sequence = 4;
    const generation = { ...target, state: 'reconciling', kinds: ['schema:Book'], capability };
    const ready = () => advanceDiscoveryRankReadiness(pool, engine, generation, turn().deadline);
    const state = (next: 'active' | 'reconciling') =>
      pool.query('UPDATE search.discovery_generation SET state=$2 WHERE prefix=$1', [target.prefix, next]);
    await checkpoint(0);
    await finish(['accounts', 'semantic', 'collection', 'review', 'space']);

    // The alternate activator can make all checkpoint rows look ready without the ordinary native pass.
    await state('active');
    expect(await ready()).toBe(false);
    expect(observations).toBe(1);
    await state('reconciling');
    expect(await recordDiscoveryPopulationReady(pool, generation, true)).toBe(true);
    // A drift-triggered reopen invalidates the pending certificate before alternate activation.
    await state('reconciling');
    await state('active');
    expect(await ready()).toBe(false);
    expect(observations).toBe(1);
    await state('reconciling');
    expect(await recordDiscoveryPopulationReady(pool, generation, true)).toBe(true);

    await olderWriter.query('BEGIN');
    await olderWriter.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))', [index]);
    expect(await ready()).toBe(false);
    await olderWriter.query('ROLLBACK');
    // Stock activation proceeds after the optional miss. Only the background retry certifies it.
    await state('active');
    await pool.query(
      "DELETE FROM search.discovery_population WHERE (partition_no,prefix,generation,owner)=(0,$1,1,'space')",
      [target.prefix],
    );
    expect(await ready()).toBe(false);
    await finish(['space'], 0);
    await pool.query('DELETE FROM core.consumer_checkpoint WHERE (partition_no,consumer)=(0,$1)', [consumer]);
    expect(await ready()).toBe(false);
    await checkpoint(0);
    history = 'different-primary';
    expect(await ready()).toBe(false);
    history = 'native-history';
    expect(await ready()).toBe(true);
    const admitted = observations;
    expect(await ready()).toBe(false);
    expect(observations).toBe(admitted);
    const {
      rows: [birth],
    } = await pool.query(
      `SELECT g.state,b.ready_witness FROM search.discovery_rank_birth b
       JOIN search.discovery_generation g USING(partition_no,prefix,generation) WHERE (b.prefix,b.generation)=($1,1)`,
      [target.prefix],
    );
    expect(birth).toMatchObject({ state: 'active', ready_witness: { history, sequence } });

    const reserve = async (scorerHistory: string) => {
      const client = await pool.connect();
      try {
        return await reserveBookRankGrant(scorerFor(selection, scorerHistory), {
          slots: 1,
          active: 1,
          expires: Date.now() + 60_000,
        })(client, selection);
      } finally {
        client.release();
      }
    };
    await expect(reserve('different-primary')).rejects.toBeInstanceOf(SearchUnavailableError);
    await pool.query(
      "INSERT INTO search.discovery_copy(route,source_id,prefix,generation,kind) VALUES ($1,$2,$3,1,'space')",
      [accountRoute, newId(accountRoute), target.prefix],
    );
    await expect(reserve(history)).rejects.toBeInstanceOf(SearchUnavailableError);
    await pool.query('UPDATE search.discovery_copy SET settled=true WHERE (prefix,generation)=($1,1)', [target.prefix]);
    const grant = await reserve(history);
    expect(grant?.epoch).toBe(1);

    await late(pool, 'after-ready');
    await pool.query('UPDATE access.erasure_late_item SET resolved_at=now() WHERE (route,account_id)=($1,$2)', [
      accountRoute,
      account,
    ]);
    const mustNotActivate: Pick<BookRankReceiver, 'activate'> = {
      async activate() {
        throw new Error('Changed erasure history must withhold before native activation');
      },
    };
    expect(await activateBookRankGrant(pool, mustNotActivate, grant!.id, turn())).toBe(false);
    await expect(reserve(history)).rejects.toBeInstanceOf(SearchUnavailableError);
  } finally {
    await olderWriter.query('ROLLBACK').catch(() => {});
    olderWriter.release();
    await pool.end();
    await db.close();
  }
}, 30_000);

test('a successor may retire the exact earlier grant with same-lifetime termination evidence', async () => {
  const db = await openIsolatedDatabase();
  const pool = new Pool({ connectionString: db.url });
  const client = await pool.connect();
  const successor = randomUUID();
  const lifetime = randomUUID() + ':812:9';
  const fences: string[] = [];
  let oldReceipt: { claims: string; mac: string };
  let change: Record<string, unknown> = {};
  let receiptDomain = 'termination_receipt';
  const engine = Bun.serve({
    hostname: '127.0.0.1',
    port: 0,
    async fetch(request) {
      const path = new URL(request.url).pathname;
      if (path === '/_rezics_book_rank/boot') return Response.json({ boot: successor });
      if (path === '/_rezics_book_rank/fence_reserved') return Response.json({}, { status: 409 });
      expect(path).toBe('/_rezics_book_rank/fence_terminated');
      const wire = (await request.json()) as { claims: string; mac: string };
      const {
        previous_boot,
        boot,
        active: limit,
        fence,
        nonce,
        capture_claims,
        capture_mac,
        ...tuple
      } = JSON.parse(wire.claims);
      expect(boot).toBe(successor);
      expect(wire.mac).toBe(
        createHmac('sha256', keys.request)
          .update('fence_terminated\n' + wire.claims)
          .digest('hex'),
      );
      expect({ claims: capture_claims, mac: capture_mac }).toEqual(oldReceipt);
      fences.push(fence);
      const claims = JSON.stringify({
        ...tuple,
        boot: previous_boot,
        limit,
        fence,
        nonce,
        lifetime,
        successor_boot: boot,
        mode: 'drained',
        active: 0,
        readers: 0,
        waiting: 0,
        uncertain: 0,
        ...change,
      });
      const mac = createHmac('sha256', keys.receipt)
        .update(receiptDomain + '\n' + claims)
        .digest('hex');
      return Response.json({ claims, mac });
    },
  });
  try {
    const selection = await publishedBook(pool, 'rank-termination-');
    const scorer = scorerFor(selection, 'native-history', lifetime);
    oldReceipt = scorer.receipt;
    const reserve = reserveBookRankGrant(scorer, { slots: 4, active: 1, expires: Date.now() + 60_000 });
    const grant = await reserve(client, selection);
    expect(grant).toBeDefined();
    const account = await erasedAccount(pool);
    await tombstone(pool, account);
    const receiver = createBookRankReceiver(createOpenSearch(engine.url.toString()), keys);
    expect(
      await receiver.fenceTerminated(grant!, randomUUID(), { ...oldReceipt, mac: '0'.repeat(64) }, turn()),
    ).toBeUndefined();
    expect(fences).toHaveLength(0);
    for (change of [
      { fence: randomUUID() },
      { lifetime: randomUUID() + ':812:9' },
      { successor_boot: scorer.boot },
      { active: 1 },
    ]) {
      expect(await retireBookRankGrant(pool, receiver, turn())).toBe('pending');
      await expect(ack(pool, account)).rejects.toMatchObject({ code: 'RX001' });
    }
    change = {};
    receiptDomain = 'fence_receipt';
    expect(await retireBookRankGrant(pool, receiver, turn())).toBe('pending');
    receiptDomain = 'termination_receipt';
    expect(await retireBookRankGrant(pool, receiver, turn())).toBe('retired');
    expect(fences).toHaveLength(6);
    expect(new Set(fences).size).toBe(1);
    expect((await ack(pool, account)).rowCount).toBe(1);
    const {
      rows: [row],
    } = await pool.query('SELECT state,drain_receipt FROM search.book_rank_grant WHERE id=$1', [grant!.id]);
    expect(row).toMatchObject({ state: 'retired', drain_receipt: { operation: 'termination', mode: 'drained' } });
  } finally {
    engine.stop(true);
    client.release();
    await pool.end();
    await db.close();
  }
}, 30_000);

test('published Book recovers the committed grant and refills from authenticated receiver use', async () => {
  const db = await openIsolatedDatabase();
  const pool = new Pool({ connectionString: db.url, max: 4 });
  let maintenance: ReturnType<typeof createBookRankPublisher> | undefined;
  let writer: PoolClient | undefined;
  try {
    const selection = await publishedBook(pool, 'rank-discovery-g7-publisher-', 'ready', false);
    const { target, named, published } = selection;
    const index = target.prefix + 'discovery-g1';
    await pool.query(
      'INSERT INTO search.public_filter_target(partition_no,physical_target,incarnation) VALUES(0,$1,$2)',
      [index, target.uuid],
    );
    await pool.query(
      `INSERT INTO search.public_filter_registration(partition_no,id,physical_target,consumer,definition,state)
       VALUES (0,$1,$2,$3,$4,'active')`,
      [named.registration, index, named.consumer, named.definition],
    );
    await pool.query(
      `INSERT INTO search.discovery_population(partition_no,prefix,generation,owner)
       SELECT 0,$1,1,owner FROM unnest(ARRAY['collection','review','space']) owner`,
      [target.prefix],
    );
    const lifetime = randomUUID() + ':812:9';
    let scorer = scorerFor(selection, 'native-history', lifetime);
    const pointer = async () =>
      (await pool.query('SELECT * FROM search.discovery_book_view WHERE prefix=$1', [target.prefix])).rows;
    const before = await pointer();
    const stockEngine: OpenSearch = {
      async request<T>(_method: string, path: string) {
        if (path === '/' + scorer.index)
          return {
            status: 200,
            body: {
              [scorer.index]: {
                settings: { index: { uuid: target.uuid } },
                mappings: { _meta: { incarnation: target.incarnation, calendar_range_format: CALENDAR_INDEX_FORMAT } },
              },
            } as T,
          };
        expect(path).toContain('/_stats/docs');
        return {
          status: 200,
          body: {
            _shards: { total: 1, successful: 1, failed: 0 },
            indices: {
              [scorer.index]: {
                uuid: target.uuid,
                shards: {
                  0: [
                    {
                      routing: { primary: true, node: 'native-node', state: 'STARTED', relocating_node: null },
                      commit: { user_data: { history_uuid: scorer.history } },
                      seq_no: { max_seq_no: 2, local_checkpoint: 2, global_checkpoint: 2 },
                      refresh: { external_total: 2 },
                      retention_leases: { primary_term: 1 },
                    },
                  ],
                },
              },
            },
          } as T,
        };
      },
      async bulk() {
        throw new Error('Grant refill does not write engine documents');
      },
    };
    const engineCheckpoint = await observeDiscoveryShardCheckpoint(stockEngine, target);
    expect(engineCheckpoint).toBeDefined();

    let loseCommit = true;
    let fullChecks = 0;
    let writerMisses = 0;
    // Script the enrolled Source witness while retaining real Postgres transactions and grant custody.
    const publisherPool = {
      async connect() {
        const connection = await pool.connect();
        let issuing = false;
        return {
          release: connection.release.bind(connection),
          async query(sql: string | QueryConfig, parameters?: unknown[]) {
            const text = typeof sql === 'string' ? sql : sql.text;
            if (text.includes('SELECT 1 FROM core.partition_coverage topology')) return { rows: [{}], rowCount: 1 };
            if (text.includes('WITH input AS NOT MATERIALIZED') && text.includes('discovery_book_view_bound')) {
              fullChecks++;
              return { rows: [{ ...published, engine_checkpoint: engineCheckpoint }], rowCount: 1 };
            }
            if (text === 'SAVEPOINT book_rank_reservation') issuing = true;
            const result = await connection.query(text, typeof sql === 'string' ? parameters : sql.values);
            if (text.includes('pg_try_advisory_xact_lock(hashtextextended($1,0))') && result.rows[0]?.locked === false)
              writerMisses++;
            if (text.includes('FROM search.discovery_book_view b WHERE b.prefix'))
              return { ...result, rows: result.rows.map((row) => ({ ...row, original: true })) };
            if (text === 'COMMIT' && issuing && loseCommit) {
              loseCommit = false;
              throw new Error('Lost reply after real reservation commit');
            }
            return result;
          },
        };
      },
    } as unknown as Pool;
    const activated: string[] = [];
    const fenced: string[] = [];
    let captureAvailable = true;
    let captures = 0;
    let spent = 0;
    let inFlight = 0;
    const signed = (purpose: string, grant: BookRankGrant, fence: string | null) => {
      const { active: limit, ...tuple } = grant;
      const claims = JSON.stringify({
        ...tuple,
        limit,
        fence,
        mode: fence ? 'drained' : 'active',
        active: fence ? 0 : inFlight,
        spent: fence ? 0 : spent,
        readers: 0,
        waiting: 0,
        uncertain: 0,
      });
      const mac = createHmac('sha256', keys.receipt)
        .update(purpose + '\n' + claims)
        .digest('hex');
      return { claims, mac };
    };
    const receiver: BookRankReceiver = {
      async capture() {
        captures++;
        return captureAvailable ? scorer : undefined;
      },
      async activate(grant) {
        if (grant.boot !== scorer.boot || grant.reader !== scorer.reader) return;
        expect((await pool.query('SELECT id FROM search.book_rank_grant WHERE id=$1', [grant.id])).rowCount).toBe(1);
        activated.push(grant.id);
        return {
          ...signed('activation_receipt', grant, null),
          operation: 'activation',
          mode: 'active',
          spent,
          inFlight,
        };
      },
      async fence(grant, fence) {
        fenced.push(grant.id);
        return { ...signed('fence_receipt', grant, fence), operation: 'fence', mode: 'drained' };
      },
      async fenceTerminated() {
        return undefined;
      },
      async rank() {
        throw new Error('The publisher never ranks a visitor');
      },
    };
    const start = () =>
      createBookRankPublisher({ pool: publisherPool, search: stockEngine, receiver, prefix: target.prefix, lifetime });
    const rows = async () =>
      (await pool.query('SELECT id,state,epoch FROM search.book_rank_grant ORDER BY epoch')).rows;
    const run = () => start().refill(turn());
    const serving = (pin = lifetime) =>
      withBoundedReadOnlyTransaction(pool, turn().deadline, (client) => readActiveBookRankGrant(client, target, pin));

    await expect(run()).rejects.toThrow('Lost reply after real reservation commit');
    expect(
      (await pool.query('SELECT 1 FROM search.generation_publication_lock WHERE physical_target=$1', [scorer.index]))
        .rowCount,
    ).toBe(1);
    const original = (await rows())[0]!;
    expect(original).toMatchObject({ state: 'reserved', epoch: '1' });
    expect(activated).toEqual([]);
    expect(await serving()).toBeUndefined();
    captureAvailable = false;
    await run();
    expect(captures).toBe(1);
    expect(await rows()).toEqual([{ ...original, state: 'active' }]);
    expect(activated).toEqual([original.id]);
    expect(await serving()).toMatchObject({ id: original.id, registration: named.registration, erasureRevision: '0' });
    const admitted = (await serving())!;
    const canDisclose = () =>
      withBoundedReadOnlyTransaction(pool, turn().deadline, (client) =>
        bookRankGrantCurrentForDisclosure(client, admitted, admitted.erasureRevision),
      );
    await publishedBook(pool, 'rank-discovery-g7-unrelated-');
    expect(await serving()).toMatchObject({ id: original.id });
    expect(await canDisclose()).toBe(true);
    expect(await serving(randomUUID() + ':812:9')).toBeUndefined();
    expect(await run()).toBe('ready');
    expect(fullChecks).toBe(1);

    spent = 64;
    inFlight = 1;
    await run();
    expect(fenced).toEqual([]);
    expect(fullChecks).toBe(1);
    expect(captures).toBe(1);
    captureAvailable = true;
    inFlight = 0;
    writer = await pool.connect();
    await writer.query('BEGIN');
    await writer.query(lockDiscoveryGenerationTransaction, [index]);
    maintenance = start();
    maintenance.resume();
    const writerDeadline = Date.now() + 2_000;
    while (!writerMisses && Date.now() < writerDeadline) await Bun.sleep(10);
    expect(writerMisses).toBeGreaterThan(0);
    expect(await rows()).toEqual([{ ...original, state: 'retired' }]);
    expect(await pointer()).toEqual(before);
    await writer.query('ROLLBACK');
    writer.release();
    writer = undefined;
    const activationDeadline = Date.now() + 5_000;
    while (
      !(await rows()).some((row) => row.state === 'active' && row.epoch === '2') &&
      Date.now() < activationDeadline
    )
      await Bun.sleep(25);
    await maintenance.pause();
    const afterRefill = await rows();
    expect(afterRefill.map((r) => r.state)).toEqual(['retired', 'active']);
    expect(fenced).toEqual([original.id]);
    expect(fullChecks).toBe(1);
    expect(await canDisclose()).toBe(true);
    const pausedActivations = activated.length;
    maintenance.wake();
    await Bun.sleep(300);
    expect(activated).toHaveLength(pausedActivations);

    // The scorer can change without advancing the physical sequence.
    const reader = randomUUID();
    const claims = JSON.stringify({ ...JSON.parse(scorer.receipt.claims), reader, nonce: randomUUID() });
    const mac = createHmac('sha256', keys.receipt)
      .update('reader_capture\n' + claims)
      .digest('hex');
    scorer = { ...scorer, reader, receipt: { claims, mac } };
    spent = 0;
    await run();
    expect((await rows()).map((r) => [r.epoch, r.state])).toEqual([
      ['1', 'retired'],
      ['2', 'retired'],
      ['3', 'active'],
    ]);
    expect(fenced).toEqual([original.id, afterRefill[1]!.id]);
    expect(await pointer()).toEqual(before);

    const account = await erasedAccount(pool);
    await tombstone(pool, account);
    expect(await serving()).toBeUndefined();
    expect(await canDisclose()).toBe(false);
    await expect(ack(pool, account)).rejects.toMatchObject({ code: 'RX001' });
    await run();
    expect((await rows()).map((row) => row.state)).toEqual(['retired', 'retired', 'retired']);
    expect((await ack(pool, account)).rowCount).toBe(1);
    expect(await pointer()).toEqual(before);
  } finally {
    await maintenance?.pause();
    if (writer) {
      await writer.query('ROLLBACK');
      writer.release();
    }
    await pool.end();
    await db.close();
  }
}, 30_000);

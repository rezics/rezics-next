import { expect, test } from 'bun:test';
import { withQueryAccounting } from '../../src/database/pool.ts';
import { anchorRoute, partitionOf, routeOf } from '../../src/route/route.ts';
import {
  createDiscoveryProjection,
  nativeDiscoveryRegistry,
  withDiscoveryTarget,
} from '../../src/search/account-discovery.ts';
import { allocateDiscovery, discoveryGenerations } from '../../src/search/generations.ts';
import { retainDiscoveryCopyIntent } from '../../src/search/discovery-copy-intent.ts';
import { createDiscoveryIndexer } from '../../src/search/indexer.ts';
import { withRelayTransportParking } from '../../src/events/relay-transport.ts';
import { createDiscoveryIndex, discoveryIndexName, discoveryIndexUuid } from '../../src/search/indices.ts';
import type { OpenSearch } from '../../src/search/opensearch.ts';
import { createCoverageFixture } from './coverage-fixture.ts';

test('ordinary mixed copies serialize one home while a queued physical erasure excludes every home', async () => {
  const f = await createCoverageFixture();
  const prefix = `custody-${crypto.randomUUID().slice(0, 8)}-`;
  const index = discoveryIndexName(prefix, 1);
  const entered = Promise.withResolvers<void>();
  const release = Promise.withResolvers<void>();
  const erasing = Promise.withResolvers<void>();
  const releaseErasure = Promise.withResolvers<void>();
  const running: Promise<unknown>[] = [];
  let allocated = false;
  let bulk = 0;
  const search: OpenSearch = {
    ...f.search,
    async bulkRaw<T>(...args: Parameters<NonNullable<OpenSearch['bulkRaw']>>) {
      if (++bulk === 1) {
        entered.resolve();
        await release.promise;
      }
      return f.search.bulkRaw!<T>(...args);
    },
  };
  const queued = async (mode: 'ExclusiveLock' | 'ShareLock', home: number | null) => {
    const until = Date.now() + 5000;
    do {
      const { rows } = await f.admin.query(
        `SELECT EXISTS (SELECT FROM pg_locks WHERE locktype='advisory' AND NOT granted AND mode=$2
           AND database=(SELECT oid FROM pg_database WHERE datname=current_database())
           AND CASE WHEN $3::integer IS NULL THEN objsubid=1
             AND (classid::bigint << 32 | objid::bigint)=hashtextextended($1,0)
             ELSE objsubid=2 AND classid=hashtext($1)::oid AND objid=$3::oid END) AS queued`,
        [index, mode, home],
      );
      if (rows[0]!.queued) return;
      await Bun.sleep(10);
    } while (Date.now() < until);
    throw new Error(`Native ${mode} did not queue on ${home ?? index}`);
  };
  try {
    const registry = await nativeDiscoveryRegistry(f.pool, f.routeKey, f.source);
    await allocateDiscovery(f.pool, prefix, registry);
    const [target] = await discoveryGenerations(f.pool, prefix);
    if (!target) throw new Error('Missing discovery generation');
    await createDiscoveryIndex(search, prefix, 1, target.incarnation);
    allocated = true;
    target.uuid = await discoveryIndexUuid(search, index);
    await f.pool.query("UPDATE search.discovery_generation SET index_uuid=$2,state='populating' WHERE prefix=$1", [
      prefix,
      target.uuid,
    ]);
    const projection = createDiscoveryProjection({ pool: f.pool, search, registry, listing: f.listing, target });
    const homes = new Set<number>();
    const newBook = async () => {
      let receipt, home;
      do {
        receipt = crypto.randomUUID();
        home = partitionOf(anchorRoute(f.routeKey, `${f.accountId}\nsubject.create\n${receipt}`));
      } while (homes.has(home));
      homes.add(home);
      const {
        subject: { id },
      } = await f.post('/v1/subjects', { type: 'schema:Book', labels: { en: receipt } }, receipt);
      const route = routeOf(id)!;
      expect(partitionOf(route)).toBe(home);
      return { owner: 'semantic' as const, kind: 'schema:Book' as const, id, route };
    };
    const keys = [await newBook(), await newBook(), await newBook()] as const;
    const [first, second, third] = keys;
    const project = (key: (typeof keys)[number]) => projection.project(partitionOf(key.route), [key]);
    await expect(projection.project(partitionOf(first.route), [first, second])).rejects.toThrow(
      'Foreign discovery key',
    );
    let admitted = false;
    const copyStatements: string[] = [];
    const original = withQueryAccounting(
      {
        connection: (dispatch) => dispatch(),
        async query(sql, _operands, dispatch) {
          const result = await dispatch();
          if (sql.includes('pg_advisory_lock_shared(')) admitted = true;
          if (admitted && sql.includes('search.discovery_copy')) copyStatements.push(sql);
          return result;
        },
      },
      () => project(first),
    );
    running.push(original);
    await Promise.race([entered.promise, original]);
    expect(copyStatements).toHaveLength(1);
    expect(copyStatements[0]).toContain('INSERT INTO search.discovery_copy');
    expect(
      (await f.admin.query('SELECT pg_try_advisory_xact_lock_shared(hashtextextended($1,0)) AS open', [index])).rows[0]!
        .open,
    ).toBe(true);
    expect(
      (await f.admin.query('SELECT pg_try_advisory_xact_lock(hashtextextended($1,0)) AS open', [index])).rows[0]!.open,
    ).toBe(false);
    running.push(project(first));
    await queued('ExclusiveLock', partitionOf(first.route));
    await project(second);
    expect(bulk).toBe(2);
    const snapshot = async () =>
      (await f.admin.query('SELECT source_id::text AS id,settled FROM search.discovery_copy WHERE prefix=$1', [prefix]))
        .rows;
    expect(await snapshot()).toEqual(
      expect.arrayContaining([
        { id: first.id, settled: false },
        { id: second.id, settled: true },
      ]),
    );

    running.push(
      withDiscoveryTarget(
        f.pool,
        search,
        target,
        async () => {
          erasing.resolve();
          await releaseErasure.promise;
        },
        true,
      ),
    );
    await queued('ExclusiveLock', null);
    running.push(project(third));
    await queued('ShareLock', null);
    release.resolve();
    await erasing.promise;
    expect(bulk).toBe(2);
    expect(await snapshot()).toEqual(expect.arrayContaining([{ id: first.id, settled: true }]));
    releaseErasure.resolve();
    await Promise.all(running);
    expect(bulk).toBe(3);
    expect((await snapshot()).sort((a, b) => a.id.localeCompare(b.id))).toEqual(
      keys.map(({ id }) => ({ id, settled: true })).sort((a, b) => a.id.localeCompare(b.id)),
    );
    const visible = await search.request<{ hits: { hits: { _source: { id: string } }[] } }>(
      'POST',
      `/${index}/_search`,
      { query: { match_all: {} }, size: 10 },
    );
    expect(visible.body.hits.hits.map((hit) => hit._source.id).sort()).toEqual(keys.map(({ id }) => id).sort());

    await expect(
      withQueryAccounting(
        {
          connection: (dispatch) => dispatch(),
          async query(sql, _operands, dispatch) {
            const result = await dispatch();
            if (sql.includes('pg_advisory_lock_shared('))
              throw new Error('Lost lock response after native acquisition');
            return result;
          },
        },
        () => project(first),
      ),
    ).rejects.toThrow('Lost lock response after native acquisition');
    await project(first);
    expect(bulk).toBe(3);
  } finally {
    release.resolve();
    releaseErasure.resolve();
    await Promise.allSettled(running);
    try {
      if (allocated) await f.search.request('DELETE', `/${index}`);
    } finally {
      await f.close();
    }
  }
}, 120_000);

test('an ordinary Book batch settles together only on the confirmed physical target', async () => {
  const f = await createCoverageFixture();
  const prefix = `closing-custody-${crypto.randomUUID().slice(0, 8)}-`;
  const index = discoveryIndexName(prefix, 1);
  const copies = async () =>
    (
      await f.admin.query<{ id: string; position: string; settled: boolean }>(
        'SELECT source_id::text AS id,position::text,settled FROM search.discovery_copy WHERE prefix=$1 ORDER BY source_id',
        [prefix],
      )
    ).rows;
  let allocated = false;
  let written = false;
  let bulk = 0;
  let fault: 'physical' | 'copy' | undefined;
  const search: OpenSearch = {
    ...f.search,
    async request<T>(...args: Parameters<OpenSearch['request']>) {
      const response = await f.search.request<T>(...args);
      if (args[0] !== 'GET' || args[1] !== `/${index}` || !written) return response;
      written = false;
      const observed = await copies();
      expect(observed.map(({ settled }) => settled)).toEqual([false, false]);
      if (fault === 'physical') {
        const body = response.body as Record<string, { settings: { index: { uuid: string } } }>;
        body[index]!.settings.index.uuid = 'different-physical-index';
      }
      if (fault === 'copy')
        await f.admin.query('UPDATE search.discovery_copy SET position=position+1 WHERE prefix=$1 AND source_id=$2', [
          prefix,
          observed[0]!.id,
        ]);
      return response;
    },
    async bulkRaw<T>(...args: Parameters<NonNullable<OpenSearch['bulkRaw']>>) {
      bulk++;
      const response = await f.search.bulkRaw!<T>(...args);
      written = true;
      return response;
    },
  };
  try {
    const registry = await nativeDiscoveryRegistry(f.pool, f.routeKey, f.source);
    await allocateDiscovery(f.pool, prefix, registry);
    const [target] = await discoveryGenerations(f.pool, prefix);
    if (!target) throw new Error('Missing discovery generation');
    await createDiscoveryIndex(f.search, prefix, 1, target.incarnation);
    allocated = true;
    target.uuid = await discoveryIndexUuid(f.search, index);
    await f.pool.query("UPDATE search.discovery_generation SET index_uuid=$2,state='populating' WHERE prefix=$1", [
      prefix,
      target.uuid,
    ]);

    const firstReceipt = crypto.randomUUID();
    const routeFor = (receipt: string) => anchorRoute(f.routeKey, `${f.accountId}\nsubject.create\n${receipt}`);
    const home = partitionOf(routeFor(firstReceipt));
    let secondReceipt: string | undefined;
    for (let i = 0; i < 65_536 && !secondReceipt; i++) {
      const receipt = `book-settlement-${firstReceipt}-${i}`;
      if (partitionOf(routeFor(receipt)) === home) secondReceipt = receipt;
    }
    if (!secondReceipt) throw new Error('Missing same-home receipt');
    const keys = [];
    for (const receipt of [firstReceipt, secondReceipt]) {
      const {
        subject: { id },
      } = await f.post('/v1/subjects', { type: 'schema:Book', labels: { en: receipt } }, receipt);
      keys.push({ owner: 'semantic' as const, kind: 'schema:Book', id, route: routeOf(id)! });
    }
    const projection = createDiscoveryProjection({ pool: f.pool, search, registry, listing: f.listing, target });
    expect(keys.every(({ route }) => partitionOf(route) === home)).toBe(true);

    fault = 'physical';
    await expect(projection.project(home, keys)).rejects.toThrow(
      'Discovery physical incarnation is no longer writable',
    );
    const pending = await copies();
    expect(pending).toHaveLength(2);
    expect(pending.every(({ settled }) => !settled)).toBe(true);
    expect(bulk).toBe(1);

    fault = 'copy';
    await expect(projection.project(home, keys)).rejects.toThrow('Discovery Book copy changed before settlement');
    expect((await copies()).every(({ settled }) => !settled)).toBe(true);
    expect(bulk).toBe(2);
    fault = undefined;
    await expect(projection.project(home, keys)).rejects.toThrow('Discovery Book has a newer unsettled copy');
    expect(bulk).toBe(2);

    await f.admin.query('UPDATE search.discovery_copy SET position=$3 WHERE prefix=$1 AND source_id=$2', [
      prefix,
      pending[0]!.id,
      pending[0]!.position,
    ]);
    await projection.project(home, keys);
    expect(await copies()).toEqual(pending.map((copy) => ({ ...copy, settled: true })));
    expect(bulk).toBe(3);
  } finally {
    try {
      if (allocated) await f.search.request('DELETE', `/${index}`);
    } finally {
      await f.close();
    }
  }
}, 120_000);

test('deferred Book birth refresh releases custody and settles only the original attempts', async () => {
  const f = await createCoverageFixture();
  const prefix = `birth-parking-${crypto.randomUUID().slice(0, 7)}-`;
  const index = discoveryIndexName(prefix, 1);
  const consumer = `test_${crypto.randomUUID().replaceAll('-', '')}`;
  const held = Promise.withResolvers<void>();
  const released = Promise.withResolvers<void>();
  const bulks: unknown[] = [];
  const parks: (string | undefined)[] = [];
  let refreshes = 0;
  let allocated = false;
  let changeCopiesAfterWinner = false;
  let observedWinner = false;
  let active: Promise<unknown> | undefined;
  const search: OpenSearch = {
    ...f.search,
    async request<T>(...args: Parameters<OpenSearch['request']>) {
      const [method, path, body] = args;
      if (method === 'POST' && path === `/${index}/_refresh` && ++refreshes === 1) {
        held.resolve();
        await released.promise;
      }
      const response = await f.search.request<T>(...args);
      if (
        changeCopiesAfterWinner &&
        method === 'POST' &&
        path === `/${index}/_search` &&
        (body as { version?: boolean } | undefined)?.version === true
      )
        observedWinner = true;
      if (changeCopiesAfterWinner && observedWinner && method === 'GET' && path === `/${index}`) {
        const current = response.body as Record<string, { settings: { index: { number_of_replicas: string } } }>;
        current[index]!.settings.index.number_of_replicas = '1';
      }
      return response;
    },
    async bulkRaw<T>(...args: Parameters<NonNullable<OpenSearch['bulkRaw']>>) {
      bulks.push(args[1]?.query?.refresh);
      return f.search.bulkRaw!<T>(...args);
    },
  };
  const copies = async () =>
    (
      await f.admin.query<{ id: string; route: number; position: string; attempt: string; settled: boolean }>(
        `SELECT source_id::text AS id,route,position::text,book_write_attempt::text AS attempt,settled
     FROM search.discovery_copy WHERE prefix=$1 ORDER BY source_id`,
        [prefix],
      )
    ).rows;
  try {
    const registry = await nativeDiscoveryRegistry(f.pool, f.routeKey, f.source);
    await allocateDiscovery(f.pool, prefix, registry);
    const [target] = await discoveryGenerations(f.pool, prefix);
    if (!target) throw new Error('Missing discovery generation');
    await createDiscoveryIndex(f.search, prefix, 1, target.incarnation);
    allocated = true;
    await f.search.request('PUT', `/${index}/_settings`, {
      index: { number_of_replicas: 0, auto_expand_replicas: false },
    });
    target.uuid = await discoveryIndexUuid(f.search, index);
    await f.pool.query("UPDATE search.discovery_generation SET index_uuid=$2,state='active' WHERE prefix=$1", [
      prefix,
      target.uuid,
    ]);
    const projection = createDiscoveryProjection({ pool: f.pool, search, registry, listing: f.listing, target });
    const first = crypto.randomUUID();
    const homeOf = (receipt: string) =>
      partitionOf(anchorRoute(f.routeKey, `${f.accountId}\nsubject.create\n${receipt}`));
    const home = homeOf(first);
    let second: string | undefined;
    for (let n = 0; n < 65_536 && !second; n++) {
      const receipt = `deferred-book-${first}-${n}`;
      if (homeOf(receipt) === home) second = receipt;
    }
    if (!second) throw new Error('Missing same-home receipt');
    await f.admin.query(
      `INSERT INTO core.consumer_checkpoint(partition_no,consumer,position,epoch)
       SELECT partition_no,$2,position,CASE WHEN position>0 THEN epoch END
       FROM core.partition WHERE partition_no=$1`,
      [home, consumer],
    );
    const checkpoint = async () =>
      (
        await f.admin.query<{ position: string }>(
          'SELECT position::text FROM core.consumer_checkpoint WHERE partition_no=$1 AND consumer=$2',
          [home, consumer],
        )
      ).rows[0]?.position;
    const before = await checkpoint();
    expect(before).toBeDefined();
    for (const receipt of [first, second])
      await f.post('/v1/subjects', { type: 'schema:Book', labels: { en: receipt } }, receipt);
    const relay = createDiscoveryIndexer(f.pool, projection, consumer);
    const run = () =>
      withRelayTransportParking(
        f.pool,
        async (send, phase) => {
          parks.push(phase);
          return send();
        },
        () => relay.run(home),
      );

    const original = run();
    active = original;
    await Promise.race([held.promise, original]);
    expect(parks).toContain('visibility');
    expect(bulks).toEqual(['false']);
    const pending = await copies();
    expect(pending).toHaveLength(2);
    expect(pending.every(({ attempt, settled }) => attempt && !settled)).toBe(true);
    expect(await checkpoint()).toBe(before);
    await withDiscoveryTarget(f.pool, f.search, target, async (client) => {
      const { id, route, position, attempt } = pending[0]!;
      const retry = await retainDiscoveryCopyIntent(client, { id, route, kind: 'schema:Book' }, target, {
        position: BigInt(position),
        revision: 0n,
        deleted: false,
        repair: true,
      });
      expect(retry?.retained).toBe(true);
      expect(retry?.bookWriteAttempt).not.toBe(attempt);
    });
    released.resolve();
    await expect(original).rejects.toThrow('Discovery Book copy changed before settlement');
    expect((await copies()).every(({ settled }) => !settled)).toBe(true);
    expect(await checkpoint()).toBe(before);

    changeCopiesAfterWinner = true;
    await expect(run()).rejects.toThrow('Discovery physical incarnation is no longer writable');
    expect(observedWinner).toBe(true);
    expect((await copies()).every(({ settled }) => !settled)).toBe(true);
    expect(await checkpoint()).toBe(before);
    changeCopiesAfterWinner = false;

    expect((await run()).status).toBe('read');
    expect((await copies()).every(({ settled }) => settled)).toBe(true);
    expect(bulks).toEqual(['false', 'false', 'false']);
    expect(BigInt((await checkpoint())!)).toBeGreaterThan(BigInt(before!));
  } finally {
    released.resolve();
    await active?.catch(() => undefined);
    try {
      if (allocated) await f.search.request('DELETE', `/${index}`);
    } finally {
      await f.close();
    }
  }
}, 120_000);

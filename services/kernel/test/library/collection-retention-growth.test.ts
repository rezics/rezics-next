import { expect, test } from 'bun:test';
import {
  pageDueCollectionDeletions,
  purgeExpiredCollectionPage,
  type CollectionDeletionKey,
} from '../../src/library/collection-retention.ts';
import { newId, partitionOf, routeOf } from '../../src/route/route.ts';
import { checkGrowth, openGrowthDatabase } from '../support/growth.ts';
import { seedCollectionGrowthPopulation } from './support/collection-growth-population.ts';
import { createProfileEntryFixture } from './support/profile-entry-fixture.ts';

test('Collection due seek retains one selected episode while unrelated owner, Collection and history populations grow', async () => {
  let now = Date.now();
  const clock = () => new Date(now);
  const db = await openGrowthDatabase();
  const f = await createProfileEntryFixture({ pool: db.pool, clock });
  try {
    const owner = await f.identity(['subject:read', 'collection:create', 'collection:read', 'collection:delete']);
    expect((await f.send('steward', 'POST', '/v1/platform/exposure/collections:open')).status).toBe(200);
    const subjectId = await f.createSubject('game');
    const made = await f.send(owner.bearer, 'POST', '/v1/collections', {
      title: 'Fixed due target',
      visibility: 'private',
    });
    expect(made.status).toBe(201);
    const selected = (await made.json()).collection;
    expect(
      (
        await f.send(
          owner.bearer,
          'DELETE',
          `/v1/collections/${selected.id}?revision=${selected.revision}`,
          undefined,
          crypto.randomUUID(),
        )
      ).status,
    ).toBe(204);
    const retained = (
      await f.pool.query<{ purgeAfter: string; deletionId: string; revision: number }>(
        'SELECT purge_after::text AS "purgeAfter", deletion_id::text AS "deletionId", revision FROM library.collection WHERE route=$1 AND collection_id=$2',
        [routeOf(selected.id), selected.id],
      )
    ).rows[0]!;
    const key: CollectionDeletionKey = {
      ...retained,
      route: routeOf(selected.id)!,
      collectionId: selected.id,
      accountId: owner.actor.accountId,
    };
    now = Date.parse(key.purgeAfter);
    // Cleanup also probes empty custody and repair relations. Record their actual initial
    // cardinalities before measuring, including those that the seed never writes.
    await db.admin.query('ANALYZE');

    const report = await checkGrowth(db, {
      name: 'Collection due partition seek with a fixed selected deletion',
      scales: [1, 8, 64],
      bounds: { rows: 'constant', statements: 'constant', blocks: 'logarithmic' },
      seededRelations: [
        'library.collection',
        'library.collection_member',
        'access.account',
        'access.resource_initialization',
        'access.resource_role_grant',
        'access.resource_grant',
        'access.resource_denial',
        'access.organization_member',
        'access.membership_inverse',
      ],
      grow: (database, scale, previous) =>
        seedCollectionGrowthPopulation(database, scale, previous, owner.actor.accountId, subjectId),
      operation: async () => {
        const page = await pageDueCollectionDeletions(db.pool, {
          partition: partitionOf(key.route),
          cutoff: key.purgeAfter,
          after: null,
        });
        expect(page).toContainEqual(key);
        expect(page.length).toBeLessThanOrEqual(8);
        expect(Buffer.byteLength(JSON.stringify(page))).toBeLessThanOrEqual(4096);
      },
    });
    expect(report.samples).toHaveLength(3);

    async function createExpired(count: number): Promise<CollectionDeletionKey> {
      await f.refresh(owner);
      const created = await f.send(owner.bearer, 'POST', '/v1/collections', {
        title: `Selected cleanup ${count}`,
        visibility: 'private',
      });
      expect(created.status).toBe(201);
      const collection = (await created.json()).collection;
      const route = routeOf(collection.id)!;
      const memberIds = Array.from({ length: count }, () => newId(route));
      await f.pool.query(
        `WITH owner AS (
           UPDATE library.collection
           SET member_count=$3::integer, revision=revision+$3::integer,
               source_generation=source_generation+$3::integer
           WHERE route=$1::integer AND collection_id=$2::uuid AND state='active'
           RETURNING route, collection_id
         )
         INSERT INTO library.collection_member
           (route, collection_id, member_id, subject_id, ordinal_key, transaction_id, added_at)
         SELECT owner.route, owner.collection_id, member.id, $5::uuid,
                lpad(to_hex(member.ordinal - 1), 8, '0'), member.id, $6::timestamptz
         FROM owner CROSS JOIN unnest($4::uuid[]) WITH ORDINALITY AS member(id, ordinal)
         ORDER BY member.ordinal`,
        [route, collection.id, count, memberIds, subjectId, clock().toISOString()],
      );
      const deleted = await f.send(
        owner.bearer,
        'DELETE',
        `/v1/collections/${collection.id}?revision=${collection.revision + count}`,
        undefined,
        crypto.randomUUID(),
      );
      expect(deleted.status).toBe(204);
      const retained = (
        await f.pool.query<{ purgeAfter: string; deletionId: string; revision: number }>(
          'SELECT purge_after::text AS "purgeAfter", deletion_id::text AS "deletionId", revision FROM library.collection WHERE route=$1 AND collection_id=$2',
          [route, collection.id],
        )
      ).rows[0]!;
      const selectedKey = {
        ...retained,
        route,
        collectionId: collection.id,
        accountId: owner.actor.accountId,
      } satisfies CollectionDeletionKey;
      now = Date.parse(selectedKey.purgeAfter);
      return selectedKey;
    }

    async function drain(key: CollectionDeletionKey): Promise<{ pages: number; removed: number }> {
      let pages = 0;
      let removed = 0;
      for (;;) {
        const result = await purgeExpiredCollectionPage({ pool: f.pool, clock }, key);
        pages += 1;
        removed += result.removed;
        if (result.status === 'purged') return { pages, removed };
        expect(result.status).toBe('progress');
      }
    }

    let activeKey!: CollectionDeletionKey;
    async function fenceGenerations(key: CollectionDeletionKey) {
      const result = await db.admin.query<{ generation: string }>(
        `SELECT generation::text FROM library.native_source_fence
         WHERE route=$1 AND ((kind='account' AND owner_id=$2) OR (kind='collection' AND owner_id=$3))
         ORDER BY kind`,
        [key.route, key.accountId, key.collectionId],
      );
      expect(result.rows).toHaveLength(2);
      return result.rows.map((row) => BigInt(row.generation));
    }
    let beforeDelete: bigint[] = [];
    const perPage = await checkGrowth(db, {
      name: 'Collection retention page with independently growing selected children',
      warmupSettlementOnly: true,
      scales: [1, 8, 64],
      repetitions: 1,
      bounds: { rows: 'constant', statements: 'constant', blocks: 'logarithmic' },
      seededRelations: ['library.collection', 'library.collection_member'],
      grow: async () => {},
      prepare: async (_database, scale) => {
        activeKey = await createExpired(scale * 64);
        beforeDelete = await fenceGenerations(activeKey);
      },
      warmup: async (_database, scale) => {
        const target = await createExpired(scale * 64);
        await drain(target);
      },
      operation: async () => {
        const result = await purgeExpiredCollectionPage({ pool: f.pool, clock }, activeKey);
        expect(result).toEqual({ status: 'progress', removed: 64 });
        return result;
      },
      verify: async (_database, scale, _repetition, result) => {
        expect(result).toEqual({ status: 'progress', removed: 64 });
        expect(await fenceGenerations(activeKey)).toEqual(beforeDelete.map((generation) => generation + 64n));
        // The measured call already purged one member page. The remaining work includes
        // the private Collection's retained bookkeeping child and the head itself.
        expect(await drain(activeKey)).toEqual({ pages: scale + 1, removed: (scale - 1) * 64 + 2 });
      },
    });
    expect(perPage.samples).toHaveLength(3);

    // Structure history keeps the latest 1,000 changes per Collection. Before that
    // cap both populations grow. Beyond it only member count grows. Exercise the
    // real transition and measure the linear work independently on each side.
    for (const { history, memberCount } of [
      { history: 'growing', memberCount: (scale: number) => 64 * scale - 32 },
      { history: 'capped', memberCount: (scale: number) => 1024 + 192 * scale },
    ]) {
      const total = await checkGrowth(db, {
        name: `Collection retention total child progress with ${history} structure history`,
        captureMode: 'cost-folded',
        warmupSettlementOnly: true,
        scales: [1, 4, 16],
        repetitions: 1,
        bounds: { rows: 'linear', statements: 'linear', blocks: 'linear' },
        seededRelations: ['library.collection', 'library.collection_member'],
        grow: async () => {},
        prepare: async (_database, scale) => {
          activeKey = await createExpired(memberCount(scale));
          const retained = await db.admin.query(
            'SELECT count(*)::integer AS rows FROM library.collection_structure_history WHERE route=$1 AND collection_id=$2',
            [activeKey.route, activeKey.collectionId],
          );
          expect(retained.rows[0].rows).toBe(Math.min(1000, memberCount(scale)));
        },
        warmup: async (_database, scale) => {
          const target = await createExpired(memberCount(scale));
          await drain(target);
        },
        operation: async (_database, scale) => {
          const progress = await drain(activeKey);
          expect(progress).toEqual({ pages: Math.ceil(memberCount(scale) / 64) + 2, removed: memberCount(scale) + 2 });
          return progress;
        },
        verify: async (_database, scale, _repetition, result) => {
          expect(result).toEqual({ pages: Math.ceil(memberCount(scale) / 64) + 2, removed: memberCount(scale) + 2 });
        },
      });
      expect(total.samples).toHaveLength(3);
    }

    let target = key;
    for (;;) {
      const result = await purgeExpiredCollectionPage({ pool: f.pool, clock }, target);
      if (result.status === 'purged') break;
      expect(result.status).toBe('progress');
    }
  } finally {
    await f.close();
    await db.close();
  }
}, 3600000);

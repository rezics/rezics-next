import { expect, test } from 'bun:test';
import {
  pageDueCollectionDeletions,
  purgeExpiredCollectionPage,
  type CollectionDeletionKey,
} from '../../src/library/collection-retention.ts';
import { newId, partitionOf, routeOf } from '../../src/route/route.ts';
import { checkGrowth, openGrowthDatabase, type GrowthDatabase } from '../support/growth.ts';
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
    const pageSize = 64;
    const scales = [1, 8, 64] as const;
    const key = await createExpired(0);

    const report = await checkGrowth(db, {
      name: 'Collection due partition seek with a fixed selected deletion',
      scales,
      bounds: { rows: 'constant', statements: 'constant', blocks: 'logarithmic' },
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

    async function seedMembers(route: number, collectionId: string, count: number) {
      const occurrences = Array.from({ length: count }, (_, index) => {
        const memberId = newId(route);
        return {
          member_id: memberId,
          subject_id: subjectId,
          ordinal_key: index.toString(16).padStart(8, '0'),
          transaction_id: memberId,
          added_at: clock().toISOString(),
        };
      });
      const inserted = await f.pool.query(
        `WITH owner AS (
           UPDATE library.collection
           SET member_count=$3::integer, revision=revision+$3::integer,
               source_generation=source_generation+$3::integer
           WHERE route=$1::integer AND collection_id=$2::uuid AND state='active'
           RETURNING route, collection_id
         ), occurrences AS (
           SELECT * FROM jsonb_to_recordset($4::jsonb) AS item(
             member_id uuid, subject_id uuid, ordinal_key text, transaction_id uuid, added_at timestamptz
           )
         )
         INSERT INTO library.collection_member
           (target_family, route, collection_id, member_id, target_id, ordinal_key, transaction_id, added_at)
         SELECT 'subject', owner.route, owner.collection_id, occurrences.member_id, occurrences.subject_id,
                occurrences.ordinal_key, occurrences.transaction_id, occurrences.added_at
         FROM owner CROSS JOIN occurrences ORDER BY occurrences.ordinal_key`,
        [route, collectionId, count, JSON.stringify(occurrences)],
      );
      expect(inserted.rowCount).toBe(count);
    }

    async function createExpired(memberPages: number): Promise<CollectionDeletionKey> {
      const count = memberPages * pageSize;
      const created = await f.send(owner.bearer, 'POST', '/v1/collections', {
        title: `Selected cleanup ${count}`,
        visibility: 'private',
      });
      expect(created.status).toBe(201);
      const collection = (await created.json()).collection;
      const route = routeOf(collection.id)!;
      if (count) await seedMembers(route, collection.id, count);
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
      expect(retained.revision).toBe(collection.revision + count + 1);
      expect(deleted.headers.get('Library-Collection-Deletion-Id')).toBe(retained.deletionId);
      expect(deleted.headers.get('Library-Collection-Deletion-Revision')).toBe(String(retained.revision));
      const selectedKey = {
        ...retained,
        route,
        collectionId: collection.id,
        accountId: owner.actor.accountId,
      } satisfies CollectionDeletionKey;
      now = Date.parse(selectedKey.purgeAfter);
      return selectedKey;
    }

    const purge = (target: CollectionDeletionKey) => purgeExpiredCollectionPage({ pool: f.pool, clock }, target);
    async function drain(target: CollectionDeletionKey, memberPages: number) {
      for (let page = 0; page < memberPages; page++)
        expect(await purge(target)).toEqual({ status: 'progress', removed: pageSize });
      // Even a never-edited, empty Collection has one metadata history state before its head.
      expect(await purge(target)).toEqual({ status: 'progress', removed: 1 });
      expect(await purge(target)).toEqual({ status: 'purged', removed: 1 });
    }

    let activeKey!: CollectionDeletionKey;
    let remainingPages: number | undefined;
    // The first page commits even on a cold-backend discard. Drain its remaining children outside capture.
    async function finishPartial() {
      if (remainingPages === undefined) return;
      await drain(activeKey, remainingPages);
      remainingPages = undefined;
    }
    const selected = {
      scales,
      repetitions: 1,
      grow: finishPartial,
      prepare: async (_database: GrowthDatabase, scale: number) => {
        await finishPartial();
        activeKey = await createExpired(scale);
      },
      warmup: async (_database: GrowthDatabase, scale: number) => {
        await f.refresh(owner);
        await drain(await createExpired(scale), scale);
      },
    };
    const perPage = await checkGrowth(db, {
      ...selected,
      name: 'Collection retention page with independently growing selected children',
      bounds: { rows: 'constant', statements: 'constant', blocks: 'logarithmic' },
      operation: async (_database, scale) => {
        expect(await purge(activeKey)).toEqual({ status: 'progress', removed: pageSize });
        remainingPages = scale - 1;
      },
    });
    await finishPartial();
    expect(perPage.samples).toHaveLength(3);

    const total = await checkGrowth(db, {
      ...selected,
      name: 'Collection retention total child progress is change-proportional',
      bounds: { rows: 'linear', statements: 'linear', blocks: 'linear' },
      operation: (_database, scale) => drain(activeKey, scale),
    });
    expect(total.samples).toHaveLength(3);

    await drain(key, 0);
  } finally {
    await f.close();
    await db.close();
  }
}, 3600000);

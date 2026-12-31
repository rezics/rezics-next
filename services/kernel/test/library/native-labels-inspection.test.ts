import { expect, test } from 'bun:test';
import { newId } from '../../src/route/route.ts';
import { createLibraryDriver } from './support/outcome-driver.ts';
import { inspectNativeLabelCollections } from './support/native-labels-inspection.ts';
import { json, write, type NativeConformanceWorld } from './support/native-conformance.ts';

async function createPublicCollection(world: NativeConformanceWorld, persona: 'owner' | 'other') {
  const { collection } = await json<{ collection: { id: string } }>(
    await write(world, persona, 'POST', '/v1/collections', { title: `Inspection ${persona}`, visibility: 'private' }),
    201,
  );
  const path = `/v1/collections/${collection.id}`;
  const { collection: current } = await json<{ collection: { revision: number } }>(
    await world.native.request(persona, { method: 'GET', path }),
  );
  await json(await write(world, persona, 'PATCH', path, { revision: current.revision, visibility: 'public' }));
  return collection.id;
}

test('native Collection inspection distinguishes empty and populated owner observations', async () => {
  const world = await createLibraryDriver();
  try {
    const { owner, other } = world.accounts;
    const empty = await inspectNativeLabelCollections(world, owner, [newId(owner.route)]);
    const ownerId = await createPublicCollection(world, 'owner');
    const otherId = await createPublicCollection(world, 'other');
    await world.settle();
    // A relay checkpoint can precede native application.
    async function completed(account: typeof owner, ids: string[]) {
      const deadline = Date.now() + 15_000;
      for (;;) {
        const current = await inspectNativeLabelCollections(world, account, ids);
        if (
          current.collectionWork.some(
            (work) => work.kind === 'library_collection_listing' && work.state === 'completed',
          )
        )
          return current;
        if (Date.now() >= deadline) throw new Error('Native listing did not settle');
        await Bun.sleep(25);
      }
    }
    const foreign = await completed(other, [otherId]);
    const owned = await completed(owner, [ownerId, otherId]);

    expect(empty).toEqual({ collections: [], collectionGrants: [], collectionOutbox: [], collectionWork: [] });
    expect(foreign.collections.map((row) => row.collectionId)).toEqual([otherId]);
    expect(foreign.collectionGrants.some((row) => row.collectionId === otherId)).toBe(true);
    expect(foreign.collectionOutbox.some((row) => row.subject === otherId)).toBe(true);
    expect(foreign.collectionWork.some((row) => row.collectionId === otherId)).toBe(true);
    expect(owned.collections.map((row) => row.collectionId)).toEqual([ownerId]);
    expect(owned.collectionGrants.some((row) => row.collectionId === ownerId && row.accountId === owner.id)).toBe(true);
    expect(owned.collectionGrants.map((row) => row.collectionId)).toEqual([ownerId]);
    expect(owned.collectionOutbox.map((row) => row.subject)).toContain(ownerId);
    expect(owned.collectionOutbox.map((row) => row.subject)).not.toContain(otherId);
    expect(owned.collectionWork).toContainEqual({
      collectionId: ownerId,
      kind: 'library_collection_listing',
      state: 'completed',
    });
    expect(owned.collectionWork.map((row) => row.collectionId)).not.toContain(otherId);

    const actualWork = (
      await world.native.reader.query<{ collectionId: string; kind: string; state: string }>(
        `SELECT event.data->>'collectionId' AS "collectionId", r.consumer AS kind, r.state
             FROM core.outbox AS event
             JOIN core.history_event_consumer r USING (partition_no,position,event_seq)
            WHERE event.partition_no=$1 AND event.subject=$2
              AND event.type='com.rezics.library.collection.listing.changed.v1'
              AND r.consumer='library_collection_listing' AND r.state='completed' AND r.coordinate_only
              AND NOT EXISTS (SELECT 1 FROM library.native_projection j
                WHERE (j.partition_no,j.consumer,j.position,j.event_seq)=(r.partition_no,r.consumer,r.position,r.event_seq))
              AND NOT EXISTS (SELECT 1 FROM dbos.workflow_status w WHERE w.workflow_uuid IN (r.workflow_id,event.id::text))
            ORDER BY event.position, event.event_seq LIMIT 1`,
        [owner.partition, ownerId],
      )
    ).rows[0];
    expect(actualWork).toBeDefined();
    expect<unknown>(owned.collectionWork).toContainEqual(actualWork);
  } finally {
    await world.close();
  }
}, 120_000);

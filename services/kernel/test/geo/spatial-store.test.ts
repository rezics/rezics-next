import { afterAll, expect, test } from 'bun:test';
import { randomUUID } from 'node:crypto';
import { Pool } from 'pg';
import {
  SPATIAL_BINDING_LIMIT,
  type SpatialAnchor,
  type SpatialBinding,
  type SpatialFrame,
  type SpatialSource,
} from '../../src/geo/spatial-contract.ts';
import { validateSpatialFrameDefinition, validateSpatialSelector } from '../../src/geo/spatial-geometry.ts';
import { createSpatialStore, type SpatialStore } from '../../src/geo/spatial-store.ts';

if (!process.env.DATABASE_URL) throw new Error('DATABASE_URL must name the migrated test database');
const pool = new Pool({ connectionString: process.env.DATABASE_URL });
const store = createSpatialStore(pool);
afterAll(() => pool.end());

function makeFrame(): SpatialFrame {
  return {
    id: randomUUID(),
    versionId: randomUUID(),
    scope: { kind: 'private', accountId: randomUUID() },
    definition: validateSpatialFrameDefinition({
      kind: 'earth',
      label: 'Earth',
      crs: 'OGC:CRS84',
      dimensions: 2,
      unit: 'degree',
    }),
  };
}

function makeAnchor(frame: SpatialFrame): SpatialAnchor {
  return {
    id: randomUUID(),
    versionId: randomUUID(),
    frame: { id: frame.id, versionId: frame.versionId },
    selector: validateSpatialSelector(frame.definition, {
      geometry: { type: 'Point', coordinates: [121.5645, 25.033] },
      uncertainty: null,
    }),
  };
}

function makeSource(): SpatialSource {
  return { kind: 'post', threadId: randomUUID(), postId: randomUUID(), revisionId: randomUUID() };
}

function makeBinding(anchor: SpatialAnchor, source = makeSource()): SpatialBinding {
  return {
    id: randomUUID(),
    versionId: randomUUID(),
    anchor: { id: anchor.id, versionId: anchor.versionId },
    source,
  };
}

async function addFrameAndAnchor() {
  const frame = makeFrame();
  const anchor = makeAnchor(frame);
  expect(await store.appendFrame(frame, null)).toBe(true);
  expect(await store.appendAnchor(anchor, null)).toBe(true);
  return { frame, anchor };
}

async function serializableWrite<T>(work: (tx: SpatialStore) => Promise<T>): Promise<T> {
  const client = await pool.connect();
  try {
    for (let attempt = 0; ; attempt++) {
      await client.query('BEGIN ISOLATION LEVEL SERIALIZABLE');
      try {
        const result = await work(createSpatialStore(client));
        await client.query('COMMIT');
        return result;
      } catch (error) {
        await client.query('ROLLBACK');
        if (attempt >= 2 || !(error instanceof Error && 'code' in error && error.code === '40001')) {
          throw error;
        }
      }
    }
  } finally {
    client.release();
  }
}

test('current versions never rewrite exact frame, anchor, or source pins', async () => {
  const { frame, anchor } = await addFrameAndAnchor();
  const nextFrame = { ...frame, versionId: randomUUID() };
  const nextAnchor = {
    ...anchor,
    versionId: randomUUID(),
    frame: { id: nextFrame.id, versionId: nextFrame.versionId },
  };
  const binding = makeBinding(anchor);
  const nextBinding = {
    ...binding,
    versionId: randomUUID(),
    anchor: { id: nextAnchor.id, versionId: nextAnchor.versionId },
    source: { ...binding.source, revisionId: randomUUID() },
  };
  expect(await store.appendBinding(binding, null)).toBe('written');
  expect(await store.appendFrame(nextFrame, frame.versionId)).toBe(true);
  expect(await store.appendAnchor(nextAnchor, anchor.versionId)).toBe(true);
  expect(await store.appendBinding(nextBinding, binding.versionId)).toBe('written');
  expect(await store.appendAnchor({ ...anchor, versionId: randomUUID() }, anchor.versionId)).toBe(false);
  expect(
    await store.appendAnchor(
      { ...nextAnchor, frame: { id: randomUUID(), versionId: frame.versionId } },
      nextAnchor.versionId,
    ),
  ).toBe(false);
  expect(await store.readFrame(frame.id, frame.versionId)).toEqual(frame);
  expect(await store.readAnchor(anchor.id, anchor.versionId)).toEqual(anchor);
  expect(await store.readBinding(binding.id, binding.versionId)).toEqual(binding);
  expect(await store.readBinding(binding.id)).toEqual(nextBinding);
  expect(await store.listBindings({ frameId: frame.id }, null, 2)).toEqual([nextBinding]);
  expect(await store.deleteFrame(frame.id, frame.versionId)).toBe(false);
  expect(await store.deleteFrame(frame.id, nextFrame.versionId)).toBe(true);
  expect(await store.readFrame(frame.id, frame.versionId)).toBeNull();
  expect(await store.readAnchor(anchor.id, anchor.versionId)).toBeNull();
  expect(await store.readBinding(binding.id, binding.versionId)).toBeNull();
  expect(await store.readScope('binding', binding.id)).toEqual(frame.scope);
  expect(await store.listBindings({ source: binding.source }, null, 2)).toEqual([]);
});

test('concurrent writes respect both live capacities and tombstones release them', async () => {
  const { frame, anchor } = await addFrameAndAnchor();
  const other = await addFrameAndAnchor();
  const source = makeSource();
  const bindings = Array.from({ length: SPATIAL_BINDING_LIMIT - 1 }, () => makeBinding(anchor, source));
  for (const binding of bindings) {
    expect(await store.appendBinding(binding, null)).toBe('written');
  }
  const lastBindings = [makeBinding(anchor, source), makeBinding(anchor, source)];
  const results = await Promise.all(
    lastBindings.map((binding) => serializableWrite((tx) => tx.appendBinding(binding, null))),
  );
  expect([...results].sort()).toEqual(['capacity', 'written']);
  expect(await store.appendBinding(makeBinding(anchor), null)).toBe('capacity');
  expect(await store.appendBinding(makeBinding(other.anchor, source), null)).toBe('capacity');
  const page = await store.listBindings({ frameId: frame.id }, null, 2);
  const next = await store.listBindings({ source }, page[1]!.id, SPATIAL_BINDING_LIMIT);
  expect(page).toHaveLength(2);
  expect(next).toHaveLength(SPATIAL_BINDING_LIMIT - 2);
  expect([...page, ...next].map(({ id }) => id)).toEqual(
    [...bindings, lastBindings[results.indexOf('written')]!].map(({ id }) => id).sort(),
  );
  expect(await store.deleteBinding(bindings[0]!.id, bindings[0]!.versionId)).toBe(true);
  const retained = makeBinding(other.anchor, source);
  expect(await store.appendBinding(retained, null)).toBe('written');
  expect(await store.deleteAnchor(anchor.id, anchor.versionId)).toBe(true);
  expect(await store.listBindings({ frameId: frame.id }, null, SPATIAL_BINDING_LIMIT)).toEqual([]);
  expect(await store.listBindings({ source }, null, SPATIAL_BINDING_LIMIT)).toEqual([retained]);
  expect(await store.appendBinding(makeBinding(other.anchor, source), null)).toBe('written');
});

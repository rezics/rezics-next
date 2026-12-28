import { expect, test } from 'bun:test';
import {
  builtinCollectionId,
  discoverBuiltinKeys,
  type BuiltinCollectionKey,
} from '../../src/library/builtin-identity.ts';
import { routeOf } from '../../src/route/route.ts';
const owner = '00000000-0000-7000-8000-6c6400000001';
const other = '00000000-0000-7000-8000-6c6500000001';
test('logical builtin IDs stay fixed across storage and metadata revisions and stay on the owner route', () => {
  const key = Object.freeze({ kind: 'state', profileId: 'game', stateSetId: 'reading', stateId: 'completed' } as const);
  expect(builtinCollectionId(owner, { kind: 'everything' })).toBe('37b2b4fb-085c-8848-a6eb-6c640aae9b53');
  const before = builtinCollectionId(owner, key);
  expect(before).toBe('9ff34aed-247e-85bd-acc3-6c640b6d67ea');
  expect(builtinCollectionId(owner, structuredClone(key))).toBe(before);
  for (const input of [
    { ...key, profileId: 'recipe' },
    { ...key, stateSetId: 'listening' },
    { ...key, stateId: 'planned' },
    { kind: 'everything' } as const,
  ])
    expect(builtinCollectionId(owner, input)).not.toBe(before);
  expect(builtinCollectionId(other, key)).not.toBe(before);
  expect(routeOf(before)).toBe(0x6c64);
  expect(routeOf(builtinCollectionId(other, key))).toBe(0x6c65);
  expect(key).toEqual({ kind: 'state', profileId: 'game', stateSetId: 'reading', stateId: 'completed' });
  for (const bad of ['', 'bad\n', 'é', 'A', 'x'.repeat(65)]) {
    expect(() => builtinCollectionId(owner, { ...key, stateId: bad })).toThrow();
    expect(() => builtinCollectionId(owner, { ...key, profileId: bad })).toThrow();
    expect(() => builtinCollectionId(owner, { ...key, stateSetId: bad })).toThrow();
  }
  for (const bad of ['', '00000000-0000-4000-8000-6c6400000001', owner.toUpperCase()])
    expect(() => builtinCollectionId(bad, key)).toThrow();
  expect(() => builtinCollectionId(owner, { kind: 'query' } as unknown as BuiltinCollectionKey)).toThrow();
});

test('owner navigation resolves both primary sources before the entire ordered state range', async () => {
  const states = Array.from({ length: 256 }, (_, i) => {
    const key = { kind: 'state' as const, profileId: `profile${i}`, stateSetId: 'reading', stateId: 'done' };
    return { key, id: builtinCollectionId(owner, key) };
  }).sort((a, b) => a.id.localeCompare(b.id));
  const probes: [string | null, number][] = [];
  async function page(after: string | null, size: number) {
    const keys = await discoverBuiltinKeys(owner, after, size, async (cursor, limit) => {
      probes.push([cursor, limit]);
      return states
        .filter(({ id }) => cursor === null || id > cursor)
        .slice(0, limit)
        .map(({ key }) => key);
    });
    return keys.map((key) => builtinCollectionId(owner, key));
  }
  const everything = builtinCollectionId(owner, { kind: 'everything' });
  const liked = builtinCollectionId(owner, { kind: 'liked' });
  expect(await page(null, 1)).toEqual([everything]);
  expect(await page(everything, 1)).toEqual([liked]);
  expect(probes).toHaveLength(0);
  const first = await page(null, 100);
  const second = await page(first.at(-1)!, 100);
  const last = await page(second.at(-1)!, 100);
  expect([...first, ...second, ...last]).toEqual([everything, liked, ...states.map(({ id }) => id)]);
  expect(probes).toEqual([
    [null, 98],
    [states[97]!.id, 100],
    [states[197]!.id, 100],
  ]);
  expect(await page(liked, 1)).toEqual([states[0]!.id]);
});

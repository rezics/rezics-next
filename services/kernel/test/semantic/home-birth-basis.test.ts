import { expect, test } from 'bun:test';
import type { Pool, PoolClient } from 'pg';
import { createIdentityBasisObserver } from '../../src/semantic/identity-adapters/home-birth-basis.ts';

const bytes = (number: number) => Buffer.alloc(32, number);
const rows = (snapshot: string, lineage: Buffer, homes: [number, string][], full_read = false) => ({
  rows: [{ snapshot, lineage, history: bytes(1), basis: bytes(2), full_read, homes }],
});
const whole = (changes: Record<number, string> = {}): [number, string][] =>
  Array.from({ length: 4096 }, (_, home) => [home, changes[home] ?? '0']);

test('overlapping observations hash their own native bases and keep the winning retained vector', async () => {
  const pool = {} as Pool;
  const observe = createIdentityBasisObserver();
  const lineage = bytes(3);
  const from = (result: ReturnType<typeof rows>) => ({ query: async () => result }) as unknown as PoolClient;
  await observe(pool, from(rows('first', lineage, whole(), true)));

  const older = Promise.withResolvers<ReturnType<typeof rows>>();
  const pending = observe(pool, {
    async query(input: { values: [string, Buffer] }) {
      expect(input.values.slice(0, 2)).toEqual(['first', lineage]);
      return older.promise;
    },
  } as unknown as PoolClient);
  const newest = await observe(
    pool,
    from(
      rows('newest', lineage, [
        [87, '1'],
        [151, '1'],
      ]),
    ),
  );
  older.resolve(rows('older', lineage, [[87, '1']]));
  const late = await pending;

  const expected = await createIdentityBasisObserver()(pool, from(rows('older', lineage, whole({ 87: '1' }), true)));
  expect(late).toEqual(expected);
  expect(late?.basis).not.toBe(newest?.basis);
  expect(late?.structural).toBe(newest?.structural);
  const next = await observe(pool, {
    async query(input: { values: [string, Buffer] }) {
      expect(input.values.slice(0, 2)).toEqual(['newest', lineage]);
      return rows('next', lineage, []);
    },
  } as unknown as PoolClient);
  expect(next).toEqual(newest);

  const restored = await observe(pool, from(rows('restore', bytes(4), whole({ 87: '1', 151: '1' }), true)));
  expect(restored?.basis).not.toBe(newest?.basis);
  expect(restored?.structural).not.toBe(newest?.structural);
});

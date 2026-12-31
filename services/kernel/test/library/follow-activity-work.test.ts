import { expect, test } from 'bun:test';
import { FollowCountUnavailableError } from '../../src/library/contract/index.ts';
import { startFollowActivityBackfill } from '../../src/library/follow-activity-work.ts';

const edge = { accountId: 'reader', target: { type: 'realm', id: 'reason' } } as const;

test('each successful backfill turn advances one page and a failed turn retains the same position', async () => {
  let openings = 0;
  const examined: number[] = [];
  const advance = startFollowActivityBackfill(
    async () => {
      openings++;
      return edge;
    },
    async (input) => {
      expect(input.target).toEqual(edge.target);
      expect(input.cursor).toBe(input.examined ? `page-${input.examined}` : undefined);
      examined.push(input.examined);
      if (examined.length === 2) throw new FollowCountUnavailableError();
      const next = input.examined + 128;
      return { cursor: `page-${next}`, examined: next };
    },
  );
  expect(await advance()).toBe(true);
  expect(examined).toEqual([0]);
  await expect(advance()).rejects.toBeInstanceOf(FollowCountUnavailableError);
  for (let index = 1; index < 16; index++) expect(await advance()).toBe(index < 15);
  expect(examined).toEqual([0, 128, ...Array.from({ length: 15 }, (_, i) => (i + 1) * 128)]);
  expect(openings).toBe(1);
  expect(await advance()).toBe(false);
  expect(examined).toHaveLength(17);
});

test('a replacement worker reopens the original and a withdrawn follow stops inventory immediately', async () => {
  const examined: number[] = [];
  let live = true;
  const start = () =>
    startFollowActivityBackfill(
      async () => (live ? edge : null),
      async ({ examined: position }) => {
        examined.push(position);
        return position === 0 ? { cursor: 'next', examined: 128 } : null;
      },
    );
  const interrupted = start();
  expect(await interrupted()).toBe(true);
  const resumed = start();
  expect(await resumed()).toBe(true);
  expect(await resumed()).toBe(false);
  live = false;
  const withdrawn = start();
  expect(await withdrawn()).toBe(false);
  expect(examined).toEqual([0, 0, 128]);
});

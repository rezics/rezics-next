import { expect, test } from 'bun:test';
import { newId } from '../../src/route/route.ts';
import { readBookOrder } from '../../src/search/book-orders.ts';
import { prepareZoneBookPopulation } from '../../src/zones/book-orders.ts';
import type { ZoneMembership } from '../../src/zones/membership.ts';
import type { ZonePagePosition } from '../../src/zones/page-work.ts';
import { revalidateZoneUnion } from '../../src/zones/union.ts';

const [a, b, c, d] = [1, 2, 3, 4].map((n) => newId(n)).sort() as [string, string, string, string];
const key = 'bookFeed:works';
const remaining = () => 256;

function membership(sources: string[][], denied: Set<string>, basis = 'first'): ZoneMembership {
  return {
    order: 'id',
    basis,
    prefixAvailable: () => true,
    streams: sources.map((ids, source) => ({
      basis,
      async member(id) {
        return { value: ids.includes(id) && !denied.has(id), source };
      },
      async prefix(after, quota) {
        const pending = ids.filter((id) => !after || id > String(after[0]));
        const rows = pending.slice(0, quota).map((id) => ({ id, key: [id] as const, source }));
        return { rows, exhausted: pending.length <= quota, covered: rows.at(-1)?.key ?? null };
      },
    })),
    async contains(id) {
      const source = sources.findIndex((ids) => ids.includes(id));
      return { value: source >= 0 && !denied.has(id), source };
    },
  };
}

test('Book order preparation merges overlapping sources and ranks beyond the first display window', async () => {
  const denied = new Set([b]);
  const union = membership(
    [
      [a, b, d],
      [a, c],
    ],
    denied,
  );
  const position: ZonePagePosition = { reads: {} };
  const advance = () => prepareZoneBookPopulation(union, position, key, 1, 4, remaining);
  expect(await advance()).toBeNull();
  expect(position.reads[key]?.rows.map(({ id }) => id)).toEqual([a]);
  expect(await advance()).toBeNull();
  const all = await advance();
  expect(all?.rows.map(({ id }) => id)).toEqual([a, c, d]);
  const ranked = await readBookOrder(
    { order: 'new', limit: 1, release: 'active', candidates: all!.rows, exhausted: all!.exhausted },
    {
      listing: async (work) => ({
        work,
        transactionId: work,
        listedAt: work === d ? '2026-12-01T00:00:00Z' : '2026-11-30T00:00:00Z',
      }),
    },
  );
  expect(ranked.entries.map(({ id }) => id)).toEqual([d]);
  expect(JSON.stringify(position)).not.toContain('listedAt');
  denied.add(a);
  expect(await revalidateZoneUnion(union, all!)).toBe(false);
});

test('Changed source observations discard retained locators and an over-capacity union cannot return a prefix', async () => {
  const position: ZonePagePosition = { reads: {} };
  const initial = membership([[a, b, c]], new Set());
  const changed = membership([[b, d]], new Set(), 'second');
  expect(await prepareZoneBookPopulation(initial, position, key, 1, 1, remaining)).toBeNull();
  await expect(prepareZoneBookPopulation(initial, position, key, 1, 1, remaining)).rejects.toMatchObject({
    code: 'unsupported_query',
  });
  const replacement = await prepareZoneBookPopulation(changed, position, key, 2, 2, remaining);
  expect(replacement?.rows.map(({ id }) => id)).toEqual([b, d]);
  expect(replacement?.basis).toBe('second');
});

test('A blocked required read cannot be returned as empty or claim retained progress', async () => {
  const initial = membership([[a]], new Set());
  const position: ZonePagePosition = { reads: {} };
  await expect(prepareZoneBookPopulation(initial, position, key, 1, 1, () => 0)).rejects.toMatchObject({
    code: 'semantic_not_ready',
  });
  expect(position.reads).toEqual({});
  const empty = await prepareZoneBookPopulation(membership([], new Set()), position, key, 1, 1, remaining);
  expect(empty).toMatchObject({ exhausted: true, rows: [] });
});

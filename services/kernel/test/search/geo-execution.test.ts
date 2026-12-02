import { expect, test } from 'bun:test';
import type { SearchGeoObservation } from '../../src/search/geo-contract.ts';
import {
  GEO_SEARCH_PREFIX_LIMIT,
  geoSearchAfter,
  matchSearchGeo,
  readGeoDistancePage,
  readGeoRankPage,
  readGeoSearchAfter,
  searchGeoCohort,
  type GeoDistanceProgress,
  type GeoPageProgress,
} from '../../src/search/geo-execution.ts';
import type { SearchSortValue } from '../../src/search/cursor.ts';
import { discoveryCandidateScanBound } from '../../src/search/service-request.ts';

const id = (ordinal: number) => `018f0000-0000-7000-8000-${ordinal.toString(16).padStart(12, '0')}`;

function population(count: number, readable: (ordinal: number) => boolean = () => true, basis = 'geo-source-v1') {
  const candidates = Array.from({ length: count }, (_, ordinal) => ({ subjectId: id(ordinal), after: `p:${ordinal}` }));
  const ids = new Map(candidates.map(({ subjectId }, ordinal) => [subjectId, ordinal]));
  const cursors = new Map(candidates.map(({ after }, ordinal) => [after, ordinal]));
  const rawReads: { after: string | null; requested: number; received: number }[] = [];
  const ownerReads: number[] = [];
  const matchReads: string[][] = [];
  const isReadable = (subjectId: string) => ids.has(subjectId) && readable(ids.get(subjectId)!);
  const geo: SearchGeoObservation = {
    basis,
    async prefix(after, limit) {
      if (after !== null && !cursors.has(after)) throw new Error('The caller did not retain an actual Geo position');
      const start = after === null ? 0 : cursors.get(after)! + 1;
      const rows = candidates.slice(start, start + limit);
      rawReads.push({ after, requested: limit, received: rows.length });
      return { candidates: rows, exhausted: start + rows.length >= count };
    },
    async match(input) {
      matchReads.push([...input]);
      return new Map(input.filter(isReadable).map((id) => [id, { versionId: id }]));
    },
    async current() {
      return true;
    },
  };
  return {
    geo,
    rawReads,
    ownerReads,
    matchReads,
    async readCandidates(input: readonly string[]) {
      ownerReads.push(input.length);
      // Hydration makes no promise about ordering. Search must retain the native Geo tuple order.
      return new Map(
        [...input]
          .reverse()
          .filter(isReadable)
          .map((subjectId) => [subjectId, subjectId]),
      );
    },
  };
}

test('distance results refill past current rejections and resume before an accepted lookahead', async () => {
  const f = population(11, (ordinal) => [5, 8, 9].includes(ordinal));
  const first = await readGeoDistancePage({ ...f, limit: 2 });
  expect(first).toEqual({ values: [id(5), id(8)], exhausted: false, after: ['p:8'] });
  expect(f.rawReads.map(({ after, received }) => [after, received])).toEqual([
    [null, 5],
    ['p:4', 5],
  ]);
  const second = await readGeoDistancePage({ ...f, limit: 2, after: first.after! });
  expect(second).toEqual({ values: [id(9)], exhausted: true, after: undefined });
  expect(f.rawReads.at(-1)).toMatchObject({ after: 'p:8' });
});

test('distance results do not leave a continuation past a proven terminal rejected tail', async () => {
  const f = population(4, (ordinal) => ordinal === 1 || ordinal === 2);
  expect(await readGeoDistancePage({ ...f, limit: 2 })).toEqual({
    values: [id(1), id(2)],
    exhausted: true,
    after: undefined,
  });
});

test('separate distance turns retain both accepted and all-withheld source progress', async () => {
  const f = population(31, (ordinal) => ordinal === 1 || ordinal === 28);
  let durable: GeoDistanceProgress | undefined;
  const raw = f.geo.prefix!;
  const geo: SearchGeoObservation = {
    ...f.geo,
    async prefix(after, limit) {
      const page = await raw(after, limit);
      if (!page.exhausted && Number(page.candidates.at(-1)?.after.slice(2)) < 24 && after !== null)
        return { candidates: [], exhausted: false, frontier: page.candidates.at(-1)!.after };
      return page;
    },
  };
  async function retry() {
    return readGeoDistancePage({
      geo,
      limit: 2,
      readCandidates: f.readCandidates,
      ...(durable ? { progress: structuredClone(durable) } : {}),
      async saveProgress(progress) {
        durable = structuredClone(progress);
      },
    });
  }
  for (let turn = 0; turn < 3; turn++) await expect(retry()).rejects.toMatchObject({ code: 'index_not_ready' });
  expect(durable?.ids).toEqual([id(1)]);
  expect(await retry()).toEqual({ values: [id(1), id(28)], exhausted: true, after: undefined });
  expect(new Set(f.rawReads.map(({ after }) => after)).size).toBe(f.rawReads.length);
});

test('sparse geographic filters keep the authoritative native ranked sequence across persisted turns', async () => {
  const ranks = Array.from({ length: 23 }, (_, ordinal) => ({
    subjectId: id(22 - ordinal),
    after: [100 - ordinal, id(22 - ordinal)] as const,
    value: [1, 16, 20].includes(ordinal) ? id(22 - ordinal) : undefined,
  }));
  const current = new Map(ranks.flatMap(({ subjectId, value }) => (value ? [[subjectId, value] as const] : [])));
  let durable: GeoPageProgress<readonly SearchSortValue[]> | undefined;
  const retry = (after?: readonly SearchSortValue[]) =>
    readGeoRankPage({
      limit: 2,
      ...(after ? { after } : {}),
      ...(durable ? { progress: structuredClone(durable) } : {}),
      async saveProgress(progress) {
        durable = structuredClone(progress);
      },
      async read(after, size) {
        const start = after ? ranks.findIndex(({ subjectId }) => subjectId === after[1]) + 1 : 0;
        return ranks.slice(start, start + size);
      },
      async readCandidates(ids) {
        return new Map(ids.flatMap((id) => (current.has(id) ? [[id, current.get(id)!] as const] : [])));
      },
    });
  for (let turn = 0; turn < 2; turn++) await expect(retry()).rejects.toMatchObject({ code: 'index_not_ready' });
  const page = await retry();
  expect(page).toEqual({ values: [id(21), id(6)], exhausted: false, after: ranks[16]!.after });
  durable = undefined;
  expect(await retry(page.after)).toEqual({ values: [id(2)], exhausted: true, after: undefined });
});

test('distance foreground prefix and disclosure work stay bounded across dense and sparse growth', async () => {
  const samples = [];
  for (const size of [128, 1024, 4096]) {
    const dense = population(size);
    const densePage = await readGeoDistancePage({ ...dense, limit: 20 });
    expect(densePage.values).toEqual(Array.from({ length: 20 }, (_, ordinal) => id(ordinal)));
    expect(densePage.exhausted).toBe(false);
    expect(dense.rawReads).toHaveLength(1);
    expect(dense.ownerReads).toEqual([41]);

    const sparse = population(size, (ordinal) => ordinal === size - 1);
    await expect(readGeoDistancePage({ ...sparse, limit: 1 })).rejects.toMatchObject({
      code: 'index_not_ready',
      headers: { 'retry-after': '1' },
    });
    expect(sparse.rawReads).toHaveLength(3);
    expect(sparse.ownerReads).toEqual([3, 3, 3]);
    for (const [limit, f] of [
      [20, dense],
      [1, sparse],
    ] as const) {
      const observed = f.rawReads.reduce((total, { received }) => total + received, 0);
      expect(f.rawReads.every(({ requested }) => requested <= GEO_SEARCH_PREFIX_LIMIT)).toBe(true);
      expect(observed).toBeLessThanOrEqual(discoveryCandidateScanBound(limit));
      expect(f.ownerReads.reduce((total, rows) => total + rows, 0)).toBe(observed);
    }
    samples.push({
      population: size,
      dense: { prefixCalls: dense.rawReads.length, ownerCandidates: dense.ownerReads[0] },
      sparse: { prefixCalls: sparse.rawReads.length, ownerCandidates: sparse.ownerReads.reduce((a, b) => a + b, 0) },
    });
  }
  console.info('Geo Search foreground prefix and owner-candidate work', JSON.stringify(samples));
});

test('a complete spatial cohort and exact bounded membership keep native rank separate', async () => {
  const small = population(100);
  expect(await searchGeoCohort(small.geo)).toEqual(Array.from({ length: 100 }, (_, ordinal) => id(ordinal)));
  const dense = population(4096, (ordinal) => ordinal % 3 === 0);
  expect(await searchGeoCohort(dense.geo)).toBeUndefined();
  expect(dense.rawReads).toEqual([{ after: null, requested: 100, received: 100 }]);

  const ranked = Array.from({ length: 205 }, (_, ordinal) => id(204 - ordinal));
  const matches = await matchSearchGeo(dense.geo, [...ranked, ranked[11]!, ranked[99]!]);
  expect(dense.matchReads.map((batch) => batch.length)).toEqual([100, 100, 5]);
  expect(dense.matchReads.flat()).toEqual(ranked);
  expect(ranked.filter((subject) => matches.has(subject))).toEqual(
    Array.from({ length: 69 }, (_, ordinal) => id(204 - ordinal * 3)),
  );
  await expect(
    matchSearchGeo(
      {
        ...dense.geo,
        match: async () => new Map([[id(300), { versionId: id(300) }]]),
      },
      [id(0)],
    ),
  ).rejects.toMatchObject({
    code: 'index_not_ready',
  });
});

test('a full distance page establishes more admitted results before it issues a cursor', async () => {
  const f = population(7, (ordinal) => ordinal === 0 || ordinal === 6);
  expect(await readGeoDistancePage({ ...f, limit: 1 })).toEqual({
    values: [id(0)],
    exhausted: false,
    after: ['p:0'],
  });
  expect(f.rawReads.map(({ after }) => after)).toEqual([null, 'p:2', 'p:5']);
});

test('a Geo continuation binds the native disclosure cut and rejects invalid producer progress', async () => {
  const old = population(8);
  const current = population(8, () => true, 'geo-source-v2');
  const first = await readGeoDistancePage({ ...old, limit: 1 });
  const continuation = geoSearchAfter(old.geo, first.after!);
  expect(readGeoSearchAfter(old.geo, continuation)).toEqual(first.after!);
  expect(() => readGeoSearchAfter(current.geo, continuation)).toThrow(
    expect.objectContaining({ code: 'search_restart_required' }),
  );

  const candidate = { subjectId: id(0), after: 'p:0' };
  for (const candidates of [[], [candidate, candidate]]) {
    const malformed: SearchGeoObservation = {
      ...old.geo,
      prefix: async () => ({ candidates, exhausted: false }),
    };
    await expect(readGeoDistancePage({ ...old, geo: malformed, limit: 1 })).rejects.toMatchObject({
      code: 'index_not_ready',
    });
  }
});

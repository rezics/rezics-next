import { expect, test } from 'bun:test';
import { STANDARD_QUESTION_ID } from '../../src/rating/standard-question.ts';
import { newId, routeOf } from '../../src/route/route.ts';
import { readBookOrderRatings } from '../../src/search/book-order-ratings.ts';
import {
  BOOK_ORDER_CAPACITY,
  readBookOrder,
  type BookOrder,
  type BookOrderSource,
} from '../../src/search/book-orders.ts';
import { SEARCH_GLOBAL_CONTEXT } from '../../src/search/global-context.ts';
import { openGrowthDatabase } from '../support/growth.ts';

const release = 'a'.repeat(64);
const context = SEARCH_GLOBAL_CONTEXT.id;
const [a, b, c, d] = [1, 2, 3, 4].map((n) => newId(n)).sort() as [string, string, string, string];
const first = '2026-10-01T00:00:00.000Z';
const second = '2026-10-02T00:00:00.000Z';
const third = '2026-10-02T00:00:00.000001Z';
const day = { year: 2026, month: 10, day: 3 };
const complete = (work: string) => ({
  work,
  release,
  context,
  revision: 1,
  serialized: true,
  status: 'completed' as const,
  completionDay: day,
});
const request = (order: BookOrder, limit = 2) => ({
  order,
  limit,
  release,
  exhausted: true,
  candidates: [c, d, b, a].map((id) => ({ id, name: null })),
});

test('New uses original public admissions, with stable Work ties and a final check beyond the prefix', async () => {
  let date = first;
  const ranked = await readBookOrder(request('new'), {
    listing: async (work) => ({ work, transactionId: work, listedAt: work === c ? date : work === d ? first : second }),
  });
  expect(ranked.entries).toEqual([
    { id: a, listedAt: second },
    { id: b, listedAt: second },
  ]);
  await ranked.revalidate();
  date = third;
  await expect(ranked.revalidate()).rejects.toMatchObject({ code: 'search_restart_required' });
  await expect(readBookOrder(request('new'), { listing: async () => null })).rejects.toMatchObject({
    code: 'semantic_not_ready',
  });
});

test('New Serials restricts Content to ongoing serials, retains original starts and omits unknown evidence', async () => {
  let paused = true;
  const source: BookOrderSource = {
    lifecycle: async (work) => ({
      ...complete(work),
      status: work === c && paused ? 'paused' : 'ongoing',
      serialized: work !== d,
      completionDay: null,
    }),
    starts: async (ids) => {
      expect(ids).toEqual(paused ? [b, a] : [c, b, a]);
      return new Map(
        ids.map((id) => [id, id === b ? null : { startedAt: id === c ? first : second, chapterCount: 3 }]),
      );
    },
  };
  const ranked = await readBookOrder(request('newSerials'), source);
  expect(ranked.entries).toEqual([{ id: a, startedAt: second, chapterCount: 3 }]);
  paused = false;
  await expect(ranked.revalidate()).rejects.toMatchObject({ code: 'search_restart_required' });
  const resumed = await readBookOrder(request('newSerials'), source);
  expect(resumed.entries[1]).toEqual({ id: c, startedAt: first, chapterCount: 3 });
  await expect(
    readBookOrder(request('newSerials'), { ...source, starts: async () => new Map() }),
  ).rejects.toMatchObject({ code: 'semantic_not_ready' });
});

test('Recently Completed requires a comparable day, ignores bonus chapters and drops reopened works', async () => {
  let reopened = false;
  const source: BookOrderSource = {
    lifecycle: async (work) => ({
      ...complete(work),
      status: reopened && work === d ? 'ongoing' : 'completed',
      completionDay: work === c ? null : work === d ? { ...day, day: 4 } : day,
    }),
    releases: async () => {
      throw new Error('A bonus chapter must not affect completion');
    },
  };
  expect((await readBookOrder(request('recentlyCompleted'), source)).entries).toEqual([
    { id: d, completionDay: { ...day, day: 4 } },
    { id: a, completionDay: day },
  ]);
  reopened = true;
  expect((await readBookOrder(request('recentlyCompleted', 4), source)).entries.map((row) => row.id)).toEqual([a, b]);
});

test('Updated retains an exact disclosed occurrence and orders sub-millisecond UTC releases', async () => {
  const chapter = {
    workId: b,
    editionId: null,
    catalogueId: newId(5),
    occurrenceId: newId(6),
    releaseRevisionId: newId(7),
    targetPostId: newId(8),
    targetRevisionId: newId(9),
    targetSha256: 'b'.repeat(64),
    language: null,
    title: 'A new chapter',
    releasedAt: third,
  };
  const result = await readBookOrder(request('updated', 1), {
    releases: async (ids, order) => {
      expect(order).toBe('updated');
      expect(ids).toEqual([c, d, b, a]);
      return {
        items: [chapter, { ...chapter, workId: a, occurrenceId: newId(1), releasedAt: second }],
        nextCursor: null,
      };
    },
  });
  expect(result.entries).toEqual([{ id: b, chapter }]);
});

test('Latest Chapters closes a cross-page time tie, keeps two chapters of one Work and rechecks withdrawal', async () => {
  const chapter = {
    workId: b,
    editionId: null,
    catalogueId: newId(5),
    occurrenceId: c,
    releaseRevisionId: newId(7),
    targetPostId: newId(8),
    targetRevisionId: newId(9),
    targetSha256: 'c'.repeat(64),
    language: 'en',
    title: 'Chapter three',
    releasedAt: third,
  };
  const earliestKey = { ...chapter, title: 'Chapter one', occurrenceId: a };
  const middleKey = { ...chapter, title: 'Chapter two', occurrenceId: b };
  let withdrawn = false;
  const source: BookOrderSource = {
    async releases(ids, order, cursor) {
      expect(ids).toEqual([c, d, b, a]);
      expect(order).toBe('latestChapters');
      if (cursor === undefined) return { items: [chapter, middleKey], nextCursor: 'next' };
      expect(cursor).toBe('next');
      return { items: withdrawn ? [] : [earliestKey], nextCursor: null };
    },
  };
  const ranked = await readBookOrder(request('latestChapters'), source);
  expect(ranked.entries).toEqual([
    { id: b, chapter: earliestKey },
    { id: b, chapter: middleKey },
  ]);
  withdrawn = true;
  await expect(ranked.revalidate()).rejects.toMatchObject({ code: 'search_restart_required' });
  await expect(
    readBookOrder(request('latestChapters'), {
      releases: async () => ({ items: [{ ...chapter, workId: newId(1) }], nextCursor: null }),
    }),
  ).rejects.toMatchObject({ code: 'semantic_not_ready' });
  let calls = 0;
  await expect(
    readBookOrder(request('latestChapters'), {
      releases: async () => ({ items: [], nextCursor: String(++calls) }),
    }),
  ).rejects.toMatchObject({ code: 'semantic_not_ready' });
  expect(calls).toBe(3);
});

test('Missing owner, unproven population, mixed releases, duplicates and excess input cannot yield a ranked preview', async () => {
  await expect(readBookOrder(request('recentlyCompleted'), {})).rejects.toMatchObject({ code: 'semantic_not_ready' });
  await expect(
    readBookOrder(request('recentlyCompleted'), {
      lifecycle: async (work) => ({ ...complete(work), release: 'old' }),
    }),
  ).rejects.toMatchObject({ code: 'semantic_not_ready' });
  const stale = { ...request('new'), exhausted: false };
  await expect(readBookOrder(stale, {})).rejects.toMatchObject({ code: 'semantic_not_ready' });
  await expect(readBookOrder({ ...request('new'), candidates: [{ id: a }, { id: a }] }, {})).rejects.toMatchObject({
    code: 'semantic_not_ready',
  });
  const candidates = Array.from({ length: BOOK_ORDER_CAPACITY + 1 }, () => ({ id: newId(1) }));
  await expect(readBookOrder({ ...request('new'), candidates }, {})).rejects.toMatchObject({
    code: 'unsupported_query',
  });
});

test('Top-Rated Completed reads native Global figures after completion, preserves zero and rejects stale epochs', async () => {
  const db = await openGrowthDatabase();
  try {
    const ongoing = newId(1),
      stale = newId(2),
      absent = newId(3);
    await db.admin.query(
      `INSERT INTO rating.population_prior_epoch
         (route, question_id, population_id, epoch, generation, start_count, m, c)
       VALUES ($1, $2, $3, 2, 2, 50, 5, 10)`,
      [routeOf(context), STANDARD_QUESTION_ID, context],
    );
    for (const [id, mean, score, epoch] of [
      [ongoing, 10, 10, 2],
      [stale, 10, 10, 1],
      [a, 3, 4, 2],
      [b, 3, 4, 2],
      [c, 3, 4, 2],
      [d, 9, 0, 2],
    ] as const) {
      await db.admin.query(
        `INSERT INTO rating.public_figure
           (route, question_id, population_id, subject_id, count, mean, score, m, c, prior_epoch, revision, as_of, position)
         VALUES ($1, $2, $3, $4, 5, $5, $6, 5, 10, $7, 1, '2026-10-01T00:00:00Z', 1)`,
        [routeOf(id), STANDARD_QUESTION_ID, context, id, mean, score, epoch],
      );
    }
    const query = {
      ...request('topRatedCompleted', 4),
      candidates: [ongoing, absent, stale, d, c, b, a].map((id) => ({ id, name: id === a ? null : 'same' })),
    };
    const source: BookOrderSource = {
      lifecycle: async (work) => ({
        ...complete(work),
        status: work === ongoing ? 'ongoing' : 'completed',
        completionDay: null,
      }),
      ratings: async (ids) => {
        expect(ids).toEqual([absent, stale, d, c, b, a]);
        return readBookOrderRatings(db.pool, ids, Date.now() + 10_000);
      },
    };
    const ranked = await readBookOrder(query, source);
    expect(ranked.entries.map(({ id }) => id)).toEqual([b, c, a, d]);
    expect(ranked.entries.at(-1)).toEqual({
      id: d,
      rating: { mean: 9, count: 5, scale: { min: 0, max: 20, displayStep: 1 } },
    });
    await ranked.revalidate();
    await db.admin.query(
      'UPDATE rating.population_prior_epoch SET epoch = 3, generation = 3 WHERE question_id = $1 AND population_id = $2',
      [STANDARD_QUESTION_ID, context],
    );
    await expect(ranked.revalidate()).rejects.toMatchObject({ code: 'search_restart_required' });
    expect((await readBookOrder(query, source)).entries).toEqual([]);
    await db.admin.query(
      'UPDATE rating.population_prior_epoch SET generation = 4, start_count = NULL, m = NULL, c = NULL WHERE question_id = $1 AND population_id = $2',
      [STANDARD_QUESTION_ID, context],
    );
    expect((await readBookOrder(query, source)).entries).toEqual([]);
  } finally {
    await db.close();
  }
}, 120_000);

import { expect, test } from 'bun:test';
import {
  REVIEW_DISCOVERY_BOUNDS as bounds,
  type RecentReviewCandidate,
  type RecentReviewSource,
} from '../../src/content/review-discovery.ts';
import { CollectionSourceLedger } from '../../src/library/collection-native-work.ts';
import { scopeAllowance } from '../../src/search/scope-work.ts';
import { readBookReviews } from '../../src/zones/book-reviews.ts';

const publishedAt = '2026-06-01T00:00:00.000001Z';
const candidates = Array.from({ length: 105 }, (_, index) => ({
  publishedAt,
  threadId: 'thread-' + String(index).padStart(3, '0'),
  workId: 'book-' + index,
}));
const hydrated: RecentReviewSource['hydrateRecent'] = async (batch) =>
  batch.map((row) => ({ ...row, authorId: 'author-' + row.workId, excerpt: 'Opening for ' + row.workId }));
const labels = async (keys: readonly string[]) => new Map(keys.map((key) => [key, 'Label for ' + key]));

test('a visitor sees eligible reviews in scope with separate thread and book destinations', async () => {
  const source: RecentReviewSource = {
    async recentCandidates() {
      return candidates.slice(0, 15);
    },
    async hydrateRecent(batch) {
      expect(batch.every(({ workId }) => Number(workId.slice(5)) >= 9)).toBe(true);
      return hydrated(batch.filter(({ workId }) => workId !== 'book-10').reverse());
    },
  };
  const result = await readBookReviews({
    bounds,
    source,
    works: (keys) => labels(keys.filter((id) => Number(id.slice(5)) >= 9)),
    authors: (keys) => labels(keys.filter((id) => id !== 'author-book-9')),
    limit: 2,
    after: null,
  });
  expect(result.rows).toEqual(
    [11, 12].map((index) => ({
      ...candidates[index]!,
      author: 'Label for author-book-' + index,
      workTitle: 'Label for book-' + index,
      excerpt: 'Opening for book-' + index,
    })),
  );
  expect(result.next).toEqual({ publishedAt, threadId: candidates[12]!.threadId });
});

test('sparse scopes resume after the bounded prefix without skipping the first unexamined review', async () => {
  const source: RecentReviewSource = {
    async recentCandidates(after, limit) {
      expect(limit).toBe(101);
      return candidates.filter((row) => !after || row.threadId > after.threadId).slice(0, limit);
    },
    hydrateRecent: hydrated,
  };
  const input = {
    bounds,
    source,
    works: (keys: readonly string[]) => labels(keys.filter((id) => id === 'book-100')),
    authors: labels,
    limit: 1,
  };
  const first = await readBookReviews({ ...input, after: null });
  expect(first).toEqual({ rows: [], next: { publishedAt, threadId: candidates[99]!.threadId } });
  const second = await readBookReviews({ ...input, after: first.next });
  expect(second.rows.map((row) => row.threadId)).toEqual([candidates[100]!.threadId]);
});

for (const revoked of ['work', 'author', 'excerpt']) {
  test('a revoked ' + revoked + ' during final hydration prevents stale disclosure', async () => {
    let reads = 0;
    const recheck = async (keys: readonly string[]) => labels(++reads === 1 ? keys : []);
    const source: RecentReviewSource = {
      async recentCandidates() {
        return candidates.slice(0, 1);
      },
      async hydrateRecent(batch: readonly RecentReviewCandidate[]) {
        if (revoked === 'excerpt' && ++reads > 1) return [];
        return hydrated(batch);
      },
    };
    await expect(
      readBookReviews({
        bounds,
        source,
        works: revoked === 'work' ? recheck : labels,
        authors: revoked === 'author' ? recheck : labels,
        limit: 1,
        after: null,
      }),
    ).rejects.toMatchObject({ code: 'semantic_not_ready' });
  });
}

test('sparse review preparation rechecks retained keys, drops revoked rows and fills only open slots', async () => {
  const input = {
    limit: 5,
    authors: labels,
    works: (keys: readonly string[]) => labels(keys.filter((id) => Number(id.slice(5)) < 4)),
    bounds,
    source: {
      async recentCandidates() {
        return candidates.slice(0, 101);
      },
      hydrateRecent: hydrated,
    },
  };
  const first = await readBookReviews({ ...input, after: null });
  expect(first.rows.map(({ workId }) => workId)).toEqual(['book-0', 'book-1', 'book-2', 'book-3']);
  expect(first.next).toEqual({ publishedAt, threadId: candidates[99]!.threadId });

  // The title, byline and opening change. Three other retained rows independently lose eligibility.
  const next = await readBookReviews({
    limit: input.limit,
    retained: first.rows,
    after: first.next,
    works: async (keys) => new Map(keys.filter((id) => id !== 'book-1').map((id) => [id, 'Current title'])),
    authors: async (keys) => new Map(keys.filter((id) => id !== 'author-book-2').map((id) => [id, 'Current author'])),
    bounds,
    source: {
      async recentCandidates(after) {
        expect(after).toEqual(first.next);
        return candidates.slice(100);
      },
      async hydrateRecent(batch) {
        for (const row of batch) {
          expect(Object.keys(row).sort()).toEqual(['publishedAt', 'threadId', 'workId']);
          expect(row.workId).not.toBe('book-1');
        }
        const current = await hydrated(batch.filter((row) => row.workId !== 'book-3'));
        return current.map((row) => ({ ...row, excerpt: 'Revised opening' })).reverse();
      },
    },
  });
  expect(next.rows.map(({ workId }) => workId)).toEqual(['book-0', 'book-100', 'book-101', 'book-102', 'book-103']);
  expect(next.rows[0]).toEqual({
    ...candidates[0]!,
    workTitle: 'Current title',
    author: 'Current author',
    excerpt: 'Revised opening',
  });
  expect(next.next).toEqual({ publishedAt, threadId: candidates[103]!.threadId });
});

test('a complete retained review selection is reauthorized without a new seek and malformed prefixes are refused', async () => {
  const input = {
    bounds,
    source: {
      async recentCandidates(): Promise<never> {
        throw new Error('A full selection should not seek');
      },
      hydrateRecent: hydrated,
    },
    works: labels,
    authors: labels,
    after: candidates[2]!,
    limit: 2,
  };
  const full = await readBookReviews({ ...input, retained: candidates.slice(0, 2) });
  expect(full.rows.map((row) => row.threadId)).toEqual([candidates[0]!.threadId, candidates[1]!.threadId]);
  for (const retained of [
    candidates.slice(0, 3),
    candidates.slice(0, 2).reverse(),
    [candidates[0]!, candidates[0]!],
    [candidates[3]!],
  ]) {
    await expect(readBookReviews({ ...input, retained })).rejects.toMatchObject({ code: 'invalid_cursor' });
  }
});

test('short and empty review tails keep the dispatched native row charge', async () => {
  for (const count of [0, 1]) {
    const work = new CollectionSourceLedger(scopeAllowance(256, crypto.randomUUID()), Date.now() + 10_000);
    const result = await readBookReviews({
      work,
      bounds,
      source: {
        async recentCandidates(after, size) {
          expect(after).toEqual(candidates[103]!);
          expect(size).toBe(101);
          return candidates.slice(104, 104 + count);
        },
        hydrateRecent: hydrated,
      },
      works: labels,
      authors: labels,
      limit: 3,
      after: candidates[103]!,
    });
    expect(result.rows).toHaveLength(count);
    expect(result.next).toBeNull();
    expect(work.receipt().used).toMatchObject({ statements: 2, nativeRows: 101, candidateKeys: count });
  }
});

test('a small review reservation keeps lookahead for the next seek and refuses a non-progressing read', async () => {
  const allowance = scopeAllowance(256, crypto.randomUUID());
  const work = new CollectionSourceLedger(
    { ...allowance, remaining: { ...allowance.remaining, nativeRows: 3 } },
    Date.now() + 10_000,
  );
  let seeks = 0;
  const input = {
    work,
    bounds,
    source: {
      async recentCandidates(_after: unknown, size: number) {
        seeks++;
        expect(size).toBe(3);
        return candidates.slice(0, size);
      },
      hydrateRecent: hydrated,
    },
    works: labels,
    authors: labels,
    limit: 3,
  };
  const first = await readBookReviews({ ...input, after: null });
  expect(first.rows.map((row) => row.threadId)).toEqual([candidates[0]!.threadId, candidates[1]!.threadId]);
  expect(first.next).toEqual({ publishedAt, threadId: candidates[1]!.threadId });
  expect(work.receipt().used.nativeRows).toBe(3);
  await expect(readBookReviews({ ...input, after: first.next })).rejects.toMatchObject({ code: 'semantic_not_ready' });
  expect(seeks).toBe(1);
});

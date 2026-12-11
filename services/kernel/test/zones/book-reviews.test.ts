import { expect, test } from 'bun:test';
import type { RecentReviewCandidate, RecentReviewSource } from '../../src/content/review-discovery.ts';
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
        source,
        works: revoked === 'work' ? recheck : labels,
        authors: revoked === 'author' ? recheck : labels,
        limit: 1,
        after: null,
      }),
    ).rejects.toMatchObject({ code: 'semantic_not_ready' });
  });
}

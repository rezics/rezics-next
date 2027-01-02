// SPDX-License-Identifier: Apache-2.0
import { expect, test } from 'bun:test';
import { matchesReviewQuery, playReviewLine } from '../src/play-review.ts';
import { parseSubjectReviewQuery } from '../src/subject-review-query.ts';

test('reported play dates and exact builds come from a single visible line in the current opening', () => {
  const linux = { from: '2026-12-02', through: '', platform: 'Linux', language: '日本語', build: '1.2' };
  const after = parseSubjectReviewQuery({ q: playReviewLine(linux, true) })!.q!;
  const visible = [
    playReviewLine({ ...linux, from: '2026-12-01' }, false)!,
    playReviewLine({ ...linux, build: '1.21' }, false)!,
  ];
  expect(matchesReviewQuery(after, () => visible, after)).toBe(false);
  expect(matchesReviewQuery(null, () => [...visible, playReviewLine(linux, false)! + ' · Steam Deck'], after)).toBe(
    true,
  );
  expect(matchesReviewQuery(null, () => visible, 'steam')).toBe(false);
  expect(matchesReviewQuery('Steam Deck', () => visible, 'steam')).toBe(true);
  expect(playReviewLine({ ...linux, through: '2026-12-01' }, true)).toBeUndefined();
});

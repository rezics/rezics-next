// SPDX-License-Identifier: Apache-2.0
export const BOOK_REVIEW_QUESTION_ID = '00000000-0000-7000-8000-000000000001';
export const BOOK_REVIEW_STAR_BANDS = [10, 9, 8, 7, 6, 5, 4, 3, 2, 1] as const;
export type BookReviewStarBand = (typeof BOOK_REVIEW_STAR_BANDS)[number];
export type SubjectReviewQuery = Readonly<{
  q?: string;
  reviewTagId?: string;
  ratingQuestionId?: string;
  stars?: BookReviewStarBand;
}>;

export const SUBJECT_REVIEW_TITLE_LIMIT = 128;
const CONTENT_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[78][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}(?![\s\S])/u;

/** The standard work question has an immutable 0–20 unit scale. */
export function standardBookReviewRating(citation: { questionId: string; units: number } | null | undefined) {
  if (
    citation?.questionId === BOOK_REVIEW_QUESTION_ID &&
    Number.isInteger(citation.units) &&
    citation.units >= 0 &&
    citation.units <= 20
  )
    return citation.units / 2;
}

/** The displayed bands end at each whole point. Include zero in the first band. */
export function bookReviewStarBand(rating: number): BookReviewStarBand {
  return Math.max(1, Math.ceil(rating)) as BookReviewStarBand;
}

export function normalizeReviewTitle(title: string): string {
  return title.normalize('NFC').toLowerCase().normalize('NFC');
}

/** Canonical reader operands shared by Content, page composition and Web. */
export function parseSubjectReviewQuery(input: unknown): SubjectReviewQuery | undefined {
  if (input === undefined) return undefined;
  if (input === null || typeof input !== 'object' || Array.isArray(input))
    throw new TypeError('Invalid Subject review query');
  if (
    Object.keys(input).some(
      (key) => key !== 'q' && key !== 'reviewTagId' && key !== 'ratingQuestionId' && key !== 'stars',
    )
  )
    throw new TypeError('Invalid Subject review query');

  const { q, reviewTagId, ratingQuestionId, stars } = input as Record<string, unknown>;
  let title: string | undefined;
  if (q !== undefined) {
    if (typeof q !== 'string' || q.length > SUBJECT_REVIEW_TITLE_LIMIT || /\p{Cc}/u.test(q))
      throw new TypeError('Invalid review title search');
    title = normalizeReviewTitle(q.trim());
    if (!title.length || title.length > SUBJECT_REVIEW_TITLE_LIMIT) throw new TypeError('Invalid review title search');
  }
  if (reviewTagId !== undefined && (typeof reviewTagId !== 'string' || !CONTENT_ID.test(reviewTagId)))
    throw new TypeError('Invalid review tag');
  if (ratingQuestionId !== undefined && (typeof ratingQuestionId !== 'string' || !CONTENT_ID.test(ratingQuestionId)))
    throw new TypeError('Invalid review rating question');
  let band: BookReviewStarBand | undefined;
  if (stars !== undefined) {
    const value = typeof stars === 'string' && /^(?:[1-9]|10)$/u.test(stars) ? Number(stars) : stars;
    band = BOOK_REVIEW_STAR_BANDS.find((candidate) => candidate === value);
    if (band === undefined || (ratingQuestionId !== undefined && ratingQuestionId !== BOOK_REVIEW_QUESTION_ID))
      throw new TypeError('Invalid review star band');
  }
  if (title === undefined && reviewTagId === undefined && ratingQuestionId === undefined && band === undefined)
    return undefined;
  return {
    ...(reviewTagId === undefined ? {} : { reviewTagId }),
    ...(title === undefined ? {} : { q: title }),
    ...(ratingQuestionId === undefined ? {} : { ratingQuestionId }),
    ...(band === undefined ? {} : { stars: band }),
  };
}

export const REVIEW_TAG_LIMIT = 5;
export const REVIEW_THEME_LIMIT = 6;
export type ReviewTheme = Readonly<{ id: string; name: string; count: number }>;

/** Only trusted producers combine assignment sources. A review contributes at most once to each Concept. */
export function reviewTagIds(author: readonly string[], platform: readonly string[]): Set<string> {
  return new Set([...author, ...platform]);
}

export function rankReviewThemes(
  counts: ReadonlyMap<string, number>,
  label: (id: string) => string | undefined,
): ReviewTheme[] {
  return [...counts]
    .flatMap(([id, count]) => {
      const name = label(id);
      return name ? [{ id, name, count }] : [];
    })
    .sort((a, b) => b.count - a.count || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0))
    .slice(0, REVIEW_THEME_LIMIT);
}

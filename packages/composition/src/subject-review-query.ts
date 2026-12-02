// SPDX-License-Identifier: Apache-2.0
export type SubjectReviewQuery = Readonly<{ q?: string; ratingQuestionId?: string }>;

export const SUBJECT_REVIEW_TITLE_LIMIT = 128;
const CONTENT_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[78][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}(?![\s\S])/u;

export function normalizeReviewTitle(title: string): string {
  return title.normalize('NFC').toLowerCase().normalize('NFC');
}

/** Canonical reader operands shared by Content, page composition and Web. */
export function parseSubjectReviewQuery(input: unknown): SubjectReviewQuery | undefined {
  if (input === undefined) return undefined;
  if (input === null || typeof input !== 'object' || Array.isArray(input))
    throw new TypeError('Invalid Subject review query');
  if (Object.keys(input).some((key) => key !== 'q' && key !== 'ratingQuestionId'))
    throw new TypeError('Invalid Subject review query');

  const { q, ratingQuestionId } = input as Record<string, unknown>;
  let title: string | undefined;
  if (q !== undefined) {
    if (typeof q !== 'string' || q.length > SUBJECT_REVIEW_TITLE_LIMIT || /\p{Cc}/u.test(q))
      throw new TypeError('Invalid review title search');
    title = normalizeReviewTitle(q.trim());
    if (!title.length || title.length > SUBJECT_REVIEW_TITLE_LIMIT) throw new TypeError('Invalid review title search');
  }
  if (ratingQuestionId !== undefined && (typeof ratingQuestionId !== 'string' || !CONTENT_ID.test(ratingQuestionId)))
    throw new TypeError('Invalid review rating question');
  if (title === undefined && ratingQuestionId === undefined) return undefined;
  return {
    ...(title === undefined ? {} : { q: title }),
    ...(ratingQuestionId === undefined ? {} : { ratingQuestionId }),
  };
}

import * as v from 'valibot';
import { validateModerationKey } from '../command-intent';

export const publicationSignalsPageSize = 10;

const id = v.pipe(v.string(), v.uuid());
const cursor = v.pipe(v.string(), v.minLength(1), v.maxLength(4096));
const publicationKind = v.optional(v.literal('review'));
const reviewState = v.picklist(['pending', 'reviewed']);
const timestamp = v.pipe(
  v.string(),
  v.isoTimestamp(),
  v.check((value) => Number.isFinite(Date.parse(value))),
);
const positiveInteger = v.pipe(v.number(), v.safeInteger(), v.minValue(1));

const assessment = v.object({
  category: v.picklist(['none', 'spam', 'harassment', 'threat', 'other']),
  confidence: v.pipe(v.number(), v.minValue(0), v.maxValue(1)),
  disposition: v.picklist(['no_change', 'review', 'prioritize']),
  policy: v.literal('public-post-v1'),
  assessedAt: timestamp,
});

const row = v.object({
  id,
  placeId: id,
  postId: id,
  threadId: id,
  revisionId: id,
  detectedAt: timestamp,
  kind: v.literal('rapid_publication'),
  windowSeconds: positiveInteger,
  threshold: positiveInteger,
  assessment: v.nullish(assessment),
  reviewedAt: v.nullable(timestamp),
});

const page = v.object({
  state: reviewState,
  items: v.pipe(v.array(row), v.maxLength(publicationSignalsPageSize)),
  nextCursor: v.nullable(cursor),
  viewer: v.object({ markReviewed: v.picklist(['permitted', 'denied']) }),
});

const input = v.object({ placeId: id, publicationKind, cursor: v.optional(cursor), state: v.optional(reviewState) });
const reviewInput = v.object({ placeId: id, publicationKind, signalId: id, idempotencyKey: v.string() });
const reviewReceipt = v.object({ placeId: id, signalId: id, reviewedAt: timestamp });

export type PublicationSignalsInput = v.InferOutput<typeof input>;
export type PublicationSignalState = v.InferOutput<typeof reviewState>;
export type PublicationSignal = v.InferOutput<typeof row>;
export type PublicationSignalsPage =
  | ({ state: 'ready'; queue: PublicationSignalState } & Omit<v.InferOutput<typeof page>, 'state'>)
  | { state: 'loading' | 'denied' | 'stale' | 'unavailable' };
export type PublicationSignalReviewInput = v.InferOutput<typeof reviewInput>;
export type PublicationSignalReviewResult =
  | { state: 'reviewed'; receipt: v.InferOutput<typeof reviewReceipt> }
  | { state: 'uncertain' | 'forbidden' | 'unavailable' };
export type SendPublicationSignalReview = (
  input: PublicationSignalReviewInput,
) => Promise<PublicationSignalReviewResult>;

export function parsePublicationSignalsInput(value: unknown): PublicationSignalsInput {
  return v.parse(input, value);
}

export function publicationSignalsSearch(search: Record<string, unknown>): Omit<PublicationSignalsInput, 'placeId'> {
  const position = v.safeParse(cursor, search.cursor);
  const state = v.safeParse(reviewState, search.state);
  return {
    ...(search.publicationKind === 'review' ? { publicationKind: 'review' as const } : {}),
    ...(position.success ? { cursor: position.output } : {}),
    ...(state.success ? { state: state.output } : {}),
  };
}

export function publicationSignalsReadKey({
  placeId,
  publicationKind,
  cursor,
  state = 'pending',
}: PublicationSignalsInput): string {
  return JSON.stringify(['publication-signals', placeId, publicationKind ?? 'discussion', state, cursor ?? null]);
}

export function publicationSignalsHref(
  placeId: string,
  cursor?: string,
  state: PublicationSignalState = 'pending',
  publicationKind?: 'review',
): string {
  const path = `/moderation/publication-signals/${encodeURIComponent(placeId)}`;
  const search = new URLSearchParams();
  if (state !== 'pending') search.set('state', state);
  if (publicationKind) search.set('publicationKind', publicationKind);
  if (cursor) search.set('cursor', cursor);
  return search.size ? `${path}?${search}` : path;
}

/** Keep one native page. Reject mixed-board, duplicate or non-advancing pages rather than displaying prefixes. */
export function decodePublicationSignalsPage(value: unknown, input: PublicationSignalsInput): PublicationSignalsPage {
  const result = v.safeParse(page, value);
  if (!result.success) return { state: 'unavailable' };
  const { state: queue, items, nextCursor, viewer } = result.output;
  if (
    queue !== (input.state ?? 'pending') ||
    (nextCursor !== null && nextCursor === input.cursor) ||
    items.some((item) => item.placeId !== input.placeId || (item.reviewedAt !== null) !== (queue === 'reviewed')) ||
    new Set(items.map((item) => item.id)).size !== items.length
  )
    return { state: 'unavailable' };
  return { state: 'ready', queue, items, nextCursor, viewer };
}

export function parsePublicationSignalReviewInput(value: unknown): PublicationSignalReviewInput {
  const parsed = v.parse(reviewInput, value);
  validateModerationKey(parsed.idempotencyKey);
  return parsed;
}

export function decodePublicationSignalReview(
  value: unknown,
  input: PublicationSignalReviewInput,
): PublicationSignalReviewResult {
  const result = v.safeParse(reviewReceipt, value);
  if (!result.success || result.output.placeId !== input.placeId || result.output.signalId !== input.signalId)
    return { state: 'uncertain' };
  return { state: 'reviewed', receipt: result.output };
}

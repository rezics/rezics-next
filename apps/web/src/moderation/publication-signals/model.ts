import * as v from 'valibot';

export const publicationSignalsPageSize = 10;

const id = v.pipe(v.string(), v.uuid());
const cursor = v.pipe(v.string(), v.minLength(1), v.maxLength(4096));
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
  boardId: id,
  postId: id,
  threadId: id,
  revisionId: id,
  detectedAt: timestamp,
  kind: v.literal('rapid_publication'),
  windowSeconds: positiveInteger,
  threshold: positiveInteger,
  assessment: v.nullish(assessment),
});

const page = v.object({
  items: v.pipe(v.array(row), v.maxLength(publicationSignalsPageSize)),
  nextCursor: v.nullable(cursor),
});

const input = v.object({ boardId: id, cursor: v.optional(cursor) });

export type PublicationSignalsInput = v.InferOutput<typeof input>;
export type PublicationSignal = v.InferOutput<typeof row>;
export type PublicationSignalsPage =
  | ({ state: 'ready' } & v.InferOutput<typeof page>)
  | { state: 'loading' | 'denied' | 'stale' | 'unavailable' };

export function parsePublicationSignalsInput(value: unknown): PublicationSignalsInput {
  return v.parse(input, value);
}

export function publicationSignalsSearch(search: Record<string, unknown>): { cursor?: string } {
  const value = v.safeParse(cursor, search.cursor);
  return value.success ? { cursor: value.output } : {};
}

export function publicationSignalsReadKey({ boardId, cursor }: PublicationSignalsInput): string {
  return JSON.stringify(['board-publication-signals', boardId, cursor ?? null]);
}

export function boardPublicationSignalsHref(boardId: string, cursor?: string): string {
  const path = `/boards/${encodeURIComponent(boardId)}/moderation/signals`;
  return cursor ? `${path}?${new URLSearchParams({ cursor })}` : path;
}

/** Keep one native page. Reject mixed-board, duplicate or non-advancing pages rather than displaying prefixes. */
export function decodePublicationSignalsPage(value: unknown, input: PublicationSignalsInput): PublicationSignalsPage {
  const result = v.safeParse(page, value);
  if (!result.success) return { state: 'unavailable' };
  const { items, nextCursor } = result.output;
  if (
    (nextCursor !== null && nextCursor === input.cursor) ||
    items.some((item) => item.boardId !== input.boardId) ||
    new Set(items.map((item) => item.id)).size !== items.length
  )
    return { state: 'unavailable' };
  return { state: 'ready', items, nextCursor };
}

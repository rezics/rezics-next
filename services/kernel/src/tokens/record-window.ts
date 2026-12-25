import { ProblemError } from '../http/problem-error.ts';
import { routeOf } from '../route/route.ts';
import { decodeListCursor, encodeListCursor } from './list-cursor.ts';
import type { KeyRing } from './seal.ts';

export type RecordAudience = 'public' | 'private';
export type RecordSelection = { audience?: RecordAudience; cursor?: string };
export const RECORD_WINDOW = 20;

type Anchor = { savedAt: string; id: string };

/** Bind the private management view separately even when an owner visits their own public page.
 * The sealed seek may reference a withheld source, so never expose a plain timestamp or ID. */
export async function recordWindow<Row extends Anchor>(
  tokens: KeyRing,
  now: Date,
  route: string,
  viewer: string | null,
  accountId: string,
  input: RecordSelection,
  epoch: number,
  load: (after: Anchor | null) => Promise<Row[]>,
  target?: { targetKind: string; targetId: string; postId: string | null },
) {
  const binding = { route, viewer, query: { accountId, audience: input.audience ?? 'all', ...target } };
  let after: Anchor | null = null;
  if (input.cursor !== undefined) {
    const cursor = await decodeListCursor(tokens, binding, input.cursor, now);
    if (
      !cursor.ok ||
      cursor.epoch !== epoch ||
      cursor.after.length !== 2 ||
      typeof cursor.after[0] !== 'string' ||
      !Number.isFinite(Date.parse(cursor.after[0])) ||
      typeof cursor.after[1] !== 'string' ||
      routeOf(cursor.after[1]) === null
    )
      throw new ProblemError('invalid_cursor');
    after = { savedAt: cursor.after[0], id: cursor.after[1] };
  }
  const rows = await load(after);
  const page = rows.slice(0, RECORD_WINDOW);
  const last = page.at(-1);
  const next =
    last && rows.length > RECORD_WINDOW
      ? await encodeListCursor(tokens, binding, { epoch, after: [last.savedAt, last.id] }, now)
      : null;
  // Re-select the same bounded public range after all target checks. Suppress rows
  // withdrawn or displaced during disclosure, without scanning to fill the gaps.
  return { page, next, refresh: () => load(after) };
}

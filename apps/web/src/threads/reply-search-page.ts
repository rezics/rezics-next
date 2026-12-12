import { readWithin } from '../kernel/read-deadline';
import { sessionCsrfToken } from '../reader/lifetime/index';
import { normalizeReplyText, type ReplySearchResult } from './reply-search-projection';
import { searchThreadReplies } from './reply-search-read';
import type { ReplyPosition } from './reply-search-results';

export function replySearchTerm(text: string) {
  const query = normalizeReplyText(text).toLowerCase();
  const invalid = text.length > 256 || query.length > 256 || !text.isWellFormed() || /\p{Cc}/u.test(query);
  return { query, invalid };
}

/** Read exactly one native interval, with the same reader check in both discussion search surfaces. */
export async function readReplyPage(
  threadId: string,
  viewerId: string | null,
  locale: string,
  text: string,
  position: ReplyPosition,
  caller: AbortSignal,
): Promise<ReplySearchResult> {
  const token = viewerId ? sessionCsrfToken() : null;
  if (viewerId && !token) return { state: 'denied' };
  try {
    const result = await readWithin(
      (signal) =>
        searchThreadReplies({
          data: {
            threadId,
            viewerId,
            locale,
            query: text,
            ...(position.cursor === null ? {} : { cursor: position.cursor }),
          },
          signal,
          ...(token ? { headers: { 'X-CSRF-Token': token } } : {}),
        }),
      caller,
      12_000,
    );
    if (viewerId && token !== sessionCsrfToken()) return { state: 'denied' };
    if (
      result.state === 'ready' &&
      result.next &&
      (result.next === position.cursor || position.previous.includes(result.next))
    )
      return { state: 'expired' };
    return result;
  } catch {
    return { state: 'unavailable' };
  }
}

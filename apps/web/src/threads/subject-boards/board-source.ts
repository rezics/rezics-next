import { isPublicationScopeId } from '../publication-scope';

export type BoardAction = 'rank' | 'copy';
export type BoardIntent = { revisionId: string; occurrenceId: string; action?: BoardAction };

// Document block IDs have at most 256 code points. A supplementary character takes two UTF-16
// units in the decoded search value and up to four UTF-8 bytes.
const maxBlockLength = 256;
const prefixLength = 'rank.'.length + 36 + 1;

export function isBoardOccurrence(value: unknown): value is string {
  return (
    typeof value === 'string' &&
    value.length > 0 &&
    value.length <= 2 * maxBlockLength &&
    value.isWellFormed() &&
    Array.from(value).length <= maxBlockLength
  );
}

// The Post locator supplies the thread window. Keep this choice through canonical title redirects.
export function parseBoardIntent(post: unknown, value: unknown): BoardIntent | undefined {
  if (!isPublicationScopeId(post) || typeof value !== 'string' || value.length > prefixLength + 2 * maxBlockLength)
    return;
  const match = /^(rank|copy|view)\.([^.]+)\.([\s\S]+)$/u.exec(value);
  if (!match || !isPublicationScopeId(match[2]) || !isBoardOccurrence(match[3])) return;
  const action = match[1];
  return {
    revisionId: match[2],
    occurrenceId: match[3],
    ...(action === 'rank' || action === 'copy' ? { action } : {}),
  };
}

export function boardReturnHref(postHref: string, { action, revisionId, occurrenceId }: BoardIntent) {
  const choice = encodeURIComponent(`${action ?? 'view'}.${revisionId}.${occurrenceId}`);
  return postHref.replace('#', `&board=${choice}#`);
}

// The discussion ID is only a route back when the exact read can no longer disclose a Post.
// A successful read always supplies its own current thread.
export type BoardCitation = { occurrenceId: string; threadId: string };

// A conversation link is limited to 2048 characters. A percent-encoded block can exceed
// that on its own. A base64url block takes at most 1366 characters, even for 256 emoji.
const maxFragmentBlock = Math.ceil((maxBlockLength * 4 * 4) / 3);
function blockToken(occurrenceId: string) {
  return btoa(String.fromCharCode(...new TextEncoder().encode(occurrenceId)))
    .replaceAll('+', '-')
    .replaceAll('/', '_')
    .replace(/=+$/u, '');
}

export function boardFragment({ occurrenceId, threadId }: BoardCitation) {
  return '#board=' + blockToken(occurrenceId) + '&thread=' + encodeURIComponent(threadId);
}

export function boardFromHash(hash: string): BoardCitation | undefined {
  if (hash.length > '#board=&thread='.length + 36 + maxFragmentBlock) return;
  const match = /^#?board=([a-zA-Z0-9_-]+)&thread=([^&#]+)$/u.exec(hash);
  if (!match || !isPublicationScopeId(match[2])) return;
  try {
    const token = match[1]!;
    const bytes = atob(token.replaceAll('-', '+').replaceAll('_', '/'));
    const occurrenceId = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(
      Uint8Array.from(bytes, (character) => character.charCodeAt(0)),
    );
    if (isBoardOccurrence(occurrenceId) && blockToken(occurrenceId) === token)
      return { occurrenceId, threadId: match[2] };
  } catch {
    return;
  }
}

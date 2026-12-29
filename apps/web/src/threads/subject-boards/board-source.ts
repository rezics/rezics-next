import { blockFromToken, blockToken, isDocumentBlockId, maxBlockLength, maxFragmentBlock } from '../block-address';
import { isPublicationScopeId } from '../publication-scope';

export type BoardAction = 'rank' | 'copy';
export type BoardIntent = { revisionId: string; occurrenceId: string; action?: BoardAction };

const prefixLength = 'rank.'.length + 36 + 1;

// The Post locator supplies the thread window. Keep this choice through canonical title redirects.
export function parseBoardIntent(post: unknown, value: unknown): BoardIntent | undefined {
  if (!isPublicationScopeId(post) || typeof value !== 'string' || value.length > prefixLength + 2 * maxBlockLength)
    return;
  const match = /^(rank|copy|view)\.([^.]+)\.([\s\S]+)$/u.exec(value);
  if (!match || !isPublicationScopeId(match[2]) || !isDocumentBlockId(match[3])) return;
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

export function boardFragment({ occurrenceId, threadId }: BoardCitation) {
  return '#board=' + blockToken(occurrenceId) + '&thread=' + encodeURIComponent(threadId);
}

export function boardFromHash(hash: string): BoardCitation | undefined {
  if (hash.length > '#board=&thread='.length + 36 + maxFragmentBlock) return;
  const match = /^#?board=([a-zA-Z0-9_-]+)&thread=([^&#]+)$/u.exec(hash);
  if (!match || !isPublicationScopeId(match[2])) return;
  const occurrenceId = blockFromToken(match[1]!);
  if (occurrenceId) return { occurrenceId, threadId: match[2] };
}

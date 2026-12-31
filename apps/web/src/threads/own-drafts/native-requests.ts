import type { KernelClient } from '@rezics/client';
import { checkDocument } from '@rezics/document';
import { threadTitleCodeUnitLimit } from '../authoring-limits';
import type { OwnDraftReader, OwnDraftReadFailure } from './model';

function failure(status: number, value: unknown): OwnDraftReadFailure {
  const code = value && typeof value === 'object' && 'code' in value ? value.code : null;
  if (code === 'invalid_cursor' || code === 'stale_cursor') return 'stale';
  if (status === 401 || status === 403) return 'denied';
  if (status === 404) return 'concealed';
  return 'unavailable';
}

function validAuthnEpoch(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value > 0;
}

// Questions share the discussion kind. Only the authenticated Thread identifies them and supplies the full title.
async function openingContext(
  client: KernelClient,
  accountId: string,
  threadId: string,
  postId: string,
  revision: string,
  signal: AbortSignal,
): Promise<{ discussionTitle: string; interactivePilot?: true } | undefined> {
  try {
    const result = await client.threads({ id: threadId }).get({
      fetch: { cache: 'no-store', redirect: 'manual', signal },
    });
    if (signal.aborted || result.error || result.status !== 200 || !result.data) return;
    const thread = result.data.thread;
    const opening = thread.firstPost;
    if (
      thread.id === threadId &&
      thread.authorId === accountId &&
      thread.availability === 'available' &&
      thread.visibility === 'draft' &&
      thread.kind === 'discussion' &&
      thread.question === undefined &&
      opening.id === postId &&
      opening.threadId === threadId &&
      opening.parentId === null &&
      opening.availability === 'available' &&
      'authorId' in opening &&
      opening.authorId === accountId &&
      opening.visibility === 'draft' &&
      opening.revisionId === revision &&
      typeof thread.title === 'string' &&
      thread.title.length <= threadTitleCodeUnitLimit
    )
      return { discussionTitle: thread.title, ...(thread.interactivePilot ? { interactivePilot: true as const } : {}) };
  } catch {
    // The separately admitted private Post can still be edited without a title.
  }
}

/** The supplied client owns authentication and locale; advice strings are never transport destinations. */
export function nativeOwnDraftRequests(client: KernelClient): OwnDraftReader {
  return {
    async list(request, signal) {
      if (signal.aborted) return 'unavailable';
      try {
        const result = await client.accounts({ accountId: request.accountId }).drafts.get({
          query: { limit: 20, ...(request.cursor === undefined ? {} : { cursor: request.cursor }) },
          fetch: { cache: 'no-store', redirect: 'manual', signal },
        });
        if (signal.aborted) return 'unavailable';
        if (result.error || result.status !== 200 || !result.data) return failure(result.status, result.error?.value);
        if (
          result.data.viewer.accountId !== request.accountId ||
          !validAuthnEpoch(result.data.viewer.authnEpoch) ||
          (request.authnEpoch !== undefined && result.data.viewer.authnEpoch !== request.authnEpoch)
        )
          return 'denied';
        if (result.data.drafts.length > 20) return 'unavailable';
        return result.data;
      } catch {
        return 'unavailable';
      }
    },
    async resume(request, signal) {
      if (signal.aborted) return 'unavailable';
      try {
        const result = await client
          .accounts({ accountId: request.accountId })
          .drafts({ id: request.id })
          .get({
            query: { threadId: request.threadId },
            fetch: { cache: 'no-store', redirect: 'manual', signal },
          });
        if (signal.aborted) return 'unavailable';
        if (result.error || result.status !== 200 || !result.data) return failure(result.status, result.error?.value);
        const post = result.data.post;
        if (
          post.id !== request.id ||
          post.threadId !== request.threadId ||
          post.availability !== 'available' ||
          !('authorId' in post) ||
          post.authorId !== request.accountId ||
          post.visibility !== 'draft'
        )
          return 'concealed';
        const etag = new Headers(result.headers).get('etag');
        // Only a strong native revision may seed If-Match. A missing ETag is not a revision guess.
        const revision = etag?.match(
          /^"([0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12})"$/i,
        )?.[1];
        if (!revision || !checkDocument(post.body)) return 'unavailable';
        if (post.revisionId !== revision) return 'stale';
        const opening =
          request.openingRevisionId === revision && post.parentId === null
            ? await openingContext(client, request.accountId, post.threadId, post.id, revision, signal)
            : undefined;
        if (signal.aborted) return 'unavailable';
        return {
          revision,
          ...opening,
          post: {
            id: post.id,
            threadId: post.threadId,
            parentId: post.parentId,
            body: post.body,
            mediaIds: post.mediaIds,
            ...(post.licence ? { licence: post.licence } : {}),
            ...(post.presentation ? { presentation: post.presentation } : {}),
          },
        };
      } catch {
        return 'unavailable';
      }
    },
  };
}

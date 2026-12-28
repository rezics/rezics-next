import type { KernelClient } from '@rezics/client';
import { checkDocument } from '@rezics/document';
import { notFound } from '@tanstack/react-router';
import { readPageAuthors, type PageAuthor } from '../identity/read';
import type { ReadCredentialMode } from '../reader/lifetime/contract';
import type { SessionEnv } from '../session/client';
import { prepareSession, viewerCredential } from '../session/request';
import { replyParentExcerpt } from './reply-parent-excerpt';

export { replyParentExcerpt };

const contentId = /^[0-9a-f]{8}-[0-9a-f]{4}-[78][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
export type ReplyParentInput = { threadId: string; parentId: string; credentialMode: ReadCredentialMode };
export type ReplyParentResult =
  | { state: 'unavailable' }
  | {
      state: 'available';
      id: string;
      threadId: string;
      excerpt: string;
      licence: string;
      revisionId?: string;
      author?: PageAuthor;
      publishedByDelegate?: true;
    };

export function validateReplyParentInput(input: unknown): ReplyParentInput {
  if (
    !input ||
    typeof input !== 'object' ||
    !('threadId' in input) ||
    typeof input.threadId !== 'string' ||
    !contentId.test(input.threadId) ||
    !('parentId' in input) ||
    typeof input.parentId !== 'string' ||
    !contentId.test(input.parentId) ||
    !('credentialMode' in input) ||
    (input.credentialMode !== 'anonymous' && input.credentialMode !== 'session')
  )
    throw notFound();
  return { threadId: input.threadId, parentId: input.parentId, credentialMode: input.credentialMode };
}

/** One ordinary current post read. A relation is an address, never disclosure authority. */
export async function loadReplyParent(
  client: KernelClient,
  request: Request,
  sessionEnv: Partial<SessionEnv>,
  input: ReplyParentInput,
): Promise<ReplyParentResult> {
  const data = validateReplyParentInput(input);
  try {
    let authorization: string | null = null;
    if (data.credentialMode === 'session') {
      await prepareSession(request, sessionEnv);
      authorization = viewerCredential(request);
      // Failed/absent signed-in authority must not become an anonymous read.
      if (!authorization) return { state: 'unavailable' };
    }
    const result = await client.posts({ id: data.parentId }).get(authorization ? { headers: { authorization } } : {});
    const post = result.error ? undefined : result.data?.post;
    if (
      !post ||
      post.id !== data.parentId ||
      post.threadId !== data.threadId ||
      post.availability !== 'available' ||
      typeof post.licence !== 'string' ||
      !post.licence ||
      !checkDocument(post.body) ||
      (post.revisionId !== undefined && !contentId.test(post.revisionId))
    )
      return { state: 'unavailable' };
    const author =
      typeof post.authorId === 'string' && contentId.test(post.authorId)
        ? (await readPageAuthors(client, [post.authorId]))?.[post.authorId]
        : undefined;
    return {
      state: 'available',
      id: post.id,
      threadId: post.threadId,
      excerpt: replyParentExcerpt(post.body),
      licence: post.licence,
      ...(post.revisionId ? { revisionId: post.revisionId } : {}),
      ...(author ? { author } : {}),
      ...(post.publishedByDelegate === true ? { publishedByDelegate: true as const } : {}),
    };
  } catch {
    return { state: 'unavailable' };
  }
}

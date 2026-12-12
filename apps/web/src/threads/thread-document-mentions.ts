import type { ReadingPageResponse } from '@rezics/client';
import type { DocumentNode } from '@rezics/document';
import type { DocumentMentions } from '@rezics/editor/reader';
import { firstIdentityRows, isMentionHandle } from '../kernel/mention-handles';
import type { ThreadPost } from './thread-page';

export type ThreadMentionProjection = NonNullable<ReadingPageResponse['mentions']>;
export type ThreadDocumentMentions = Pick<ThreadMentionProjection, 'state' | 'sources' | 'identities'>;

function referencedInPost(post: Extract<ThreadPost, { availability: 'available' }>, references: readonly string[]) {
  const expected = new Set(references);
  const found = new Set<string>();
  const pending: DocumentNode[] = [post.body.doc];
  while (pending.length && found.size < expected.size) {
    const node = pending.pop()!;
    const id = node.type === 'mention' ? node.attrs?.accountId : undefined;
    if (typeof id === 'string' && expected.has(id)) found.add(id);
    for (const child of node.content ?? []) pending.push(child);
  }
  return found;
}

const noPostMentions: DocumentMentions = Object.freeze({});

function receiveMentions(
  projection: ThreadDocumentMentions | undefined,
  postAt: (pageIndex: number) => ThreadPost | undefined,
): DocumentMentions {
  if (!projection || projection.state !== 'current' || !projection.sources.length || !projection.identities.length)
    return noPostMentions;
  const identities = firstIdentityRows(projection.identities);
  let resolved: Record<string, { handle: string }> | undefined;
  for (const source of projection.sources) {
    const post = postAt(source.pageIndex);
    if (
      !post ||
      post.availability !== 'available' ||
      post.id !== source.postId ||
      post.threadId !== source.threadId ||
      post.revisionId !== source.revisionId ||
      post.sha256 !== source.sha256
    )
      continue;
    const actualReferences = referencedInPost(post, source.references);
    for (const id of actualReferences) {
      const identity = identities.get(id);
      if (identity?.state === 'active' && isMentionHandle(identity.handle))
        (resolved ??= {})[id] ??= { handle: identity.handle };
    }
  }
  // The reader memo can reuse an empty result after checking the current disclosure.
  return resolved ?? noPostMentions;
}

/** Resolve only active identities referenced by exact current posts on this admitted page. */
export function receiveThreadDocumentMentions(
  projection: ThreadDocumentMentions | undefined,
  posts: readonly ThreadPost[],
): DocumentMentions {
  return receiveMentions(projection, (pageIndex) => posts[pageIndex]);
}

/** Each rendered occurrence retains its page position, even when another row has the same post identity. */
export function receiveThreadPostMentions(
  projection: ThreadDocumentMentions,
  post: ThreadPost,
  pageIndex: number,
): DocumentMentions {
  return receiveMentions(projection, (index) => (index === pageIndex ? post : undefined));
}

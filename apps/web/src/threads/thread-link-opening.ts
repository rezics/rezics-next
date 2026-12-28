import type { DiscussionClassificationsPage } from '@rezics/client';
import { documentTextOutsideSpoilers, type DocumentSnapshot } from '@rezics/document';
import { bylineIdentity } from './byline';
import { readThreadPage } from './reads';

export function openingText(body: DocumentSnapshot) {
  return documentTextOutsideSpoilers(body).join('\n').trim();
}

/** Bind the normal reader to the exact opening admitted by this Realm's manager lookup. */
export async function readLinkOpening(
  target: NonNullable<DiscussionClassificationsPage['thread']>,
  realmId: string,
  subject: string,
  signal: AbortSignal,
) {
  const page = await readThreadPage({
    data: { id: target.id, credentialMode: 'session', expectedReaderSubject: subject },
    signal,
  });
  signal.throwIfAborted();
  if (
    'redirect' in page ||
    page.viewerId !== subject ||
    page.publicationPlace?.kind !== 'realm' ||
    page.publicationPlace.id !== realmId ||
    page.realm?.id !== realmId
  )
    return null;
  const { thread } = page;
  const post = thread.firstPost;
  if (
    thread.id !== target.id ||
    thread.boardId !== target.boardId ||
    thread.kind !== 'discussion' ||
    thread.visibility !== 'published' ||
    thread.availability !== 'available' ||
    post.threadId !== target.id ||
    post.visibility !== 'published' ||
    post.availability !== 'available'
  )
    return null;
  if (post.revisionId !== target.openingRevisionId || (thread.title ?? null) !== target.title)
    return { changed: true } as const;
  const author = post.authorId ? page.authors?.[post.authorId] : undefined;
  return {
    changed: false,
    text: openingText(post.body),
    author: bylineIdentity(author)?.name,
    at: thread.publishedAt ?? thread.createdAt,
  } as const;
}

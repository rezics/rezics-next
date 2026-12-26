import { documentText } from '@rezics/document';
import type { FeedItem, FeedPage } from '../../features/pages/home-feed-read';
import { communityAuthor } from './subject-community';
import { conversationAuthor, conversationDiscussion, conversationDiscussionReplies } from './board-conversation';

/** Review all card kinds against the same mounted work, community and collection destinations as Home. */
export function cardReadingItems(page: FeedPage, long = false): FeedItem[] {
  const work = page.feedItems.find((item) => item.source === 'discovery' && item.destination.kind === 'subject')!;
  const review = page.feedItems.find((item) => item.key.kind === 'review')!;
  const collection = page.feedItems.find((item) => item.destination.kind === 'collection')!;
  const realm = page.feedItems.find((item) => item.destination.kind === 'realm')!;
  const continued = page.feedItems.find((item) => item.source === 'continue')!;
  const discussion = conversationDiscussion;
  const { id, createdAt } = discussion;
  const title = long ? '閱讀の記憶 · Les voix du monde · 긴 이름 '.repeat(12) : discussion.title;
  const author = conversationAuthor(discussion.authorId);
  const thread: FeedItem = {
    id: `activity:${id}`,
    source: 'following',
    key: { owner: 'content', kind: 'thread', route: discussion.route, id },
    occurredAt: createdAt,
    summary: {
      id,
      kind: 'discussion',
      title,
      createdAt,
      author: long ? { ...author, displayName: '讀者 · Reader · 독자 '.repeat(15) } : author,
      question: true,
      revision: { postId: discussion.firstPost.id, revisionId: discussion.firstPost.revisionId },
      excerpt: documentText(discussion.firstPost.body),
    },
    destination: { kind: 'thread', id, title },
  };
  const post = conversationDiscussionReplies[1]!;
  const parent = conversationDiscussionReplies.find((entry) => entry.id === post.parentId)!;
  const { displayName: parentName, handle: parentHandle } = conversationAuthor(parent.authorId);
  const reply: FeedItem = {
    id: `activity:${post.id}`,
    source: 'following',
    key: { owner: 'content', kind: 'post', route: post.route, id: post.id },
    occurredAt: post.createdAt,
    summary: {
      id: post.id,
      threadId: id,
      title,
      createdAt: post.createdAt,
      author: conversationAuthor(post.authorId),
      parentContext: {
        kind: 'reply',
        parent: {
          state: 'available',
          id: parent.id,
          revisionId: parent.revisionId,
          createdAt: parent.createdAt,
          author: { id: parent.authorId, displayName: parentName, handle: parentHandle },
          excerpt: documentText(parent.body),
          language: 'en',
          spoiler: false,
        },
      },
      revision: { postId: post.id, revisionId: post.revisionId },
      excerpt: documentText(post.body),
    },
    destination: { kind: 'post', id: post.id, threadId: id, postId: post.id, title },
  };
  const { id: accountId, displayName, handle, kind: accountKind, automated, operatorId } = communityAuthor;
  const account: FeedItem = {
    id: `discovery:accounts:${accountId}`,
    source: 'discovery',
    key: { owner: 'accounts', kind: 'account', route: Number.parseInt(accountId.slice(24, 28), 16), id: accountId },
    occurredAt: null,
    summary: {
      id: accountId,
      displayName,
      handle,
      accountKind,
      automated,
      operatorId,
      avatar: null,
      verifiedAgent: null,
    },
    destination: { kind: 'account', id: accountId, title: displayName },
  };
  return [work, thread, reply, review, collection, account, realm, continued];
}

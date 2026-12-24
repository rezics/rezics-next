import type { NativeHistoryPage } from '../../threads/post-history-context';
import type { ReadingPage } from '../../threads/thread-page';
import type { FakeRoute } from '../fake-modules';
import accounts from '../recorded/thread-history-accounts.json';
import posts from '../recorded/thread-history-posts.json';
import realm from '../recorded/thread-history-realm.json';
import revisionsRecording from '../recorded/thread-history-revisions.json';
import threadRecording from '../recorded/thread-history-thread.json';
import { storyAccountId } from './identities';
import { authoredReadingPage } from './thread-reading-page';

const placeId = realm.realm.realmId;
const thread = { ...threadRecording.thread, placeId } as ReadingPage['thread'];
const { id, firstPost } = thread;
const revisions = revisionsRecording.revisions as NativeHistoryPage['revisions'];
const authors = accounts.accounts.map(({ id, handle, displayName }) => ({ id, handle, displayName, avatar: null }));
const head = threadRecording.thread.firstPost;

function viewer(request: Request): ReadingPage['viewer'] {
  return request.headers.has('authorization') ? { kind: 'account', id: storyAccountId() } : { kind: 'anonymous' };
}

export function authoredHistory(
  request: Request,
  conversation: NativeHistoryPage['page']['conversation'],
  place: NativeHistoryPage['page']['place'],
  head: Pick<NativeHistoryPage['page']['head'], 'authorId' | 'createdAt' | 'revisedAt'> & {
    id: string;
    revisionId: string;
  },
  revisions: NativeHistoryPage['revisions'],
  authors: NativeHistoryPage['page']['authors']['items'],
): NativeHistoryPage {
  return {
    revisions,
    next: null,
    page: {
      viewer: viewer(request),
      conversation,
      place,
      head: {
        postId: head.id,
        revisionId: head.revisionId,
        state: 'current',
        authorId: head.authorId,
        createdAt: head.createdAt,
        revisedAt: head.revisedAt,
      },
      authors: {
        state: 'current',
        retryable: false,
        items: authors,
      },
      mentions: { state: 'current', retryable: false, items: [] },
      subjects: { state: 'current', retryable: false, limit: 4, items: [] },
      reviewScores: { state: 'current', retryable: false, items: [] },
      media: { state: 'current', retryable: false, items: [] },
      actions: { state: 'current', retryable: false, references: [] },
      navigation: {
        exact: revisions.map((revision) => ({ postId: revision.id, revisionId: revision.revisionId })),
        compareToHead: revisions
          .filter((revision) => revision.revisionId !== head.revisionId)
          .map((revision) => ({
            postId: revision.id,
            fromRevisionId: revision.revisionId,
            toRevisionId: head.revisionId,
          })),
      },
      currentness: {
        source: 'current',
        conversation: 'current',
        place: 'current',
        head: 'current',
        authors: 'current',
        mentions: 'current',
        subjects: 'current',
        reviewScores: 'current',
        media: 'current',
        actions: 'current',
      },
      retry: { state: 'none' },
    },
  };
}

function history(request: Request) {
  const { kind, title, authorId, boardId, subjectIds, createdAt } = thread;
  return authoredHistory(
    request,
    { id, kind, title, authorId, boardId, placeId, subjectIds: [...subjectIds], createdAt },
    { id: placeId, kind: 'realm' },
    head,
    revisions,
    authors.map((author) => ({ ...author, state: 'available' })),
  );
}

export const routes: FakeRoute[] = [
  {
    method: 'GET',
    path: `/v1/threads/${id}`,
    story: () => ({ status: 200, thread }),
  },
  {
    method: 'GET',
    path: `/v1/threads/${id}/posts`,
    story: () => posts,
  },
  {
    method: 'GET',
    path: `/v1/threads/${id}/reading-page`,
    story: ({ request }) => {
      const page = authoredReadingPage(thread, [], authors);
      page.viewer = viewer(request);
      return { status: 200, __responseBody: page };
    },
  },
  {
    method: 'GET',
    path: `/v1/posts/${firstPost.id}/revisions`,
    story: ({ request }) => ({ status: 200, ...history(request) }),
  },
  ...revisions.map((post): FakeRoute => ({
    method: 'GET',
    path: `/v1/posts/${firstPost.id}/revisions/${post.revisionId}`,
    story: () => ({ status: 200, post }),
  })),
  {
    method: 'GET',
    path: `/v1/realms/${placeId}`,
    story: () => realm,
  },
  {
    method: 'GET',
    path: '/v1/accounts',
    story: ({ request }) => {
      const ids = new URL(request.url).searchParams.get('ids')?.split(',');
      if (ids?.some((id) => authors.some((author) => author.id === id)))
        return { ...accounts, accounts: accounts.accounts.filter((author) => ids.includes(author.id)) };
    },
  },
];

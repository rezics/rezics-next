import { fromPlainText } from '@rezics/document';
import type { FakeRoute } from '../fake-modules';
import { book, bookEditions, bookId, bookSummary } from '../fixtures/book-showcase';
import {
  atlasReviewEditor,
  bookReviewReaderAuthor,
  withBookReviewAuthor,
  workThreadReadPath,
} from './book-review-fixtures';
import { storyAccountId } from './identities';
import { communityThread } from './subject-community';
import { authoredReadingPage, prepareDiscussionControls } from './thread-reading-page';

export const replyEdition = bookEditions[2]!;
const others = bookEditions.filter((item) => item !== replyEdition).slice(0, 8);
const subjectIds = [book.id, ...others.map((item) => item.id), replyEdition.id];
const base = withBookReviewAuthor(communityThread('discussion'), 2);
export const editionDiscussion = {
  ...base,
  id: bookId(8100),
  title: 'Does the English hardback have extra pages?',
  subjectIds,
  firstPost: {
    ...base.firstPost,
    id: bookId(8101),
    threadId: bookId(8100),
    revisionId: bookId(8102),
    subjectIds,
    body: fromPlainText(
      'The catalogue lists 352 pages. My copy includes an extra map. Which printing is this?',
      'blocks',
    ),
  },
};
const excerpt =
  'The English hardback (ISBN 9784991000027) has 356 pages including the map. Check the imprint and the last numbered page.';
const accepted = {
  ...editionDiscussion.firstPost,
  id: bookId(8103),
  revisionId: bookId(8104),
  authorId: atlasReviewEditor.id,
  createdAt: '2026-10-25T12:01:00.000Z',
  body: fromPlainText(excerpt, 'blocks'),
};
const revised = {
  ...accepted,
  revisionId: bookId(8105),
  revisedAt: '2026-10-26T11:30:00.000Z',
  body: fromPlainText('The publisher now lists two different printings. The paperback has 368 pages.', 'blocks'),
};
export const acceptedEditionReply = { postId: accepted.id, revisionId: accepted.revisionId };
type QuestionVisit = 'edited' | 'withdrawn' | 'cleared';
let visit: { withdrawn: boolean; cleared: boolean; question?: QuestionVisit | undefined } | undefined;
export function prepareReplyExample(question?: QuestionVisit) {
  const current = { withdrawn: false, cleared: false, question };
  visit = current;
  return () => {
    if (visit === current) visit = undefined;
  };
}
export function withdrawEditionReply() {
  if (visit) visit.withdrawn = true;
}
export const hasEditionDiscussion = (id: string) => !!visit && id === replyEdition.id;

export function editionDiscussionRow(): typeof editionDiscussion {
  const card = editionDiscussion.card;
  if (card?.state !== 'current') return editionDiscussion;
  const visible = visit && !visit.withdrawn;
  const row = {
    ...editionDiscussion,
    ...(visit?.question && {
      question: true as const,
      activity: visible
        ? {
            replyStatus: visit.cleared ? ('unaccepted' as const) : ('answered' as const),
            latestReply: { postId: revised.id, at: revised.createdAt },
          }
        : { replyStatus: 'no-replies' as const },
    }),
    card: {
      ...card,
      ...(visible && !visit?.cleared ? { acceptedAnswer: { ...acceptedEditionReply, excerpt } } : {}),
      comments: {
        state: 'current' as const,
        cohort: 'public' as const,
        count: { kind: 'exact' as const, value: visible ? 1 : 0 },
        lastActivityAt: visible ? accepted.createdAt : null,
        source: { epoch: 1, position: '1' },
      },
    },
  };
  return row;
}

export const routes: FakeRoute[] = [
  {
    method: 'GET',
    path: '/v1/subjects/previews',
    story: ({ request }) => {
      const ids = new URL(request.url).searchParams.get('ids')?.split(',');
      if (!visit || !ids?.length || !ids.every((id) => subjectIds.includes(id))) return;
      return {
        status: 200,
        previews: ids.map((original) => ({
          original,
          summary:
            visit?.question && (original === replyEdition.id || original === bookEditions[3]!.id)
              ? { ...bookSummary(original), label: bookSummary(book.id).label }
              : bookSummary(original),
          typeLabel: original === book.id ? 'Book' : 'Edition',
          artwork: [],
        })),
      };
    },
  },
  {
    method: 'GET',
    path: /^\/v1\/posts\/([^/]+)\/revisions\/([^/]+)$/,
    story: ({ match }) => {
      if (!visit || match?.[1] !== accepted.id) return;
      // The feed was readable. Change the decision or disclosure only on arrival at the exact version.
      if (visit.question === 'withdrawn') visit.withdrawn = true;
      if (visit.question === 'cleared') visit.cleared = true;
      const post = [accepted, revised].find((value) => value.revisionId === match[2]);
      return post && !visit.withdrawn ? { status: 200, post } : { status: 404, code: 'not_found' };
    },
  },
  {
    method: 'GET',
    path: workThreadReadPath,
    story: ({ match, request }) => {
      if (!visit || match?.[1] !== editionDiscussion.id) return;
      const thread = editionDiscussionRow();
      const replies = visit.withdrawn ? [] : [revised];
      if (!match[2]) return { status: 200, thread };
      if (match[3])
        return [thread.firstPost, ...replies].some(({ id }) => id === match[3])
          ? { status: 200, cursor: null }
          : { status: 404, code: 'not_found' };
      if (match[2] === '/posts') return { status: 200, posts: [thread.firstPost, ...replies], next: null };
      const page = authoredReadingPage(thread, replies, [
        ...bookReviewReaderAuthor(thread.authorId),
        atlasReviewEditor,
      ]);
      prepareDiscussionControls(page, request.headers.has('authorization') ? storyAccountId() : undefined);
      if (!visit.withdrawn && !visit.cleared) page.acceptedAnswer = { ...acceptedEditionReply, excerpt };
      if (request.headers.has('authorization')) {
        page.viewer = { kind: 'account', id: storyAccountId() };
        page.watch = { state: 'unavailable', retryable: true };
        page.currentness.watch = 'unavailable';
      }
      return { status: 200, __responseBody: page };
    },
  },
];

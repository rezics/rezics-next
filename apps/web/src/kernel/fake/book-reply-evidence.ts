import { fromPlainText, normalizeDocument } from '@rezics/document';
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
// The two printings share a title. The edition evidence changes by one word, well past the preview.
function printingNotes(current: boolean, privateOnly: boolean, register: boolean) {
  const paragraphs = [
    'I checked the English hardback against the imprint and the pagination of my own copy.',
    'The ISBN is 9784991000027.',
    'The jacket shows the harbour in fog. The cloth underneath is blue.',
    'I started with the publisher’s catalogue.',
    'The first blank leaf is glued to the board and carries no number.',
    'The next leaf has only the short title.',
    'Opposite the title page there is a small compass rose.',
    'Look for the translator’s credit directly below the title.',
    'The printing line ends in a two. The type is unusually small.',
    'The colophon names the same printer as the first impression.',
    'The front matter uses lower-case Roman numerals.',
    'The preface starts on the right and occupies six pages.',
    'A separate list of illustrations follows the contents.',
    'The first numbered page begins with a view of the estuary.',
    'Most gatherings contain sixteen pages.',
    'Each chapter starts on a right-hand page.',
    'Blank versos between chapters are counted in sequence.',
    'The two plates near the middle sit on heavier paper.',
    'Their captions appear together on the preceding page.',
    'The last chapter ends before the notes on place names.',
    'The acknowledgements occupy a single page.',
    'The index ends at the entry for the western straits.',
    'Four pages of scale drawings follow the index.',
    'The foldout sits beside those drawings.',
    'A short note beside the key explains how the grid is numbered.',
    'Here is the counting rule that matters for this printing.',
    'The total of 356 pages ' + (current && !privateOnly ? 'excludes' : 'includes') + ' the folded map.',
    'Do not count the rear endpapers twice.',
    'The rear pocket has a triangular opening.',
    'A bookseller’s label sometimes covers the lower edge of the pocket.',
    'The publisher’s name is stamped into the cloth below it.',
    'For a library record, include the printing line as well as the ISBN.',
  ];
  if (register) {
    paragraphs.push(
      'The library accession stamp appears on the title leaf.',
      'Under the jacket the publisher’s device is embossed in gold.',
      'The spine title is set vertically.',
      'The binding has a matching blue headband.',
      'A paper band advertises the revised translation.',
      'Keep the dated sales receipt with the accession record.',
      'The jacket flap lists the other volumes in this series.',
      'The deposit copy carries the same impression number.',
      'The exchange copy has a library binding instead.',
    );
    for (let i = 0; i < 40; i++) {
      paragraphs[i] = (current ? 'Verified' : 'Reported') + ' · ' + paragraphs[i];
    }
    const leaves = Array.from({ length: 44 }, (_, i) => 'leaf ' + (i + 1) + ' at folio ' + (i * 4 + 1));
    paragraphs[34] = [
      current ? 'Verified index of inserted leaves.' : 'Provisional index of inserted leaves.',
      leaves.join(', ') + '.',
      'For cataloguing, the publisher describes this sample as ' +
        (current ? 'stamped' : 'embossed') +
        ' on the spine.',
    ].join(' ');
    paragraphs[26] = [
      'The first count in the supplier’s register was ' + (current ? '350' : '348') + ' pages.',
      'I checked that entry against a copy with its original blue cloth binding and the folded chart in place.',
      'The map is attached to a narrow guard after the final gathering, directly before the rear pocket.',
      'The printer left the back of the chart blank so the ink would not show through the coastline.',
      'The accession slip lists the plates separately, although the printed index includes the captions.',
      'A second librarian independently checked the numbered leaves against the last entry in that index.',
      'The second count in the library register is ' + (current ? '356' : '352') + ' pages.',
      'Use that figure for the second impression only.',
    ].join(' ');
  }
  if (privateOnly) paragraphs.push(current ? 'Hidden ending at the lighthouse' : 'Hidden ending in the harbour');
  let n = 8200;
  const body = structuredClone(fromPlainText(paragraphs.join('\n'), 'blocks', () => bookId(n++)));
  const nodes = body.doc.content!;
  nodes[3]!.content![0]!.marks = [{ type: 'link', attrs: { href: 'https://publisher.example/atlas' } }];
  if (privateOnly) nodes.at(-1)!.content![0]!.marks = [{ type: 'spoiler' }];
  return normalizeDocument(body);
}

type QuestionVisit = 'edited' | 'withdrawn' | 'cleared' | 'changed' | 'decision' | 'lost' | 'spoilers' | 'register';
let visit:
  | {
      comparisons: number;
      unlinked?: string;
      withdrawn: boolean;
      cleared: boolean;
      question?: QuestionVisit | undefined;
    }
  | undefined;
export function prepareReplyExample(question?: QuestionVisit) {
  const current = { comparisons: 0, withdrawn: false, cleared: false, question };
  visit = current;
  return () => {
    if (visit === current) visit = undefined;
  };
}
export function unlinkReplyEdition(id: string) {
  if (visit) visit.unlinked = id;
}
export function withdrawEditionReply() {
  if (visit) visit.withdrawn = true;
}
export const hasEditionDiscussion = (id: string) => !!visit && id === replyEdition.id;

function exampleReply(current: boolean) {
  const post = current ? revised : accepted;
  if (!visit?.question || ['edited', 'withdrawn', 'cleared'].includes(visit.question)) return post;
  return {
    ...post,
    body: printingNotes(current, visit.question === 'spoilers', visit.question === 'register'),
    sha256: (current ? 'b' : 'a').repeat(64),
  };
}

function selectedAnswer() {
  if (!visit || visit.withdrawn || visit.cleared) return;
  if (visit.question === 'decision' && visit.comparisons === 1)
    return { postId: revised.id, revisionId: revised.revisionId, excerpt: null };
  if (visit.question === 'register')
    return {
      ...acceptedEditionReply,
      excerpt: 'Reported · I checked the English hardback against the imprint and the pagination of my own copy.',
    };
  if (visit.question === 'spoilers') return { ...acceptedEditionReply, excerpt: null };
  return {
    ...acceptedEditionReply,
    excerpt:
      visit.question === 'changed' || visit.question === 'lost' || visit.question === 'decision'
        ? 'I checked the English hardback against the imprint and the pagination of my own copy.'
        : excerpt,
  };
}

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
      ...(visible && !visit?.cleared ? { acceptedAnswer: selectedAnswer()! } : {}),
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
      const post =
        match[2] === accepted.revisionId
          ? exampleReply(false)
          : match[2] === revised.revisionId
            ? exampleReply(true)
            : undefined;
      return post && !visit.withdrawn ? { status: 200, post } : { status: 404, code: 'not_found' };
    },
  },
  {
    method: 'GET',
    path: /^\/v1\/posts\/([^/]+)$/,
    story: ({ match }) => {
      if (!visit || match?.[1] !== accepted.id) return;
      visit.comparisons++;
      if ((visit.question === 'lost' || visit.question === 'register') && visit.comparisons > 1) visit.withdrawn = true;
      if (visit.question === 'decision' && visit.comparisons > 1) visit.cleared = true;
      return visit.withdrawn ? { status: 404, code: 'not_found' } : { status: 200, post: exampleReply(true) };
    },
  },
  {
    method: 'GET',
    path: /^\/v1\/threads\/([^/]+)\/accepted-answer$/,
    story: ({ match, request }) => {
      if (!visit || match?.[1] !== editionDiscussion.id) return;
      const writer = request.headers.has('authorization') && storyAccountId() === editionDiscussion.authorId;
      const answer = selectedAnswer();
      const { revisionId, securityRevision } = editionDiscussion.firstPost;
      return {
        status: 200,
        headers: { 'cache-control': 'private, no-store' },
        selectionId: answer || writer ? bookId(8300 + visit.comparisons) : null,
        answer: answer ? { postId: answer.postId, revisionId: answer.revisionId } : null,
        ...(writer && { canChange: true, writerOpening: { revisionId, securityRevision } }),
        ...(writer && visit.question === 'decision' && visit.comparisons > 2 && { canClear: true }),
      };
    },
  },
  {
    method: 'GET',
    path: workThreadReadPath,
    story: ({ match, request }) => {
      if (!visit || match?.[1] !== editionDiscussion.id) return;
      let thread = editionDiscussionRow();
      if (visit.unlinked) {
        const remaining = thread.subjectIds.filter((id) => id !== visit?.unlinked);
        thread = { ...thread, subjectIds: remaining, firstPost: { ...thread.firstPost, subjectIds: remaining } };
      }
      const replies = visit.withdrawn ? [] : [exampleReply(true)];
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
      if (!visit.withdrawn && !visit.cleared) page.acceptedAnswer = selectedAnswer()!;
      if (request.headers.has('authorization')) {
        page.viewer = { kind: 'account', id: storyAccountId() };
        page.watch = { state: 'unavailable', retryable: true };
        page.currentness.watch = 'unavailable';
      }
      return { status: 200, __responseBody: page };
    },
  },
];

import { fromPlainText } from '@rezics/document';
import type { NativeCommunityPage } from '../../features/pages/subject-community';
import {
  bookFixtureReviewQuery,
  bookFixtureSort,
  matchingBookReviews,
  withBookReviewAuthor,
  workThreadReadingPage,
} from '../../kernel/fake/book-review-fixtures';
import { storyAccountId } from '../../kernel/fake/identities';
import { communityThread } from '../../kernel/fake/subject-community';
import { book, bookId, bookRealm, bookSummary } from '../../kernel/fixtures/book-showcase';
import accounts from '../../kernel/recorded/accounts.json';
import { getLocale } from '../../paraglide/runtime.js';
import { QUESTION } from '../../ratings/question-ids';
import { subjectViewHref } from '../../subject/subject-href';
import { PageStory } from '../page';
import { prepareBookVisit } from './book-showcase-story';
import { editions, realmName } from './release-ratings';

const hardcover = editions.targets[0]!;
const threadId = bookId(9760);
export const reviewTitle = 'Who took the last ferry?';
const overall = { questionId: QUESTION, units: 16, revision: 1 };
const citation = { questionId: editions.question.id, units: 0, revision: 3 };

function publishedReview() {
  const base = withBookReviewAuthor(
    communityThread('review', false, { id: hardcover, label: bookSummary(hardcover).label.value }),
    1,
  );
  return {
    ...base,
    id: threadId,
    placeId: bookRealm,
    boardId: bookId(9761),
    title: reviewTitle,
    firstPost: {
      ...base.firstPost,
      id: bookId(9762),
      threadId,
      boardId: bookId(9761),
      revisionId: bookId(9763),
      body: fromPlainText(
        'The hardcover has beautiful maps, but the last chapter switches the names of the two sisters. In the original, the younger one takes the ferry. Here she stays on the pier.',
        'blocks',
      ),
      voteCitation: overall,
      voteCitations: [overall, citation],
    },
  };
}

/** Existing native shapes, scoped to this named place. The paperback has ratings but no review here. */
export function editionReviewRead(
  path: string,
  search: URLSearchParams,
  member: boolean,
  readPage: () => Promise<Response>,
) {
  if (path === '/v1/threads/' + threadId + '/reading-page') {
    const page = workThreadReadingPage(publishedReview(), bookSummary(hardcover));
    const citations = page.reviewContext?.citations;
    if (citations?.state === 'current') {
      const match = citations.items[0]?.citations?.[1];
      if (match?.state === 'available' && match.questionId === citation.questionId) {
        const { id, label, revision, scale, realmId } = editions.question;
        match.currentQuestion = { id, label, revision, scale, realmId };
      }
    }
    if (member) {
      page.viewer = { kind: 'account', id: storyAccountId() };
      page.watch = { state: 'unavailable', retryable: true };
      page.currentness.watch = 'unavailable';
    }
    return Response.json(page);
  }
  const id = editions.targets.find((target) => path === '/v1/subjects/' + target + '/threads');
  if (!id || search.get('kind') !== 'review' || search.get('place') !== bookRealm) return;
  if (!member) return Response.json({ code: 'forbidden' }, { status: 403 });
  const reviewQuery = bookFixtureReviewQuery('review', search);
  const sort = bookFixtureSort(search);
  const matches = matchingBookReviews(id === hardcover ? [publishedReview()] : [], reviewQuery, sort);
  // Retain the regular Book fixture's publication advice, reader and acknowledged query.
  return readPage().then(async (response) => {
    if (!response.ok) return response;
    const page = (await response.json()) as NativeCommunityPage;
    const place = page.context.place;
    if (place.kind !== 'realm' || place.id !== bookRealm || page.context.subject.id !== id)
      return Response.json({ code: 'not_found' }, { status: 404 });
    return Response.json({
      ...page,
      context: { ...page.context, place: { ...place, title: realmName } },
      threads: matches,
      reviewTotal: { state: 'exact', value: matches.length },
    });
  });
}

function route(id: string) {
  const locale = getLocale();
  const label = bookSummary(id, locale).label.value;
  return subjectViewHref({ id, label }, locale, id === book.id ? 'overview' : 'reviews');
}

function openEditionTab(url: URL) {
  const index = editions.targets.findIndex((id) => url.pathname === route(id));
  if (index < 0 || url.searchParams.get('reviewPlace') !== bookRealm) return;
  const tab = new URL('iframe.html', window.location.href);
  tab.searchParams.set('viewMode', 'story');
  tab.searchParams.set('globals', 'locale:' + getLocale());
  tab.searchParams.set('id', 'pages-library-edition-ratings--' + (index === 0 ? 'cited-reviews' : 'no-cited-reviews'));
  tab.searchParams.set('visit', url.pathname + url.search);
  return tab;
}

function prepare() {
  return prepareBookVisit('rich', true);
}

export function EditionReviewStory({ edition }: { edition?: number }) {
  const id = edition === undefined ? book.id : editions.targets[edition]!;
  const path = route(id);
  const visit = new URLSearchParams(window.location.search).get('visit');
  const direct = path + '?reviewPlace=' + bookRealm + '&ratingQuestionId=' + editions.question.id;
  if (edition !== undefined && visit && !visit.startsWith(path + '?'))
    throw new Error('Unexpected edition destination');
  return (
    <PageStory
      visitor="Signed In"
      accountId={accounts.accounts[0]!.id}
      credentialMode="session"
      audienceFixture="book"
      ratingsFixture="book-showcase-ratings"
      prepareFixture={prepare}
      previewNewTabs={openEditionTab}
      path={edition === undefined ? path : (visit ?? direct)}
    />
  );
}

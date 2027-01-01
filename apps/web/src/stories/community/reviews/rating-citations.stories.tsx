import { visitedPageName } from '../../support/visited-page-name';
import { chooseSelectOptionByName } from '../../support/select-option';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { BOOK_REVIEW_QUESTION_ID, PAGE_GLOBAL_CONTEXT, reviewTagIds, rankReviewThemes } from '@rezics/composition';
import { expect, userEvent, waitFor, within } from 'storybook/test';
import { documentText, fromPlainText, subjectDefinition, subjectExtension, normalizeDocument } from '@rezics/document';
import { entityPickerMessages } from '../../../../../../packages/ui/src/components/entity-picker-messages';
import { uiCopyLocale } from '../../../../../../packages/ui/src/i18n/copy';
import { storyKernelOrigin } from '../../../../.storybook/kernel-origin';
import accountRecording from '../../../kernel/recorded/accounts.json';
import realmRecording from '../../../kernel/recorded/realm.json';
import threadRecording from '../../../kernel/recorded/thread.json';
import subjectRecording from '../../../kernel/recorded/subject.json';
import { communityRegionAnchor, subjectPublicationHref } from '../../../features/pages/subject-community-navigation';
import { newGameReviewId, prepareGameShowcase } from '../../../kernel/fake/game-showcase';
import { game, gameSummary } from '../../../kernel/fixtures/game-showcase';
import { subjectViewHref } from '../../../subject/subject-href';
import { authoredReadingPage, prepareLinkedDiscussion } from '../../../kernel/fake/thread-reading-page';
import { communityCurrentEntry, communityThread, communityThreadPage } from '../../../kernel/fake/subject-community';
import {
  bookFixtureReviewQuery,
  bookFixtureSort,
  matchingBookReviews,
} from '../../../kernel/fake/book-review-fixtures';
import { m } from '../../../paraglide/messages.js';
import { getLocale } from '../../../paraglide/runtime.js';
import { recordedUnits } from '../../../threads/review-rating-display';
import type { ReadingPage } from '../../../threads/thread-page';
import type { RevisePostInput, VoteCitation } from '../../../threads/post-writes';
import { threadLocation } from '../../../threads/thread-href';
import { PageStory } from '../../page';
import { prepareReplyVisit } from '../../support/linked-replies';
import { reviewMembership } from '../../support/review-membership';

const workId = subjectRecording.subject.id;
const subject = { id: workId, label: subjectRecording.subject.labels.en };
const reviewer = threadRecording.thread.authorId;
const reviewerIdentity = accountRecording.accounts.find((account) => account.id === reviewer)!;
const initialText = 'The quiet conversations between the two travellers carry the ending.';
const reviewTitle = 'The conversations that stayed with me';
const questions = [
  {
    id: '019384da-715b-7000-8000-000000000001',
    label: 'Character development',
    realmId: '019384da-715b-7000-8000-000000000011',
    realmLabel: 'Character Readers Guild',
    units: 8,
    revision: 3,
  },
  {
    id: '019384da-715b-7000-8000-000000000002',
    label: 'Narrative pacing',
    realmId: '019384da-715b-7000-8000-000000000012',
    realmLabel: 'Narrative Workshop',
    units: 6,
    revision: 4,
  },
] as const;
const scale = { min: 0, max: 10, displayStep: 1 };
const citations: VoteCitation[] = questions.map(({ id: questionId, units, revision }) => ({
  questionId,
  units,
  revision,
}));

const realmNames = [
  'Readers of illustrated editions',
  'Japanese Literature Translation Group',
  'Workshop for comparing works across two translations',
  'Library reading circle',
];
const questionNames = [
  'How would you rate the narrative structure?',
  'How well do the illustrations and text work together?',
  'How would you compare the pacing across the chapters?',
];
const directoryId = (index: number) => '019384da-715b-7000-8001-' + String(index).padStart(12, '0');
const directoryPageSize = 20;
const directorySize = 2 * directoryPageSize + 1;
const manyRealms = [
  ...questions.map((row) => ({ realmId: row.realmId, name: row.realmLabel })),
  ...Array.from({ length: directorySize - questions.length }, (_, index) => ({
    realmId: directoryId(index),
    name: realmNames[index % realmNames.length] + ' ' + (index + 1),
  })),
];
const manyQuestions = Array.from({ length: 3 * directoryPageSize + 1 }, (_, index) => ({
  id: directoryId(1000 + index),
  label: questionNames[index % questionNames.length] + ' ' + (index + 1),
  grain: index >= 2 * directoryPageSize && index < 3 * directoryPageSize ? 'release' : 'work',
  scale,
  lifecycle: { state: 'active', revision: 1 },
  revision: 1,
}));

function fixtureDirectoryPage<Row>(rows: Row[], search: URLSearchParams, directory: string, size = directoryPageSize) {
  const cursor = search.get('cursor');
  const match = cursor?.startsWith(directory + '/')
    ? /^([1-9][0-9]*)[+]==$/.exec(cursor.slice(directory.length + 1))
    : null;
  const offset = match ? Number(match[1]) : 0;
  if (cursor !== null && (!match || offset >= rows.length || offset % size !== 0)) return null;
  const end = offset + size;
  return { rows: rows.slice(offset, end), next: end < rows.length ? directory + '/' + end + '+==' : null };
}

type Revision = Pick<RevisePostInput, 'title' | 'body' | 'voteCitations' | 'reviewTagIds'>;
const themeExamples = ['Friendship', 'Illustrations', 'Narrative voice', 'Memory', 'Translation'].map(
  (name, index) => ({
    id: directoryId(2020 + index),
    name,
  }),
);
// One review names five Concepts and embeds two more. Its seventh theme is the ninth Memory in Search.
const memories = [
  themeExamples[3]!,
  ...Array.from({ length: 8 }, (_, index) => ({ id: directoryId(2032 + index), name: 'Memory' })),
];
const themeDirectory = [...themeExamples, ...memories.slice(1)];
function withConcepts(links: typeof themeExamples) {
  const body = structuredClone(fromPlainText(initialText + ' ', 'blocks'));
  for (const { id, name } of links) {
    body.doc.content![0]!.content!.push({
      type: 'extensionInline',
      attrs: {
        id: name.toLowerCase(),
        version: '1',
        definition: subjectDefinition,
        payload: { subjectId: id, label: name },
        fallback: name,
      },
    });
  }
  return normalizeDocument(body);
}

function themeSuggestions(search: URLSearchParams, concepts: typeof themeExamples) {
  const text = search.get('q')?.toLowerCase() ?? '';
  const exact = search.get('match');
  const page = search.get('page') === '1';
  const matches = concepts.filter(({ id, name }) => (exact ? id === exact : name.toLowerCase().includes(text)));
  const result = fixtureDirectoryPage(matches, search, 'themes/' + encodeURIComponent(text), 8);
  if (!result || (!page && search.has('cursor'))) return new Response(null, { status: 400 });
  return Response.json({
    types: { 'skos:Concept': { en: 'Concept', 'zh-Hant': '概念' } },
    subjects: result.rows.map(({ id, name }) => ({
      id,
      type: 'skos:Concept',
      labels: { en: name },
      facts: {},
      summary: null,
    })),
    ...(exact || page ? { next: result.next } : {}),
  });
}

let revision: Revision | undefined;
let submission: { placeId: string; subjectId: string; voteCitation?: VoteCitation } | undefined;

const standardQuestion = {
  id: BOOK_REVIEW_QUESTION_ID,
  label: 'Overall rating',
  grain: 'work',
  scale: { min: 0, max: 20, displayStep: 1 },
  lifecycle: { state: 'active', revision: 1 },
  revision: 1,
};
const recordedRating = { questionId: BOOK_REVIEW_QUESTION_ID, units: 14, revision: 2 };
const laterRating = { ...recordedRating, units: 17, revision: 3 };

let refusedLabel = false;

type Scenario =
  | 'interrupted'
  | 'default'
  | 'large'
  | 'themes'
  | 'changed'
  | 'filtered'
  | 'refused'
  | 'discover'
  | 'uncounted';

function installFixture(scenario: Scenario = 'default') {
  const discovery = scenario === 'discover' || scenario === 'uncounted';
  const refused = scenario === 'refused';
  const filtered = scenario === 'filtered' || refused || discovery;
  refusedLabel = false;
  const large = scenario === 'large' || filtered;
  const themes = scenario === 'themes' || discovery;
  const concepts = discovery ? themeDirectory : themeExamples;
  const links = themeExamples.slice(0, discovery ? 2 : 1);
  let interrupted = scenario === 'interrupted';
  const changed = scenario === 'changed' || large || interrupted;
  const openingScores = changed ? [recordedRating, citations[filtered ? 0 : 1]!] : [...citations];
  let author = discovery ? [...themeExamples.slice(2), memories[1]!, memories[8]!] : themeExamples.slice(0, 2);
  let version = 0;
  revision = undefined;
  submission = undefined;
  const base = threadRecording.thread as unknown as ReadingPage['thread'];
  if (base.firstPost.availability !== 'available') throw new Error('Expected an available recorded opening post');
  const thread = {
    ...base,
    placeId: filtered ? questions[1].realmId : PAGE_GLOBAL_CONTEXT,
    title: reviewTitle,
    kind: 'review' as const,
    subjectIds: [workId],
    firstPost: {
      ...base.firstPost,
      authorId: reviewer,
      availability: 'available' as const,
      title: reviewTitle,
      body: themes ? withConcepts(links) : fromPlainText(initialText, 'blocks'),
      subjectIds: [workId],
      voteCitation: openingScores[0] as VoteCitation | null,
      voteCitations: openingScores,
    },
  };
  const automatic = () =>
    links.filter((link) =>
      thread.firstPost.body.doc.content?.some(
        (node) =>
          !node.attrs?.conceal &&
          node.content?.some((child) => {
            const preview = subjectExtension(child);
            return (
              preview &&
              'subjectId' in preview &&
              preview.subjectId === link.id &&
              !child.marks?.some((mark) => mark.type === 'spoiler')
            );
          }),
      ),
    );
  const currentQuestion = (row: (typeof questions)[number]) => ({
    id: row.id,
    label: row.label,
    scale,
    revision: 1,
    realmId: row.realmId,
  });
  const workQuestion = (row: (typeof questions)[number]) => ({
    ...currentQuestion(row),
    grain: 'work',
    meaning: row.id === questions[0].id ? 'How believable is the lead character’s change?' : row.label,
    lifecycle: { state: 'active', revision: 1 },
  });
  const first = workQuestion(questions[0]);
  // The saved answer shares its caption with a different question on the final Realm page.
  const guildQuestions = [
    ...Array.from({ length: directoryPageSize }, (_, index) => ({
      ...first,
      id: directoryId(4000 + index),
      label: 'Character arc ' + String(index + 1).padStart(2, '0'),
      meaning: 'How effective is this arc?',
    })),
    { ...first, id: '019384da-715a-7000-8000-000000000001', meaning: 'How convincing is the supporting cast?' },
    first,
  ];
  const reader = {
    id: reviewer,
    displayName: reviewerIdentity.displayName,
    handle: reviewerIdentity.handle,
    avatar: null,
  };
  const releaseReplies = prepareReplyVisit(reader, [thread.id]);
  const previous = globalThis.fetch;
  const recorded = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const request = new Request(input, init);
    const { origin, pathname, searchParams } = new URL(request.url);
    if (
      pathname === '/api/search/suggestions' &&
      searchParams.get('filter') === JSON.stringify({ type: { in: ['skos:Concept'] } })
    )
      return themeSuggestions(searchParams, concepts);
    if (origin !== storyKernelOrigin) return previous(input, init);
    if (themes && pathname === '/v1/subjects/previews') {
      const ids = searchParams.get('ids')?.split(',');
      if (ids?.every((id) => links.some((link) => link.id === id)))
        return Response.json({
          previews: links
            .filter((link) => ids.includes(link.id))
            .map(({ id, name }) => ({
              original: id,
              summary: { id, label: { value: name }, types: ['skos:Concept'], cover: null },
              artwork: [],
            })),
        });
    }
    if (request.method === 'GET') {
      if (
        scenario === 'discover' &&
        pathname === `/v1/accounts/${reviewer}/threads` &&
        request.headers.has('authorization') &&
        searchParams.get('kind') === 'review' &&
        searchParams.get('reviewSubjectId') === workId &&
        !searchParams.has('reviewPlaceId')
      ) {
        const next = 'reviews/next+==';
        if (!searchParams.has('cursor')) return Response.json({ threads: [], next });
        if (searchParams.get('cursor') !== next) return new Response(null, { status: 400 });
        return Response.json({ threads: [thread], next: null });
      }
      if (
        pathname === `/v1/subjects/${workId}/threads` &&
        searchParams.get('place') === thread.placeId &&
        searchParams.get('kind') === 'review'
      ) {
        const ids = reviewTagIds(
          author.map((tag) => tag.id),
          automatic().map((tag) => tag.id),
        );
        const selected = searchParams.get('reviewTagId');
        const name = (id: string) => concepts.find((item) => item.id === id)?.name;
        const total = searchParams.get('reviewTotal') === '1' && !searchParams.get('cursor');
        const ranked = () => rankReviewThemes(new Map([...ids].map((id) => [id, 1])), name);
        if (filtered) {
          const reviewQuery = bookFixtureReviewQuery('review', searchParams);
          const sort = bookFixtureSort(searchParams);
          const row = communityThread('review', false, subject);
          const published = {
            ...row,
            ...thread,
            firstPost: { ...row.firstPost, ...thread.firstPost },
          };
          const { reviewTagId, ...criteria } = reviewQuery ?? {};
          const matches = !reviewTagId || (discovery && ids.has(reviewTagId));
          const rows = matchingBookReviews(matches ? [published] : [], criteria, sort);
          const incomplete = scenario === 'uncounted';
          return Response.json({
            ...communityThreadPage(
              'review',
              subject,
              rows,
              null,
              thread.placeId,
              communityCurrentEntry('review', subject, thread.placeId, 'denied'),
              questions[1].realmLabel,
            ),
            reviewQuery,
            sort,
            ...(total
              ? { reviewTotal: incomplete ? { state: 'incomplete' } : { state: 'exact', value: rows.length } }
              : {}),
            ...(selected
              ? { selectedReviewTagName: name(selected) }
              : discovery && total && !incomplete && rows.length
                ? { reviewTags: ranked() }
                : {}),
          });
        }
        const rows = themes && (!selected || ids.has(selected)) ? [thread] : [];
        const page = communityThreadPage(
          'review',
          subject,
          rows,
          null,
          PAGE_GLOBAL_CONTEXT,
          communityCurrentEntry(
            'review',
            subject,
            PAGE_GLOBAL_CONTEXT,
            request.headers.has('authorization') ? 'allowed' : 'sign-in',
          ),
        );
        if (!themes) return Response.json(page);
        const reviewTags = ranked();
        return Response.json({
          ...page,
          ...(total ? { reviewTotal: { state: 'exact', value: rows.length } } : {}),
          ...(selected
            ? { reviewQuery: { reviewTagId: selected }, selectedReviewTagName: name(selected) }
            : total && reviewTags.length
              ? { reviewTags }
              : {}),
        });
      }
      if (
        pathname === `/v1/publication-places/${PAGE_GLOBAL_CONTEXT}/slow-mode` &&
        searchParams.get('kind') === 'review'
      )
        return Response.json({
          intervalSeconds: 0,
          retryAt: null,
          nextEligibleAt: null,
          canChange: false,
          exempt: false,
          admissionState: 'ready',
          retryAfterSeconds: 0,
        });
      if (pathname === `/v1/threads/${thread.id}/watch`) return Response.json({ watching: false });
      if (pathname === '/v1/rating-questions') {
        const realm = searchParams.get('realm');
        if (realm === first.realmId && (refused || !request.headers.has('authorization')))
          return Response.json({ code: 'forbidden' }, { status: 403 });
        const prefix = searchParams.get('prefix')?.normalize('NFKC').toLowerCase() ?? '';
        if ((realm && searchParams.get('grain') !== 'work') || (!realm && (prefix || searchParams.has('grain'))))
          return new Response(null, { status: 400 });
        const pool = realm
          ? large && realm === first.realmId
            ? guildQuestions
            : questions.filter((row) => row.realmId === realm).map(workQuestion)
          : large
            ? manyQuestions
            : [];
        const page = fixtureDirectoryPage(
          pool.filter(({ label }) => label.toLowerCase().startsWith(prefix)),
          searchParams,
          realm ? 'questions-' + realm + '-' + encodeURIComponent(prefix) : 'questions',
        );
        return page
          ? Response.json({ ratingQuestions: page.rows, next: page.next })
          : new Response(null, { status: 400 });
      }
      if (pathname === '/v1/me/realms') {
        const page = fixtureDirectoryPage(
          large ? manyRealms : questions.map((row) => ({ realmId: row.realmId, name: row.realmLabel })),
          searchParams,
          'realms',
        );
        return page
          ? Response.json({ items: page.rows.map((row) => reviewMembership(row.realmId, row.name)), next: page.next })
          : new Response(null, { status: 400 });
      }
      const realm = questions.find((row) => pathname === `/v1/realms/${row.realmId}`);
      if (realm)
        return Response.json({ realm: { ...realmRecording.realm, realmId: realm.realmId, title: realm.realmLabel } });
      if (changed && pathname === `/v1/rating-questions/${BOOK_REVIEW_QUESTION_ID}`)
        return Response.json(standardQuestion);
      const byId = ({ id }: { id: string }) => pathname === `/v1/rating-questions/${id}`;
      const global = large && manyQuestions.find(byId);
      if (global) return Response.json(global);
      // A readable criterion still has a name when no opening has cited it.
      const question = (large && guildQuestions.find(byId)) || questions.map(workQuestion).find(byId);
      if (question) {
        // The review response was admitted before access to the question's current label changed.
        if (refused || !request.headers.has('authorization')) {
          refusedLabel = true;
          return Response.json({ code: 'forbidden' }, { status: 403 });
        }
        return Response.json(question);
      }
      if (pathname.startsWith(`/v1/subjects/${workId}/ratings/`) && pathname.endsWith('/vote')) {
        if (interrupted && pathname.endsWith('/' + laterRating.questionId + '/vote')) {
          interrupted = false;
          return new Response(null, { status: 503 });
        }
        const answers = changed ? [laterRating, ...citations] : citations;
        const vote = answers.find((row) => pathname === `/v1/subjects/${workId}/ratings/${row.questionId}/vote`);
        return vote
          ? Response.json({
              units: vote.units,
              revision: vote.revision,
              audience: 'private',
              at: vote === laterRating ? '2026-11-01T10:00:00Z' : '2026-10-21T10:00:00Z',
            })
          : new Response(null, { status: 404 });
      }
      if (pathname === `/v1/threads/${thread.id}`) return Response.json({ thread });
      if (pathname === `/v1/threads/${thread.id}/reading-page`) {
        const page = authoredReadingPage(thread, [], [reader]);
        prepareLinkedDiscussion(request, page);
        const source = { threadId: thread.id, postId: thread.firstPost.id, revisionId: thread.firstPost.revisionId };
        const items = thread.firstPost.voteCitations.map((vote) => ({
          state: 'available',
          questionId: vote.questionId,
          units: vote.units,
          voteRevision: vote.revision,
          metadata: { state: 'unavailable' },
          ...(vote.questionId !== BOOK_REVIEW_QUESTION_ID
            ? { currentQuestion: currentQuestion(questions.find((row) => row.id === vote.questionId)!) }
            : {}),
        }));
        return Response.json({
          ...page,
          viewer: { kind: 'account', id: reviewer },
          watch: { state: 'current', watching: false },
          currentness: { ...page.currentness, watch: 'current' },
          reviewContext: {
            source,
            ...(themes && request.headers.has('authorization') ? { themes: { author, automatic: automatic() } } : {}),
            target: {
              state: 'available',
              subject: {
                id: workId,
                kind: subjectRecording.subject.type,
                label: { value: subjectRecording.subject.labels.en, language: 'en' },
              },
            },
            citations: {
              state: 'current',
              items: [
                {
                  postId: source.postId,
                  sourceRevisionId: source.revisionId,
                  citation: items[0] ?? { state: 'absent' },
                  ...(items.length > 1 ? { citations: items } : {}),
                },
              ],
            },
          },
        });
      }
    }
    if (request.method === 'POST' && pathname === '/v1/threads') {
      submission = (await request.json()) as typeof submission;
      return Response.json({ existingThreadId: thread.id }, { status: 409 });
    }
    if (request.method === 'POST' && pathname === `/v1/posts/${thread.firstPost.id}/revisions`) {
      revision = (await request.json()) as Revision;
      thread.title = revision.title ?? thread.title;
      thread.firstPost.title = thread.title;
      thread.firstPost.body = revision.body;
      thread.firstPost.revisionId = directoryId(3000 + version++);
      if (revision.voteCitations) {
        thread.firstPost.voteCitation = revision.voteCitations[0] ?? null;
        thread.firstPost.voteCitations = revision.voteCitations;
      }
      if (revision.reviewTagIds) author = revision.reviewTagIds.map((id) => concepts.find((item) => item.id === id)!);
      return Response.json({ post: thread.firstPost });
    }
    return previous(input, init);
  }) as typeof fetch;
  globalThis.fetch = recorded;
  return () => {
    if (globalThis.fetch === recorded) globalThis.fetch = previous;
    releaseReplies();
  };
}

const fixtures = {
  default: installFixture,
  large: () => installFixture('large'),
  filtered: () => installFixture('filtered'),
  discover: () => installFixture('discover'),
  uncounted: () => installFixture('uncounted'),
  refused: () => installFixture('refused'),
  themes: () => installFixture('themes'),
  changed: () => installFixture('changed'),
  interrupted: () => installFixture('interrupted'),
};

function ReviewStory({ edit, scenario = 'default' }: { edit?: boolean; scenario?: keyof typeof fixtures }) {
  const locale = getLocale();
  const reviews = subjectViewHref(subject, locale, 'reviews') + '?reviewPlace=' + questions[1].realmId;
  const criterion = '&ratingQuestionId=' + questions[0].id;
  const entry =
    scenario === 'discover' || scenario === 'uncounted'
      ? reviews + '&q=conversations&sort=oldest' + (scenario === 'uncounted' ? '&stars=7' : criterion)
      : scenario === 'filtered' || scenario === 'refused'
        ? reviews + criterion
        : edit
          ? threadLocation(locale, { id: threadRecording.thread.id, title: reviewTitle })
          : `/${locale}/subjects/${workId}/publish/${PAGE_GLOBAL_CONTEXT}/review`;
  return (
    <PageStory
      visitor="Signed In"
      accountId={reviewer}
      credentialMode="session"
      path={entry}
      prepareFixture={fixtures[scenario]}
    />
  );
}

const meta = {
  title: 'Community/Reviews/Rating Citations',
  id: 'pages-community-review-rating-citations',
  parameters: { layout: 'fullscreen' },
} satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;

function selectedRow(canvas: HTMLElement, label: string) {
  const row = within(canvas)
    .queryAllByRole('button', { name: m.review_rating_remove() })
    .map((button) => button.closest('li'))
    .find((item) => item?.textContent?.includes(label));
  if (!row) throw new Error(`Expected a selected rating for ${label}`);
  return within(row);
}

function preparePrivateRating() {
  const release = prepareGameShowcase('small-community');
  const { id, handle, displayName } = accountRecording.accounts[0]!;
  const releaseReplies = prepareReplyVisit({ id, handle, displayName, avatar: null }, [newGameReviewId()]);
  return () => {
    releaseReplies();
    release();
  };
}

export const Create: StoryObj<{ work: 'Harbour Lights' | 'The Little Prince' }> = {
  name: 'Write a review with a saved rating',
  args: { work: 'Harbour Lights' },
  argTypes: { work: { options: ['Harbour Lights', 'The Little Prince'], control: 'select' } },
  parameters: {
    docs: {
      description: {
        story:
          'Harbour Lights has a private 8.5. Publish a review with or without that score, then return to the game through the work link. Choose The Little Prince in Controls for two Realm ratings and an existing review.',
      },
    },
  },
  render: ({ work }) => {
    if (work === 'The Little Prince') return <ReviewStory />;
    const locale = getLocale();
    const subject = { id: game.id, label: gameSummary(game.id, locale).label.value };
    const returnTo = `${subjectViewHref(subject, locale, 'overview')}#${communityRegionAnchor('reviews')}`;
    return (
      <PageStory
        visitor="Signed In"
        accountId={accountRecording.accounts[0]!.id}
        credentialMode="session"
        prepareFixture={preparePrivateRating}
        ratingsFixture="subject-ratings-global"
        path={subjectPublicationHref({
          locale,
          subjectId: game.id,
          placeId: PAGE_GLOBAL_CONTEXT,
          kind: 'review',
          returnTo,
        })}
      />
    );
  },
};

export const IncludeRealmScores: Story = {
  tags: ['!dev', 'interaction'],
  render: () => <ReviewStory />,
  async play({ canvasElement }) {
    const ui = within(canvasElement);
    const title = await ui.findByRole('textbox', { name: m.thread_title_label() });
    await userEvent.type(title, reviewTitle);
    const body = canvasElement.querySelector<HTMLElement>('[contenteditable="true"][role="textbox"]')!;
    await userEvent.click(body);
    await userEvent.keyboard(initialText);
    const other = await ui.findByRole('button', { name: m.review_rating_cite_others() });
    for (const question of questions) {
      await userEvent.click(other);
      const screen = within(canvasElement.ownerDocument.body);
      const picker = within(await screen.findByRole('dialog', { name: m.review_rating_cite_others() }));
      await chooseSelectOptionByName(
        await picker.findByRole('combobox', { name: m.review_rating_source() }),
        question.realmLabel,
      );
      await picker.findByText(question.label, { exact: true });
      await expect(picker.queryByRole('combobox', { name: m.home_question_label() })).not.toBeInTheDocument();
      const cite = await picker.findByRole('button', { name: m.review_rating_cite({ units: `${question.units}/10` }) });
      await userEvent.click(cite);
      await waitFor(() => expect(selectedRow(canvasElement, question.label).getByRole('button')).toBeEnabled());
      await waitFor(() => expect(screen.queryByRole('dialog', { name: m.review_rating_cite_others() })).toBeNull());
      await waitFor(() => expect(selectedRow(canvasElement, question.label).getByText(question.label)).toHaveFocus());
    }
    await userEvent.click(selectedRow(canvasElement, questions[0].label).getByRole('button'));
    await waitFor(() => expect(other).toHaveFocus());
    await expect(ui.getAllByRole('button', { name: m.review_rating_remove() })).toHaveLength(1);
    await expect(selectedRow(canvasElement, questions[1].label).getByRole('button')).toBeEnabled();
    await userEvent.click(ui.getByRole('button', { name: m.thread_review_publish() }));
    const existing = await ui.findByRole('link', { name: m.thread_review_existing() });
    await expect(existing).toHaveAttribute('target', '_blank');
    await expect(existing.closest('[data-slot="publication-actions"]')).not.toBeNull();
    await expect(submission).toMatchObject({
      placeId: PAGE_GLOBAL_CONTEXT,
      subjectId: workId,
      voteCitation: citations[1],
    });
    await expect(ui.queryByRole('button', { name: m.thread_review_publish() })).toBeNull();
    await userEvent.click(ui.getByRole('button', { name: m.thread_portable_close() }));
    await waitFor(() => expect(ui.getByRole('button', { name: m.thread_review_publish() })).toBeEnabled());
    await expect(title).toHaveValue(reviewTitle);
    await expect(body).toHaveTextContent(initialText);
  },
};

export const AuthorThemes: Story = {
  render: () => <ReviewStory edit scenario="themes" />,
  parameters: {
    docs: {
      description: {
        story:
          'Edit the opening. Friendship comes from both the author and a Concept preview. Clear the selection, save and reopen, or try Memory in theme search.',
      },
    },
  },
};

export const ChangedAnswer: Story = {
  parameters: {
    docs: {
      description: {
        story:
          'Edit the opening review. Compare the published 7/10 with the saved 8.5/10 and check Narrative pacing. Remove a citation and find the saved answer again under Narrative Workshop.',
      },
    },
  },
  render: () => <ReviewStory edit scenario="changed" />,
};

async function editOpening(canvasElement: HTMLElement) {
  const article = canvasElement.querySelector<HTMLElement>(`[id="post-${threadRecording.thread.firstPost.id}"]`)!;
  await userEvent.click(
    await within(article).findByRole('button', { name: `${m.thread_content_more_actions()}: ${reviewTitle}` }),
  );
  const screen = within(canvasElement.ownerDocument.body);
  await userEvent.click(await screen.findByText(m.thread_content_edit(), { exact: true }));
  const save = await within(article).findByRole('button', { name: m.thread_edit_save() });
  const body = await within(article).findByRole('textbox', { name: m.thread_review_body() });
  return { save, body };
}

export const CompareSavedAnswer: Story = {
  name: 'Compare the published score with the latest saved answer',
  render: () => <ReviewStory edit scenario="changed" />,
  play: async ({ canvasElement }) => {
    await within(canvasElement).findByRole('region', { name: m.thread_review_details_heading() });
    await editOpening(canvasElement);
    const rating = await waitFor(() => selectedRow(canvasElement, standardQuestion.label));
    await userEvent.click(rating.getByText(m.library_my_ratings_review_original()));
    const replace = await rating.findByRole('button', { name: m.review_rating_replace() });
    replace.scrollIntoView({ block: 'nearest', behavior: 'instant' });
  },
};

export const InterruptedComparison: Story = {
  tags: ['!dev', 'interaction'],
  render: () => <ReviewStory edit scenario="interrupted" />,
  play: async ({ canvasElement }) => {
    await within(canvasElement).findByRole('region', { name: m.thread_review_details_heading() });
    await editOpening(canvasElement);
    const rating = await waitFor(() => selectedRow(canvasElement, standardQuestion.label));
    const disclosure = rating.getByText(m.library_my_ratings_review_original());
    await userEvent.click(disclosure);
    const retry = await rating.findByRole('button', { name: m.thread_review_vote_retry() });
    retry.focus();
    await userEvent.keyboard('{Enter}');
    expect(await rating.findByRole('button', { name: m.review_rating_replace() })).toBeVisible();
    expect(disclosure).toHaveFocus();
  },
};

export const ChangeDraftCitations: Story = {
  tags: ['!dev', 'interaction'],
  render: () => <ReviewStory edit scenario="changed" />,
  async play({ canvasElement }) {
    const ui = within(canvasElement);
    const published = within(await ui.findByRole('region', { name: m.thread_review_details_heading() }));
    const { body } = await editOpening(canvasElement);
    const draft = within(ui.getByRole('group', { name: m.review_rating_draft() }));
    const pacing = questions[1];
    const units = recordedUnits(pacing.units, getLocale());
    await draft.findByText(standardQuestion.label);
    const rating = selectedRow(canvasElement, standardQuestion.label);
    const current = new Intl.NumberFormat(getLocale()).format(8.5) + '/10';
    await expect(published.getByText(m.review_rating_published())).toBeVisible();
    await expect(rating.getByText('7/10')).toBeVisible();
    await userEvent.click(rating.getByText(m.library_my_ratings_review_original()));
    await userEvent.click(
      await rating.findByRole('button', {
        name: m.review_rating_replace(),
        description: standardQuestion.label + ' ' + m.review_rating_saved({ value: current }),
      }),
    );
    await expect(rating.getByText(current)).toBeVisible();
    const custom = selectedRow(canvasElement, pacing.label);
    await userEvent.click(custom.getByText(m.library_my_ratings_review_original()));
    await expect(await custom.findByText(m.review_rating_saved({ value: '6/10' }))).toBeVisible();
    await expect(custom.getByText(units)).toBeVisible();
    await expect(custom.queryByRole('button', { name: m.review_rating_replace() })).toBeNull();
    await userEvent.click(
      custom.getByRole('button', { name: m.review_rating_remove(), description: /Narrative pacing/ }),
    );
    const choose = draft.getByRole('button', { name: m.review_rating_choose() });
    await waitFor(() => expect(choose).toHaveFocus());
    await expect(draft.queryByText(pacing.label)).toBeNull();
    await expect(rating.getByText(current)).toBeVisible();
    await expect(published.getByText('7 / 10')).toBeVisible();
    await expect(published.getByText(units)).toBeVisible();
    await expect(body).toHaveTextContent(initialText);
    await userEvent.click(choose);
    const picker = within(
      await within(canvasElement.ownerDocument.body).findByRole('dialog', { name: m.review_rating_choose() }),
    );
    const source = await picker.findByRole('combobox', { name: m.review_rating_source() });
    picker.getByRole('button', { name: m.post_sections_close() }).focus();
    await userEvent.tab();
    // The phone sheet includes a keyboard scroll stop before the picker.
    if (canvasElement.ownerDocument.activeElement?.matches('[data-slot="bottom-sheet-body"]')) await userEvent.tab();
    await expect(source).toHaveFocus();
    await chooseSelectOptionByName(source, pacing.realmLabel);
    await expect(await picker.findByRole('button', { name: m.review_rating_cite({ units: '6/10' }) })).toBeEnabled();
    await expect(revision).toBeUndefined();
  },
};

export const Edit: Story = {
  render: () => <ReviewStory edit />,
  async play({ canvasElement }) {
    const ui = within(canvasElement);
    await ui.findByRole('heading', { level: 1, name: reviewTitle });
    const context = await ui.findByRole('region', { name: m.thread_review_details_heading() });
    for (const question of questions) {
      const row = within(context).getByText(question.label, { exact: true }).closest('li')!;
      await expect(within(row).getByText(recordedUnits(question.units, getLocale()))).toBeVisible();
    }
    await expect(context.querySelector('details')).toBeNull();
    const { save, body } = await editOpening(canvasElement);
    await expect(body).toHaveTextContent(initialText);
    await expect(ui.getAllByRole('button', { name: m.review_rating_remove() })).toHaveLength(2);
    await userEvent.click(selectedRow(canvasElement, questions[0].label).getByRole('button'));
    await expect(ui.getAllByRole('button', { name: m.review_rating_remove() })).toHaveLength(1);
    const retained = selectedRow(canvasElement, questions[1].label);
    await expect(retained.getByRole('button')).toBeEnabled();
    await expect(retained.getByText(recordedUnits(questions[1].units, getLocale()))).toBeVisible();
    await expect(body).toHaveTextContent(initialText);
    await expect(save).toBeEnabled();
    await userEvent.click(save);
    await waitFor(() => expect(revision?.voteCitations).toEqual([citations[1]]));
    await expect(documentText(revision!.body)).toEqual(initialText);
    await waitFor(() => expect(ui.queryByRole('button', { name: m.thread_edit_save() })).not.toBeInTheDocument());
  },
};

export const LargeRatingDirectories: Story = {
  name: 'Paged sources and questions',
  parameters: {
    docs: {
      description: {
        story:
          'Add a rating from Character Readers Guild to the existing review. A selected source or question stays visible when paging through the other choices.',
      },
    },
  },
  render: () => <ReviewStory edit scenario="large" />,
  play: async ({ canvas, canvasElement }) => {
    await canvas.findByRole('region', { name: m.thread_review_details_heading() }, { timeout: 10_000 });
    await editOpening(canvasElement);
    const draft = await canvas.findByRole('group', { name: m.review_rating_draft() });
    await userEvent.click(within(draft).getByRole('button', { name: m.review_rating_choose() }));
    await chooseSelectOptionByName(
      await within(canvasElement.ownerDocument.body).findByRole('combobox', { name: m.review_rating_source() }),
      questions[0].realmLabel,
    );
    const controls = await within(canvasElement.ownerDocument.body).findByRole('group', {
      name: m.home_question_label(),
    });
    await within(controls).findByRole('button', { name: visitedPageName('next') });
    await canvasElement.ownerDocument.fonts.ready;
    controls.scrollIntoView({ block: 'center', behavior: 'instant' });
  },
};

export const LargeRatingDirectoryPagination: Story = {
  tags: ['!dev', 'interaction'],
  render: () => <ReviewStory scenario="large" />,
  play: async ({ canvasElement }) => {
    const view = within(canvasElement.ownerDocument.body);
    await userEvent.click(await view.findByRole('button', { name: m.review_rating_cite_others() }));
    const source = await view.findByRole('combobox', { name: m.review_rating_source() });
    const question = view.getByRole('combobox', { name: m.home_question_label() });
    const firstRealm = manyRealms[0]!;
    const firstQuestion = manyQuestions[0]!;
    const openOptions = async (trigger: HTMLElement, label: string, size: number) => {
      await userEvent.click(trigger);
      const list = within(await within(canvasElement.ownerDocument.body).findByRole('listbox'));
      const option = await list.findByRole('option', { name: label });
      await waitFor(() => expect(list.getAllByRole('option')).toHaveLength(size));
      return { list, option };
    };
    const firstPage = directoryPageSize + 1;
    const offered = await openOptions(question, firstQuestion.label, firstPage);
    await userEvent.click(offered.option);
    const questionControls = within(view.getByRole('group', { name: m.home_question_label() }));
    await expect(questionControls.queryByRole('button', { name: visitedPageName('previous') })).toBeNull();
    await userEvent.click(questionControls.getByRole('button', { name: visitedPageName('next') }));
    const moreQuestions = await openOptions(question, manyQuestions[directoryPageSize]!.label, firstPage + 1);
    await expect(moreQuestions.list.queryByRole('option', { name: manyQuestions[1]!.label })).toBeNull();
    await userEvent.keyboard('{Escape}');
    await waitFor(() => expect(question).toHaveFocus());
    await expect(question).toHaveTextContent(firstQuestion.label);

    // Page three contains only release questions. Keep the pinned work question and the way forward.
    await userEvent.click(questionControls.getByRole('button', { name: visitedPageName('next') }));
    await openOptions(question, firstQuestion.label, 2);
    await userEvent.keyboard('{Escape}');
    await userEvent.click(questionControls.getByRole('button', { name: visitedPageName('next') }));
    await openOptions(question, manyQuestions.at(-1)!.label, 3);
    await userEvent.keyboard('{Escape}');

    const realms = await openOptions(source, firstRealm.name, firstPage);
    await userEvent.click(realms.option);
    await view.findByRole('search', { name: m.rating_personal_prefix() });
    const sourceControls = within(view.getByRole('group', { name: m.review_rating_source() }));
    await userEvent.click(sourceControls.getByRole('button', { name: visitedPageName('next') }));
    const moreRealms = await openOptions(source, manyRealms[directoryPageSize]!.name, firstPage + 1);
    await expect(moreRealms.list.queryByRole('option', { name: manyRealms[1]!.name })).toBeNull();
    await userEvent.keyboard('{Escape}');
    await waitFor(() => expect(source).toHaveFocus());
    await expect(source).toHaveTextContent(firstRealm.name);

    await userEvent.click(sourceControls.getByRole('button', { name: visitedPageName('previous') }));
    await openOptions(source, manyRealms[1]!.name, firstPage);
    await userEvent.keyboard('{Escape}');

    // Moving the membership cursor must not change the pinned question source.
    const guild = within(await view.findByRole('group', { name: m.home_question_label() }));
    await userEvent.click(await guild.findByRole('button', { name: visitedPageName('next') }));
    const pick = view.getByRole('combobox', { name: m.home_question_label() });
    await chooseSelectOptionByName(pick, /supporting cast/);
    await expect(await view.findByText(m.library_my_ratings_review_missing())).toBeVisible();
    const search = view.getByRole('textbox', { name: m.rating_personal_prefix() });
    await userEvent.type(search, 'Character de{Enter}');
    await chooseSelectOptionByName(view.getByRole('combobox', { name: m.home_question_label() }), /lead character/);
    await userEvent.click(await view.findByRole('button', { name: m.review_rating_cite({ units: '8/10' }) }));
    await waitFor(() => expect(selectedRow(canvasElement, questions[0].label).getByText('8/10')).toBeVisible());
  },
};

export const FindReviewTheme: Story = {
  name: 'Find a theme beyond the six leading Concepts',
  render: () => <ReviewStory scenario="discover" />,
  play: async ({ canvasElement }) => {
    await waitFor(() => expect(canvasElement.querySelectorAll('[data-review-theme]')).toHaveLength(6), {
      timeout: 10_000,
    });
  },
  parameters: {
    docs: {
      description: {
        story:
          'Open Filters, choose Find a theme and search for Memory. Choose Search all matches, then Next page. The ninth Memory matches this review. Paste 019384da-715b-7000-8001-000000002038 to try a different Memory with no reviews.',
      },
    },
  },
};

export const PersonalReviewContinuation: Story = {
  name: 'Interaction · keep the sole result on a later page selectable',
  tags: ['!dev', 'interaction'],
  render: () => <ReviewStory scenario="discover" />,
  play: async ({ canvasElement }) => {
    const name = m.thread_review_mine();
    const trigger = await within(canvasElement).findByRole('button', { name }, { timeout: 10_000 });
    await userEvent.click(trigger);
    const chooser = within(await within(canvasElement.ownerDocument.body).findByRole('dialog', { name }));
    await userEvent.click(await chooser.findByRole('button', { name: visitedPageName('next') }));
    const review = await chooser.findByRole('link', { name: new RegExp(reviewTitle) });
    await expect(review).toHaveTextContent(questions[1].realmLabel);
    const address = new URL(review.getAttribute('href')!, window.location.origin);
    await expect(address.searchParams.get('subjectReturn')).toContain('q=conversations');
    await userEvent.click(review);
    const canvas = within(canvasElement);
    await canvas.findByRole('heading', { level: 1, name: reviewTitle }, { timeout: 10_000 });
    window.history.back();
    await waitFor(() => expect(canvas.getByRole('button', { name })).toHaveFocus(), { timeout: 10_000 });
  },
};

async function openReviewFilters(canvasElement: HTMLElement) {
  const toolbar = canvasElement.querySelector<HTMLElement>('[data-slot="book-review-controls"]')!;
  const name = m.search_filters();
  await userEvent.click(await within(toolbar).findByRole('button', { name }));
  const dialog = await within(canvasElement.ownerDocument.body).findByRole('dialog', { name });
  return within(dialog);
}

export const ChangeQuestionSource: Story = {
  name: 'Interaction · change the question source without leaving Filters',
  tags: ['!dev', 'interaction'],
  render: () => <ReviewStory scenario="discover" />,
  play: async ({ canvasElement }) => {
    const trigger = await within(canvasElement).findByRole('button', { name: m.search_filters() }, { timeout: 10_000 });
    await waitFor(() =>
      expect(canvasElement.querySelector('[data-review-criterion]')).toHaveTextContent(questions[0].label),
    );
    const filters = await openReviewFilters(canvasElement);
    const change = await filters.findByRole('button', { name: m.realm_publication_change() });
    await userEvent.click(change);
    const source = within(
      await within(canvasElement.ownerDocument.body).findByRole('dialog', { name: m.review_rating_source() }),
    );
    await chooseSelectOptionByName(
      await source.findByRole('combobox', { name: m.realms_heading() }),
      questions[1].realmLabel,
    );
    await userEvent.click(await source.findByRole('button', { name: m.home_realm_select() }));
    await expect(await filters.findByRole('link', { name: new RegExp(questions[1].label) })).toBeVisible();
    await waitFor(() => expect(change).toHaveFocus());
    await userEvent.keyboard('{Escape}');
    await waitFor(() => expect(trigger).toHaveFocus());
    await expect(canvasElement.querySelector('[data-review-criterion]')).toHaveTextContent(questions[0].label);
  },
};

async function openThemeSearch(canvasElement: HTMLElement) {
  const panel = await openReviewFilters(canvasElement);
  await userEvent.click(await panel.findByRole('tab', { name: m.review_theme_find() }));
  const input = await panel.findByRole('combobox', { name: m.review_theme_find() });
  await waitFor(() => expect(input).toHaveFocus());
  return { panel, input };
}

async function selectedMemory(canvasElement: HTMLElement, id: string, rating: Record<string, string>) {
  return waitFor(
    () => {
      const clear = canvasElement.querySelector<HTMLAnchorElement>(`[data-review-theme="${id}"]`)!;
      expect(clear).toHaveTextContent(m.review_theme_clear());
      expect(clear).toHaveTextContent('Memory');
      expect(clear).toHaveTextContent(id.slice(-6));
      expect(Object.fromEntries(new URL(clear.href).searchParams)).toEqual({
        reviewPlace: questions[1].realmId,
        q: 'conversations',
        sort: 'oldest',
        ...rating,
      });
      expect(
        canvasElement.ownerDocument.querySelector('[data-slot="review-theme-search"] [role="combobox"]'),
      ).toBeNull();
      return clear;
    },
    { timeout: 10_000 },
  );
}

export const NinthReviewTheme: Story = {
  name: 'Interaction · find the ninth Memory and return to filtered Reviews',
  tags: ['!dev', 'interaction'],
  render: () => <ReviewStory scenario="discover" />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const leading = () => canvasElement.querySelectorAll('[data-review-theme]');
    const last = memories[8]!.id;
    const labels = entityPickerMessages[uiCopyLocale(getLocale())];
    await waitFor(() => expect(leading()).toHaveLength(6), { timeout: 10_000 });
    await expect(canvasElement.querySelector(`[data-review-theme="${last}"]`)).toBeNull();
    const { panel, input } = await openThemeSearch(canvasElement);
    await userEvent.type(input, 'Memory');
    await userEvent.click(await panel.findByRole('button', { name: labels.all }));
    await userEvent.click(await panel.findByRole('button', { name: labels.next }));
    await userEvent.click(await panel.findByRole('option', { name: new RegExp(last) }));
    const criterion = { ratingQuestionId: questions[0].id };
    await selectedMemory(canvasElement, last, criterion);
    await userEvent.click(await canvas.findByRole('link', { name: reviewTitle }));
    await canvas.findByRole('heading', { level: 1, name: reviewTitle }, { timeout: 10_000 });
    window.history.back();
    const clear = await selectedMemory(canvasElement, last, criterion);
    await expect(await canvas.findByRole('link', { name: reviewTitle })).toBeVisible();
    await userEvent.click(clear);
    await waitFor(() => expect(leading()).toHaveLength(6));
    await waitFor(() =>
      expect(canvasElement.querySelector('[data-review-criterion]')).toHaveTextContent(questions[0].label),
    );
  },
};

export const UncountedReviewThemes: Story = {
  name: 'Interaction · change an exact theme without a count summary',
  tags: ['!dev', 'interaction'],
  render: () => <ReviewStory scenario="uncounted" />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await canvas.findByRole('link', { name: reviewTitle }, { timeout: 10_000 });
    await expect(canvasElement.querySelector('[data-review-theme]')).toBeNull();
    const choose = async (id: string, text: string) => {
      const { panel } = await openThemeSearch(canvasElement);
      await userEvent.paste(text);
      await userEvent.click(await panel.findByRole('option', { name: /Memory/ }));
      return selectedMemory(canvasElement, id, { stars: '7' });
    };
    const empty = memories[7]!.id;
    await choose(empty, `/${getLocale()}/subjects/${empty}/memory`);
    await expect(await canvas.findByText(m.search_no_results())).toBeVisible();
    await expect(canvas.queryByRole('link', { name: reviewTitle })).toBeNull();
    const clear = await choose(memories[8]!.id, memories[8]!.id);
    await expect(await canvas.findByRole('link', { name: reviewTitle })).toBeVisible();
    await userEvent.click(clear);
    await waitFor(() => expect(canvasElement.querySelector('[data-review-theme]')).toBeNull());
    await expect(canvasElement.querySelector('[data-slot="book-review-active-stars"]')).toHaveAttribute(
      'data-stars',
      '7',
    );
  },
};

export const SecondaryRealmCriterion: Story = {
  name: 'A review citing another community’s question',
  render: () => <ReviewStory scenario="filtered" />,
  play: async ({ canvasElement }) => {
    await waitFor(
      () => {
        const active = canvasElement.querySelector('[data-review-criterion]');
        expect(active).toHaveTextContent(questions[0].label);
        expect(active).toHaveTextContent(/lead character/);
      },
      { timeout: 10_000 },
    );
    const result = await within(canvasElement).findByRole('link', { name: reviewTitle });
    await expect(result.closest('article')!).toHaveTextContent(recordedUnits(questions[0].units, getLocale()));
  },
};

export const EmptySecondaryCriterion: Story = {
  tags: ['!dev', 'interaction'],
  render: () => <ReviewStory scenario="filtered" />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const chip = () => canvasElement.querySelector<HTMLAnchorElement>('[data-review-criterion]')!;
    async function choose(meaning: RegExp) {
      const filters = await openReviewFilters(canvasElement);
      const search = await filters.findByRole('textbox', { name: m.rating_personal_prefix() });
      await userEvent.clear(search);
      await userEvent.type(search, 'Character de{Enter}');
      // Both options have the same label and scale. Choose by meaning within the directory.
      await filters.findByRole('link', { name: /supporting cast/ });
      await filters.findByRole('link', { name: /lead character/ });
      await userEvent.click(filters.getByRole('link', { name: meaning }));
      await waitFor(() => {
        expect(chip()).toHaveTextContent(meaning);
        expect(chip()).toHaveTextContent(questions[0].realmLabel);
        expect(chip().search).toContain('reviewPlace=' + questions[1].realmId);
      });
    }
    await waitFor(() => expect(chip()).toHaveTextContent(/lead character/), { timeout: 10_000 });
    await choose(/supporting cast/);
    await expect(canvas.queryByRole('link', { name: reviewTitle })).toBeNull();
    await choose(/lead character/);
    const result = await canvas.findByRole('link', { name: reviewTitle });
    await expect(result.closest('article')!).toHaveTextContent(recordedUnits(questions[0].units, getLocale()));
  },
};

export const RefusedSecondaryCriterion: Story = {
  tags: ['!dev', 'interaction'],
  render: () => <ReviewStory scenario="refused" />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await waitFor(() => expect(refusedLabel).toBe(true), { timeout: 10_000 });
    const result = await canvas.findByRole('link', { name: reviewTitle });
    await expect(result.closest('article')!).toHaveTextContent(recordedUnits(questions[0].units, getLocale()));
    const filters = await openReviewFilters(canvasElement);
    await filters.findByRole('link', { name: manyQuestions[0]!.label });
    const clear = canvasElement.querySelector<HTMLAnchorElement>('[data-review-criterion]')!;
    await expect(clear).toHaveTextContent(m.subject_book_review_filtered());
    await expect(clear.search).not.toContain('ratingQuestionId');
    await expect(clear.search).toContain('reviewPlace=' + questions[1].realmId);
    const body = canvasElement.ownerDocument.body;
    await expect(body).not.toHaveTextContent(questions[0].label);
    await expect(body).not.toHaveTextContent(questions[0].realmLabel);
    await expect(body).not.toHaveTextContent(/lead character/);
  },
};

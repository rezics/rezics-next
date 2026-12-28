import { chooseSelectOptionByName } from '../../support/select-option';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { BOOK_REVIEW_QUESTION_ID, PAGE_GLOBAL_CONTEXT, reviewTagIds, rankReviewThemes } from '@rezics/composition';
import { expect, userEvent, waitFor, within } from 'storybook/test';
import { documentText, fromPlainText, subjectDefinition, subjectExtension, normalizeDocument } from '@rezics/document';
import { env } from '../../../../.storybook/cloudflare-workers';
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
import { communityCurrentEntry, communityThreadPage } from '../../../kernel/fake/subject-community';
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
const manyQuestions = Array.from({ length: directorySize }, (_, index) => ({
  id: directoryId(1000 + index),
  label: questionNames[index % questionNames.length] + ' ' + (index + 1),
  grain: 'work',
  scale,
  lifecycle: { state: 'active', revision: 1 },
  revision: 1,
}));

function fixtureDirectoryPage<Row>(rows: Row[], search: URLSearchParams, directory: string) {
  const cursor = search.get('cursor');
  const match = cursor === null ? null : new RegExp('^' + directory + '/([1-9][0-9]*)[+]==$').exec(cursor);
  const offset = match ? Number(match[1]) : 0;
  if (cursor !== null && (!match || offset >= rows.length || offset % directoryPageSize !== 0)) return null;
  const end = offset + directoryPageSize;
  return { rows: rows.slice(offset, end), next: end < rows.length ? directory + '/' + end + '+==' : null };
}

type Revision = Pick<RevisePostInput, 'title' | 'body' | 'voteCitations' | 'reviewTagIds'>;
const themeExamples = ['Friendship', 'Illustrations', 'Narrative voice', 'Memory', 'Translation'].map(
  (name, index) => ({
    id: directoryId(2020 + index),
    name,
  }),
);
const linkedConcept = themeExamples[0]!;
function withConcept() {
  const body = structuredClone(fromPlainText(initialText + ' ', 'blocks'));
  body.doc.content![0]!.content!.push({
    type: 'extensionInline',
    attrs: {
      id: 'friendship',
      version: '1',
      definition: subjectDefinition,
      payload: { subjectId: linkedConcept.id, label: linkedConcept.name },
      fallback: linkedConcept.name,
    },
  });
  return normalizeDocument(body);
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

function installFixture(scenario: 'default' | 'large' | 'themes' | 'changed' = 'default') {
  const large = scenario === 'large';
  const themes = scenario === 'themes';
  const changed = scenario === 'changed' || large;
  const openingScores = changed ? [recordedRating, citations[1]!] : [...citations];
  let author = themeExamples.slice(0, 2);
  let version = 0;
  revision = undefined;
  submission = undefined;
  const base = threadRecording.thread as unknown as ReadingPage['thread'];
  if (base.firstPost.availability !== 'available') throw new Error('Expected an available recorded opening post');
  const thread = {
    ...base,
    placeId: PAGE_GLOBAL_CONTEXT,
    title: reviewTitle,
    kind: 'review' as const,
    subjectIds: [workId],
    firstPost: {
      ...base.firstPost,
      authorId: reviewer,
      availability: 'available' as const,
      title: reviewTitle,
      body: themes ? withConcept() : fromPlainText(initialText, 'blocks'),
      subjectIds: [workId],
      voteCitation: openingScores[0] as VoteCitation | null,
      voteCitations: openingScores,
    },
  };
  const automatic = () =>
    thread.firstPost.body.doc.content?.some(
      (node) =>
        !node.attrs?.conceal &&
        node.content?.some((child) => {
          const preview = subjectExtension(child);
          return (
            preview &&
            'subjectId' in preview &&
            preview.subjectId === linkedConcept.id &&
            !child.marks?.some((mark) => mark.type === 'spoiler')
          );
        }),
    )
      ? [linkedConcept]
      : [];
  const currentQuestion = (row: (typeof questions)[number]) => ({
    id: row.id,
    label: row.label,
    scale,
    revision: 1,
    realmId: row.realmId,
  });
  const config = env as { WORK_RATING_SOURCES?: string };
  const priorConfig = config.WORK_RATING_SOURCES;
  config.WORK_RATING_SOURCES = JSON.stringify({
    questions: Object.fromEntries(questions.map((q) => [q.realmId, q.id])),
  });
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
    ) {
      const text = searchParams.get('q')?.toLowerCase() ?? '';
      return Response.json({
        types: { 'skos:Concept': { en: 'Concept', 'zh-Hant': '概念' } },
        subjects: themeExamples
          .filter(({ name }) => name.toLowerCase().includes(text))
          .map(({ id, name }) => ({ id, type: 'skos:Concept', labels: { en: name }, facts: {}, summary: null })),
      });
    }
    if (origin !== storyKernelOrigin) return previous(input, init);
    if (themes && pathname === '/v1/subjects/previews' && searchParams.get('ids') === linkedConcept.id)
      return Response.json({
        previews: [
          {
            original: linkedConcept.id,
            summary: {
              id: linkedConcept.id,
              label: { value: linkedConcept.name },
              types: ['skos:Concept'],
              cover: null,
            },
            artwork: [],
          },
        ],
      });
    if (request.method === 'GET') {
      if (
        pathname === `/v1/subjects/${workId}/threads` &&
        searchParams.get('place') === PAGE_GLOBAL_CONTEXT &&
        searchParams.get('kind') === 'review'
      ) {
        const ids = reviewTagIds(
          author.map((tag) => tag.id),
          automatic().map((tag) => tag.id),
        );
        const selected = searchParams.get('reviewTagId');
        const name = (id: string) => themeExamples.find((item) => item.id === id)?.name;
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
        const reviewTags = rankReviewThemes(new Map([...ids].map((id) => [id, 1])), name);
        const total = searchParams.get('reviewTotal') === '1' && !searchParams.get('cursor');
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
        const page = fixtureDirectoryPage(large ? manyQuestions : [], searchParams, 'questions');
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
      const question = questions.find((item) => pathname === `/v1/rating-questions/${item.id}`);
      if (question)
        return Response.json({
          ...currentQuestion(question),
          grain: 'work',
          lifecycle: { state: 'active', revision: 1 },
        });
      if (pathname.startsWith(`/v1/subjects/${workId}/ratings/`) && pathname.endsWith('/vote')) {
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
                kind: 'book',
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
      if (revision.reviewTagIds)
        author = revision.reviewTagIds.map((id) => themeExamples.find((item) => item.id === id)!);
      return Response.json({ post: thread.firstPost });
    }
    return previous(input, init);
  }) as typeof fetch;
  globalThis.fetch = recorded;
  return () => {
    if (globalThis.fetch === recorded) globalThis.fetch = previous;
    releaseReplies();
    if (priorConfig === undefined) delete config.WORK_RATING_SOURCES;
    else config.WORK_RATING_SOURCES = priorConfig;
  };
}

const fixtures = {
  default: installFixture,
  large: () => installFixture('large'),
  themes: () => installFixture('themes'),
  changed: () => installFixture('changed'),
};

function ReviewStory({ edit, scenario = 'default' }: { edit?: boolean; scenario?: keyof typeof fixtures }) {
  const locale = getLocale();
  const entry = edit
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
      await chooseSelectOptionByName(ui.getByRole('combobox', { name: m.review_rating_source() }), question.realmLabel);
      await ui.findByText(question.label, { exact: true });
      await expect(ui.queryByRole('combobox', { name: m.home_question_label() })).not.toBeInTheDocument();
      const cite = await ui.findByRole('button', { name: m.review_rating_cite({ units: `${question.units}/10` }) });
      await userEvent.click(cite);
      await waitFor(() => expect(selectedRow(canvasElement, question.label).getByRole('button')).toBeEnabled());
      await expect(ui.queryByRole('combobox', { name: m.review_rating_source() })).toBeNull();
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
    const source = draft.getByRole('combobox', { name: m.review_rating_source() });
    await userEvent.tab();
    await expect(source).toHaveFocus();
    await chooseSelectOptionByName(source, pacing.realmLabel);
    await expect(await draft.findByRole('button', { name: m.review_rating_cite({ units: '6/10' }) })).toBeEnabled();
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
    await within(draft).findByRole('combobox', { name: m.home_question_label() });
    await canvasElement.ownerDocument.fonts.ready;
    draft.scrollIntoView({ block: 'center', behavior: 'instant' });
  },
};

export const LargeRatingDirectoryPagination: Story = {
  tags: ['!dev', 'interaction'],
  render: () => <ReviewStory scenario="large" />,
  play: async ({ canvasElement }) => {
    const view = within(canvasElement);
    await userEvent.click(await view.findByRole('button', { name: m.review_rating_cite_others() }));
    const source = view.getByRole('combobox', { name: m.review_rating_source() });
    const question = view.getByRole('combobox', { name: m.home_question_label() });
    const firstRealm = manyRealms[0]!;
    const firstQuestion = manyQuestions[0]!;
    const openOptions = async (trigger: HTMLElement, label: string, size: number) => {
      await userEvent.click(trigger);
      const list = within(await within(canvasElement.ownerDocument.body).findByRole('listbox'));
      const option = await list.findByRole('option', { name: label });
      await expect(list.getAllByRole('option')).toHaveLength(size);
      return { list, option };
    };
    const firstPage = directoryPageSize + 1;
    const offered = await openOptions(question, firstQuestion.label, firstPage);
    await userEvent.click(offered.option);
    const questionControls = within(view.getByRole('group', { name: m.home_question_label() }));
    await expect(questionControls.queryByRole('button', { name: m.public_account_previous_page() })).toBeNull();
    await userEvent.click(questionControls.getByRole('button', { name: m.threads_next_page() }));
    const moreQuestions = await openOptions(question, manyQuestions[directoryPageSize]!.label, firstPage + 1);
    await expect(moreQuestions.list.queryByRole('option', { name: manyQuestions[1]!.label })).toBeNull();
    await userEvent.keyboard('{Escape}');
    await waitFor(() => expect(question).toHaveFocus());
    await expect(question).toHaveTextContent(firstQuestion.label);

    const realms = await openOptions(source, firstRealm.name, firstPage);
    await userEvent.click(realms.option);
    await view.findByText(questions[0].label, { exact: true });
    const sourceControls = within(view.getByRole('group', { name: m.review_rating_source() }));
    await userEvent.click(sourceControls.getByRole('button', { name: m.threads_next_page() }));
    const moreRealms = await openOptions(source, manyRealms[directoryPageSize]!.name, firstPage + 1);
    await expect(moreRealms.list.queryByRole('option', { name: manyRealms[1]!.name })).toBeNull();
    await userEvent.keyboard('{Escape}');
    await waitFor(() => expect(source).toHaveFocus());
    await expect(source).toHaveTextContent(firstRealm.name);

    await userEvent.click(sourceControls.getByRole('button', { name: m.public_account_previous_page() }));
    await openOptions(source, manyRealms[1]!.name, firstPage);
    await userEvent.keyboard('{Escape}');
  },
};

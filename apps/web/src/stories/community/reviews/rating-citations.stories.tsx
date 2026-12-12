import type { Meta, StoryObj } from '@storybook/react-vite';
import { PAGE_GLOBAL_CONTEXT } from '@rezics/composition';
import { expect, userEvent, waitFor, within } from 'storybook/test';
import { documentText, fromPlainText, type DocumentSnapshot } from '@rezics/document';
import { env } from '../../../../.storybook/cloudflare-workers';
import { storyKernelOrigin } from '../../../../.storybook/kernel-origin';
import accountRecording from '../../../kernel/recorded/accounts.json';
import realmRecording from '../../../kernel/recorded/realm.json';
import threadRecording from '../../../kernel/recorded/thread.json';
import subjectRecording from '../../../kernel/recorded/subject.json';
import { authoredReadingPage } from '../../../kernel/fake/thread-reading-page';
import { communityCurrentEntry, communityThreadPage } from '../../../kernel/fake/subject-community';
import { m } from '../../../paraglide/messages.js';
import { getLocale } from '../../../paraglide/runtime.js';
import type { ReadingPage } from '../../../threads/thread-page';
import type { VoteCitation } from '../../../threads/post-writes';
import { threadLocation } from '../../../threads/thread-href';
import { PageStory } from '../../page';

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

type Revision = { body: DocumentSnapshot; voteCitations: VoteCitation[] };
let revision: Revision | undefined;

function installFixture(large = false) {
  revision = undefined;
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
      body: fromPlainText(initialText, 'blocks'),
      subjectIds: [workId],
      voteCitation: citations[0] as VoteCitation | null,
      voteCitations: [...citations],
    },
  };
  const nativeQuestion = (row: (typeof questions)[number]) => ({
    id: row.id,
    label: row.label,
    grain: 'work',
    scale,
    lifecycle: { state: 'active', revision: 1 },
    revision: 1,
    realmId: row.realmId,
  });
  const config = env as { WORK_RATING_SOURCES?: string };
  const priorConfig = config.WORK_RATING_SOURCES;
  config.WORK_RATING_SOURCES = JSON.stringify({
    questions: Object.fromEntries(questions.map((q) => [q.realmId, q.id])),
  });
  const previous = globalThis.fetch;
  const recorded = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const request = new Request(input, init);
    const { origin, pathname, searchParams } = new URL(request.url);
    if (origin !== storyKernelOrigin) return previous(input, init);
    if (request.method === 'GET') {
      if (
        pathname === `/v1/subjects/${workId}/threads` &&
        searchParams.get('place') === PAGE_GLOBAL_CONTEXT &&
        searchParams.get('kind') === 'review'
      )
        return Response.json(
          communityThreadPage(
            'review',
            subject,
            [],
            null,
            PAGE_GLOBAL_CONTEXT,
            communityCurrentEntry(
              'review',
              subject,
              PAGE_GLOBAL_CONTEXT,
              request.headers.has('authorization') ? 'allowed' : 'sign-in',
            ),
          ),
        );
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
        return page ? Response.json({ items: page.rows, next: page.next }) : new Response(null, { status: 400 });
      }
      const realm = questions.find((row) => pathname === `/v1/realms/${row.realmId}`);
      if (realm)
        return Response.json({ realm: { ...realmRecording.realm, realmId: realm.realmId, title: realm.realmLabel } });
      const question = questions.find((item) => pathname === `/v1/rating-questions/${item.id}`);
      if (question) return Response.json(nativeQuestion(question));
      if (pathname.startsWith(`/v1/subjects/${workId}/ratings/`) && pathname.endsWith('/vote')) {
        const vote = citations.find((row) => pathname.includes(row.questionId));
        return vote ? Response.json(vote) : new Response(null, { status: 404 });
      }
      if (pathname === `/v1/threads/${thread.id}`) return Response.json({ thread });
      if (pathname === `/v1/threads/${thread.id}/reading-page`) {
        const page = authoredReadingPage(
          thread,
          [],
          [{ id: reviewer, displayName: reviewerIdentity.displayName, handle: reviewerIdentity.handle, avatar: null }],
        );
        const source = { threadId: thread.id, postId: thread.firstPost.id, revisionId: thread.firstPost.revisionId };
        const items = thread.firstPost.voteCitations.map((vote) => ({
          state: 'available',
          questionId: vote.questionId,
          units: vote.units,
          voteRevision: vote.revision,
          metadata: { state: 'unavailable' },
          currentQuestion: nativeQuestion(questions.find((row) => row.id === vote.questionId)!),
        }));
        return Response.json({
          ...page,
          viewer: { kind: 'account', id: reviewer },
          watch: { state: 'current', watching: false },
          currentness: { ...page.currentness, watch: 'current' },
          reviewContext: {
            source,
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
                { postId: source.postId, sourceRevisionId: source.revisionId, citation: items[0], citations: items },
              ],
            },
          },
        });
      }
    }
    if (request.method === 'POST' && pathname === `/v1/posts/${thread.firstPost.id}/revisions`) {
      revision = (await request.json()) as Revision;
      thread.firstPost.body = revision.body;
      thread.firstPost.revisionId = '019384da-715b-7000-8000-000000000021';
      thread.firstPost.voteCitation = revision.voteCitations[0] ?? null;
      thread.firstPost.voteCitations = revision.voteCitations;
      return Response.json({ post: thread.firstPost });
    }
    return previous(input, init);
  }) as typeof fetch;
  globalThis.fetch = recorded;
  return () => {
    if (globalThis.fetch === recorded) globalThis.fetch = previous;
    if (priorConfig === undefined) delete config.WORK_RATING_SOURCES;
    else config.WORK_RATING_SOURCES = priorConfig;
  };
}

const installLargeFixture = () => installFixture(true);

function ReviewStory({ edit, large = false }: { edit?: boolean; large?: boolean }) {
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
      prepareFixture={large ? installLargeFixture : installFixture}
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

export const Create: Story = {
  render: () => <ReviewStory />,
  async play({ canvasElement }) {
    const ui = within(canvasElement);
    const title = await ui.findByRole('textbox', { name: m.thread_title_label() });
    await userEvent.type(title, reviewTitle);
    const body = canvasElement.querySelector<HTMLElement>('[contenteditable="true"][role="textbox"]')!;
    await userEvent.click(body);
    await userEvent.keyboard(initialText);
    await userEvent.click(await ui.findByRole('button', { name: m.review_rating_choose() }));
    for (const question of questions) {
      await ui.findByRole('option', { name: question.realmLabel });
      await userEvent.selectOptions(ui.getByRole('combobox', { name: m.review_rating_source() }), question.realmId);
      await ui.findByText(question.label, { exact: true });
      await expect(ui.queryByRole('combobox', { name: m.home_question_label() })).not.toBeInTheDocument();
      const cite = await ui.findByRole('button', { name: m.review_rating_cite({ units: `${question.units}/10` }) });
      await userEvent.click(cite);
      await waitFor(() => expect(selectedRow(canvasElement, question.label).getByRole('button')).toBeEnabled());
    }
    await userEvent.click(selectedRow(canvasElement, questions[0].label).getByRole('button'));
    await expect(ui.getAllByRole('button', { name: m.review_rating_remove() })).toHaveLength(1);
    await expect(selectedRow(canvasElement, questions[1].label).getByRole('button')).toBeEnabled();
    await expect(ui.queryByText(m.thread_review_vote_none())).not.toBeInTheDocument();
    await expect(title).toHaveValue(reviewTitle);
    await expect(body).toHaveTextContent(initialText);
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
      await expect(
        within(row).getByText(m.home_feed_review_cited_units({ units: String(question.units) }), { exact: true }),
      ).toBeVisible();
    }
    await expect(within(context).getAllByText(m.conversation_inspect_citation())).toHaveLength(1);
    const article = canvasElement.querySelector<HTMLElement>(`[id="post-${threadRecording.thread.firstPost.id}"]`)!;
    await userEvent.click(await within(article).findByRole('button', { name: m.thread_content_more_actions() }));
    const screen = within(canvasElement.ownerDocument.body);
    const edit = await screen.findByText(m.thread_content_edit(), { exact: true });
    await userEvent.click(edit);
    const save = await ui.findByRole('button', { name: m.thread_edit_save() });
    const body = article.querySelector<HTMLElement>('[contenteditable="true"][role="textbox"]')!;
    await expect(body).toHaveTextContent(initialText);
    await expect(ui.getAllByRole('button', { name: m.review_rating_remove() })).toHaveLength(2);
    await userEvent.click(selectedRow(canvasElement, questions[0].label).getByRole('button'));
    await expect(ui.getAllByRole('button', { name: m.review_rating_remove() })).toHaveLength(1);
    await expect(selectedRow(canvasElement, questions[1].label).getByRole('button')).toBeEnabled();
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
          'Open rating citations and select a source or question. Its selection stays visible when paging through the other choices.',
      },
    },
  },
  render: () => <ReviewStory large />,
};

export const LargeRatingDirectoryPagination: Story = {
  tags: ['!dev', 'interaction'],
  render: () => <ReviewStory large />,
  play: async ({ canvasElement }) => {
    const view = within(canvasElement);
    await userEvent.click(await view.findByRole('button', { name: m.review_rating_choose() }));
    const source = view.getByRole('combobox', { name: m.review_rating_source() });
    const question = view.getByRole('combobox', { name: m.home_question_label() });
    const firstRealm = manyRealms[0]!;
    const firstQuestion = manyQuestions[0]!;
    await within(source).findByRole('option', { name: firstRealm.name });
    await within(question).findByRole('option', { name: firstQuestion.label });
    await expect(within(source).getAllByRole('option')).toHaveLength(directoryPageSize + 1);
    await expect(within(question).getAllByRole('option')).toHaveLength(directoryPageSize + 1);

    await userEvent.selectOptions(question, firstQuestion.id);
    const questionControls = within(view.getByRole('group', { name: m.home_question_label() }));
    await expect(questionControls.queryByRole('button', { name: m.public_account_previous_page() })).toBeNull();
    await userEvent.click(questionControls.getByRole('button', { name: m.threads_next_page() }));
    await within(question).findByRole('option', { name: manyQuestions[directoryPageSize]!.label });
    await expect(within(question).getAllByRole('option')).toHaveLength(directoryPageSize + 2);
    await expect(question).toHaveValue(firstQuestion.id);
    await expect(within(question).queryByRole('option', { name: manyQuestions[1]!.label })).toBeNull();

    await userEvent.selectOptions(source, firstRealm.realmId);
    await view.findByText(questions[0].label, { exact: true });
    const sourceControls = within(view.getByRole('group', { name: m.review_rating_source() }));
    await userEvent.click(sourceControls.getByRole('button', { name: m.threads_next_page() }));
    await within(source).findByRole('option', { name: manyRealms[directoryPageSize]!.name });
    await expect(within(source).getAllByRole('option')).toHaveLength(directoryPageSize + 2);
    await expect(source).toHaveValue(firstRealm.realmId);
    await expect(within(source).queryByRole('option', { name: manyRealms[1]!.name })).toBeNull();

    await userEvent.click(sourceControls.getByRole('button', { name: m.public_account_previous_page() }));
    await within(source).findByRole('option', { name: manyRealms[1]!.name });
    await expect(within(source).getAllByRole('option')).toHaveLength(directoryPageSize + 1);
  },
};

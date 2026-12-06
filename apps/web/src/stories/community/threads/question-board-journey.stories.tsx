import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, waitFor } from 'storybook/test';
import { prepareStoryServerRequests } from '../../../../.storybook/react-start';
import {
  concealQuestionAnswerOnExactRead,
  questionBoardAnsweredCursor,
  questionBoardId,
  questionBoardTitle,
  questionReplies,
  questionReplyTexts,
  questionThread,
  resetQuestionExamples,
  seedAcceptedQuestionAnswer,
  unansweredQuestionThread,
} from '../../../kernel/fake/board-conversation';
import { m } from '../../../paraglide/messages.js';
import { getLocale } from '../../../paraglide/runtime.js';
import { boardRowAnchor } from '../../../threads/board-navigation';
import { exactRevisionHref } from '../../../threads/exact-revision-href';
import { threadHref } from '../../../threads/thread-href';
import { PageStory } from '../../page';

const meta = {
  id: 'walks-community-question-board',
  component: PageStory,
  tags: ['interaction'],
  parameters: { layout: 'fullscreen' },
  args: { visitor: 'Signed Out', credentialMode: 'anonymous', path: `/audiences/${questionBoardId}?sort=hot` },
} satisfies Meta<typeof PageStory>;
export default meta;
type Story = StoryObj<typeof meta>;
type Play = Parameters<NonNullable<Story['play']>>[0];
const routeWait = { timeout: 10_000 };

function linkUrl(link: HTMLElement): URL {
  const href = link.getAttribute('href');
  if (!href) throw new Error('Expected a route link.');
  return new URL(href, link.ownerDocument.baseURI);
}

async function activate(userEvent: Play['userEvent'], control: HTMLElement) {
  control.focus();
  await expect(control).toHaveFocus();
  await userEvent.keyboard('{Enter}');
}

async function currentAnswerLink(canvas: Play['canvas'], reply: (typeof questionReplies)[number]) {
  return waitFor(async () => {
    const link = canvas.getAllByRole('link').find((item) => item.closest('[data-slot="thread-accepted-answer"]'));
    await expect(link).toBeVisible();
    await expect(linkUrl(link!).pathname).toBe(
      exactRevisionHref({ postId: reply.id, revisionId: reply.revisionId }, getLocale()),
    );
    return link!;
  }, routeWait);
}

const anonymousQuestionJourney = {
  args: { prepareSessionOnEntry: true },
  beforeEach() {
    resetQuestionExamples();
    seedAcceptedQuestionAnswer();
  },
} satisfies Pick<Story, 'args' | 'beforeEach'>;

async function openAnswerFromFilteredBoard({ canvas, userEvent }: Play) {
  await canvas.findByRole('heading', { level: 1, name: questionBoardTitle }, routeWait);
  await expect(
    await canvas.findByRole('link', { name: unansweredQuestionThread.title!, exact: true }, routeWait),
  ).toBeVisible();
  const answeredFilter = canvas.getByRole('link', { name: m.board_question_answered(), exact: true });
  await userEvent.click(answeredFilter);
  await waitFor(
    () =>
      expect(canvas.getByRole('link', { name: m.board_question_answered(), exact: true })).toHaveAttribute(
        'aria-current',
        'page',
      ),
    routeWait,
  );
  await expect(canvas.queryByRole('link', { name: unansweredQuestionThread.title!, exact: true })).toBeNull();
  await expect(canvas.queryByRole('link', { name: questionThread.title!, exact: true })).toBeNull();
  const next = canvas.getByRole('link', { name: m.threads_next_page(), exact: true });
  await expect(linkUrl(next).searchParams.get('cursor')).toBe(questionBoardAnsweredCursor);
  await userEvent.click(next);

  const question = await canvas.findByRole('link', { name: questionThread.title!, exact: true }, routeWait);
  const origin = linkUrl(question).searchParams.get('boardReturn');
  await expect(origin).toBeTruthy();
  const boardWindow = new URL(origin!, question.ownerDocument.baseURI);
  const rowAnchor = boardRowAnchor(questionThread.id, { section: 'ordinary', index: 0 });
  await expect(boardWindow.pathname).toBe(`/${getLocale()}/audiences/${questionBoardId}`);
  await expect(boardWindow.searchParams.get('sort')).toBe('hot');
  await expect(boardWindow.searchParams.get('questionStatus')).toBe('answered');
  await expect(boardWindow.searchParams.get('cursor')).toBe(questionBoardAnsweredCursor);
  await expect(boardWindow.hash).toBe(`#${rowAnchor}`);
  await userEvent.click(question);

  await canvas.findByRole('heading', { level: 1, name: questionThread.title! }, routeWait);
  await expect(canvas.queryByRole('button', { name: m.thread_answer_clear() })).toBeNull();
  await expect(canvas.queryByRole('button', { name: m.thread_answer_replace() })).toBeNull();
  await userEvent.click(await currentAnswerLink(canvas, questionReplies[0]!));
  await canvas.findByRole('heading', { level: 1, name: m.exact_revision_heading() }, routeWait);
  return { origin: origin!, rowAnchor };
}

export const AnonymousReadsAcceptedAnswerAndReturns: Story = {
  ...anonymousQuestionJourney,
  play: async (context) => {
    const { canvas, canvasElement, userEvent } = context;
    const { origin, rowAnchor } = await openAnswerFromFilteredBoard(context);
    await expect(await canvas.findByText(questionReplyTexts[0]!, { exact: true })).toBeVisible();

    const backToThread = canvas.getByRole('link', { name: m.exact_revision_back(), exact: true });
    const threadReturn = linkUrl(backToThread);
    await expect(threadReturn.searchParams.get('boardReturn')).toBe(origin);
    await expect(threadReturn.searchParams.get('post')).toBe(questionReplies[0]!.id);
    await userEvent.click(backToThread);
    await canvas.findByRole('heading', { level: 1, name: questionThread.title! }, routeWait);
    const backToBoard = canvas.getByRole('link', { name: m.board_reading_return(), exact: true });
    await expect(backToBoard).toHaveAttribute('href', origin);
    await userEvent.click(backToBoard);

    await canvas.findByRole('heading', { level: 1, name: questionBoardTitle }, routeWait);
    await expect(canvas.getByRole('link', { name: m.board_question_answered(), exact: true })).toHaveAttribute(
      'aria-current',
      'page',
    );
    await waitFor(() => expect(canvasElement.querySelector(`#${rowAnchor}`)).toHaveFocus(), routeWait);
  },
};

export const AnonymousReturnsWhenTheAnswerBecomesUnavailable: Story = {
  ...anonymousQuestionJourney,
  beforeEach() {
    resetQuestionExamples();
    seedAcceptedQuestionAnswer();
    concealQuestionAnswerOnExactRead();
  },
  play: async (context) => {
    const { canvas, userEvent } = context;
    const { origin } = await openAnswerFromFilteredBoard(context);
    await canvas.findByText(m.exact_revision_unavailable(), { exact: true }, routeWait);
    await expect(canvas.queryByText(questionReplyTexts[0]!, { exact: true })).toBeNull();
    await expect(canvas.queryByText(questionReplyTexts[1]!, { exact: true })).toBeNull();
    await expect(canvas.queryByRole('link', { name: m.exact_revision_back(), exact: true })).toBeNull();
    const back = await canvas.findByRole('link', { name: m.board_reading_return(), exact: true }, routeWait);
    await expect(back).toHaveAttribute('href', origin);
    await userEvent.click(back);
    const questions = await canvas.findByRole('heading', { level: 2, name: m.board_question_heading() }, routeWait);
    await waitFor(() => expect(questions).toHaveFocus(), routeWait);
    await expect(canvas.queryByRole('link', { name: questionThread.title!, exact: true })).toBeNull();
    await expect(canvas.getByRole('link', { name: m.board_question_answered(), exact: true })).toHaveAttribute(
      'aria-current',
      'page',
    );
  },
};

export const AnonymousSeesNoReturnWhenTheBoardIsDenied: Story = {
  ...anonymousQuestionJourney,
  beforeEach() {
    resetQuestionExamples();
    seedAcceptedQuestionAnswer();
    concealQuestionAnswerOnExactRead({ denyBoard: true });
  },
  play: async (context) => {
    const { canvas } = context;
    await openAnswerFromFilteredBoard(context);
    await canvas.findByText(m.exact_revision_unavailable(), { exact: true }, routeWait);
    await expect(canvas.queryByText(questionReplyTexts[0]!, { exact: true })).toBeNull();
    await expect(canvas.queryByRole('link', { name: m.board_reading_return(), exact: true })).toBeNull();
    await expect(canvas.queryByRole('link', { name: m.exact_revision_back(), exact: true })).toBeNull();
  },
};

async function acceptAndReplaceAnswer(
  { canvas, canvasElement, userEvent }: Play,
  labels: { accept: string; accepted: string; replace: string; replaced: string } = {
    accept: m.thread_answer_accept(),
    accepted: m.thread_answer_accepted(),
    replace: m.thread_answer_replace(),
    replaced: m.thread_answer_replaced(),
  },
) {
  await canvas.findByRole('heading', { level: 1, name: questionThread.title! });
  await expect(canvasElement.querySelector('[data-slot="thread-accepted-answer"]')).toBeNull();
  const [first, second] = questionReplies;
  const choices = await canvas.findAllByRole('button', { name: labels.accept, exact: true });
  await expect(choices).toHaveLength(questionReplies.length);
  const accept = choices.find((control) => control.closest('li')?.id === `post-${first!.id}`);
  await expect(accept).toBeEnabled();
  await activate(userEvent, accept!);
  await currentAnswerLink(canvas, first!);
  const accepted = await canvas.findByText(labels.accepted, { exact: true });
  const confirmation = canvasElement.querySelector('[data-slot="thread-answer-confirmation"]');
  await expect(accepted).toBeVisible();
  await expect(confirmation).toHaveAttribute('role', 'status');
  await expect(confirmation).not.toHaveClass('sr-only');
  await expect(confirmation).toContainElement(accepted);

  const replace = canvas.getByRole('button', { name: labels.replace, exact: true });
  await expect(replace.closest('li')).toHaveAttribute('id', `post-${second!.id}`);
  await activate(userEvent, replace);
  await currentAnswerLink(canvas, second!);
  const replaced = await canvas.findByText(labels.replaced, { exact: true });
  await expect(replaced).toBeVisible();
  await expect(confirmation).not.toHaveClass('sr-only');
  await expect(confirmation).toContainElement(replaced);
}

const authorQuestionArgs = {
  visitor: 'Signed In',
  accountId: questionThread.authorId,
  credentialMode: 'session',
  path: threadHref(questionThread),
  prepareFixture: prepareStoryServerRequests,
} satisfies NonNullable<Story['args']>;

export const AuthorAcceptsAndReplacesAnswer: Story = {
  args: authorQuestionArgs,
  beforeEach: () => resetQuestionExamples(),
  play: (context) => acceptAndReplaceAnswer(context),
};

export const AuthorClearsAHiddenAnswer: Story = {
  args: authorQuestionArgs,
  beforeEach() {
    resetQuestionExamples();
    seedAcceptedQuestionAnswer(0, { concealed: true });
  },
  play: async ({ canvas, canvasElement, userEvent }) => {
    await canvas.findByRole('heading', { level: 1, name: questionThread.title! }, routeWait);
    await expect(canvasElement.querySelector('[data-slot="thread-accepted-answer"]')).toBeNull();
    await expect(canvas.queryByText(questionReplyTexts[0]!, { exact: true })).toBeNull();
    const status = canvasElement.querySelector('[data-slot="thread-answer-confirmation"]');
    const clear = await canvas.findByRole('button', { name: m.thread_answer_clear(), exact: true }, routeWait);
    await activate(userEvent, clear);
    const message = await canvas.findByText(m.thread_answer_cleared(), { exact: true }, routeWait);
    await expect(status).toHaveAttribute('role', 'status');
    await expect(status).toContainElement(message);
    await expect(canvas.queryByRole('button', { name: m.thread_answer_clear(), exact: true })).toBeNull();
    await expect(canvasElement.querySelector('[data-slot="thread-accepted-answer"]')).toBeNull();
    await expect(canvas.queryByText(questionReplyTexts[0]!, { exact: true })).toBeNull();
  },
};

export const TraditionalChineseAuthorAcceptsAndReplacesAnswer: Story = {
  ...AuthorAcceptsAndReplacesAnswer,
  globals: { locale: 'zh-Hant' },
  play: async (context) => {
    await expect(getLocale()).toBe('zh-Hant');
    await acceptAndReplaceAnswer(context, {
      accept: '採納為回答',
      accepted: '已採納為回答。',
      replace: '更換已採納的回答',
      replaced: '已更換採納的回答。',
    });
  },
};

import { storyAccountId } from '../../../kernel/fake/identities';
import { newestPublication } from '../../../kernel/fake/discussion-selection';
import { answerPolicyFixture, globalAnswerModerator, globalAnswersEnabled } from '../../../kernel/fake/answer-policy';
import { chooseSelectOptionByName } from '../../support/select-option';
import { publicPostText } from '../../../features/pages/document-excerpt';
import { PAGE_GLOBAL_CONTEXT } from '@rezics/composition';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, screen, userEvent, waitFor, within } from 'storybook/test';
import { storyKernelOrigin } from '../../../../.storybook/kernel-origin';
import {
  conversationDiscussion,
  conversationDiscussionReplies,
  conversationLong,
  conversationUntitled,
  discussionAuthors,
  discussionReaderId,
  globalBoardRow,
  globalDiscussionWindows,
  largeConversationThread,
  otherAuthorsQuestionThread,
  questionThread,
  questionReplies,
  publicAcceptedAnswer,
  concealQuestionAnswerOnExactRead,
  resetQuestionExamples,
  seedAcceptedQuestionAnswer,
  unansweredQuestionThread,
} from '../../../kernel/fake/board-conversation';
import { m } from '../../../paraglide/messages.js';
import { getLocale } from '../../../paraglide/runtime.js';
import { discussionWindowHref } from '../../../threads/publication-discussions';
import { exactRevisionHref } from '../../../threads/exact-revision-href';
import { threadLocation } from '../../../threads/thread-href';
import { PageStory, pageReady, type PageStoryContext } from '../../page';
import { prepareStoryServerRequests, setStoryRequestContext } from '../../../../.storybook/react-start';
import { sessionQuery } from '../../../session/query';

const activeCursor = 'translation group/active+next==';
const hotCursor = 'translation group/hot+next==';
const newCursor = 'translation group/new+next==';
const { newest, hot, second } = globalDiscussionWindows;
const authors = [
  [conversationDiscussion.authorId, 'Mira Okabe', 'mira'],
  [conversationLong.authorId, 'Jonas Lind', 'jonas'],
  [largeConversationThread.authorId, discussionAuthors.ana.displayName, discussionAuthors.ana.handle],
  [questionThread.authorId, 'Casey Reader', 'casey'],
].map(([id, displayName, handle]) => ({ id, displayName, handle, state: 'active', kind: 'actor', automated: false }));

type Scenario = 'normal' | 'off' | 'activity' | 'empty' | 'sparse' | 'unavailable' | 'delayed' | 'withdrawn';
let releaseHot: (() => void) | undefined;

function readingFrontier(thread: typeof questionThread) {
  const question = thread.id === questionThread.id;
  const next = question
    ? questionReplies[1]!
    : thread.id === conversationDiscussion.id
      ? conversationDiscussionReplies[0]!
      : undefined;
  return {
    state: 'marked',
    version: thread.id,
    mark: { postId: question ? questionReplies[0]!.id : thread.firstPost.id, edge: 'through' },
    next: next ? { state: 'unread', postId: next.id } : { state: 'caught_up' },
  };
}

function directory(scenario: Scenario) {
  return () => {
    const releasePolicy = answerPolicyFixture(false, scenario === 'off' ? 'off' : 'questions');
    resetQuestionExamples();
    seedAcceptedQuestionAnswer(1);
    if (scenario === 'withdrawn') concealQuestionAnswerOnExactRead();
    const previous = globalThis.fetch;
    let failed = false;
    let memberReplyVisible = true;
    const recorded = (async (input: RequestInfo | URL, init?: RequestInit) => {
      const request = new Request(input, init);
      const { origin, pathname, searchParams } = new URL(request.url);
      if (origin !== storyKernelOrigin || request.method !== 'GET') return previous(input, init);
      const reader =
        request.headers.get('authorization') === 'Bearer recorded-story-token' &&
        storyAccountId() === discussionReaderId;
      const frontier = /^\/v1\/threads\/([^/]+)\/read-frontier$/.exec(pathname);
      if (frontier) {
        if (request.headers.get('authorization') !== 'Bearer recorded-story-token')
          return Response.json({}, { status: 401 });
        const thread = [conversationDiscussion, conversationUntitled, conversationLong, questionThread].find(
          (item) => item.id === frontier[1],
        );
        if (!reader || !thread) return Response.json({ state: 'none' });
        return Response.json(readingFrontier(thread));
      }
      if (pathname === '/v1/accounts' && searchParams.has('ids')) {
        const ids = searchParams.get('ids')!.split(',');
        return Response.json({
          accounts: authors.filter((author) => author.id && ids.includes(author.id)),
          next: null,
        });
      }
      if (pathname !== `/v1/publication-places/${PAGE_GLOBAL_CONTEXT}/threads`) return previous(input, init);
      const rank = searchParams.get('sort') === 'hot';
      const active = searchParams.get('sort') === 'recent';
      if (scenario === 'activity' && memberReplyVisible !== reader) {
        memberReplyVisible = reader;
        resetQuestionExamples();
        seedAcceptedQuestionAnswer(1, { concealed: !memberReplyVisible });
      }
      const next = rank ? hotCursor : active ? activeCursor : newCursor;
      const cursor = searchParams.get('cursor');
      const last = next + 'last';
      if (cursor && cursor !== next && cursor !== last)
        return Response.json({ code: 'invalid_cursor' }, { status: 400 });
      if (scenario === 'unavailable' && !failed) {
        failed = true;
        return Response.json({ code: 'dependency_unavailable' }, { status: 503 });
      }
      if (rank && scenario === 'delayed' && !cursor && !releaseHot) {
        await new Promise<void>((resolve) => {
          releaseHot = resolve;
        });
      }
      const blank = scenario === 'empty' || (scenario === 'sparse' && !cursor);
      const status = searchParams.get('replyStatus');
      const query = searchParams.get('query')?.toLowerCase() ?? '';
      const questionsOnly = searchParams.get('questionsOnly') === 'yes';
      const answersEnabled = globalAnswersEnabled();
      if (status === 'answered' && !answersEnabled) return Response.json({ code: 'invalid_request' }, { status: 400 });
      const ordinary = [...(rank ? hot : newest), ...second, conversationUntitled];
      // Reply-presence queues include the pin in ordinary order so sparse pages can resume within it.
      const separatePin = !status || (status === 'answered' && !active);
      if (!separatePin) ordinary.push(conversationDiscussion);
      if (!rank && !active) ordinary.sort(newestPublication);
      if (searchParams.get('sort') === 'oldest') ordinary.reverse();
      const matches = (row: typeof questionThread) =>
        (!questionsOnly || row.question) &&
        ((row.title ?? '') + ' ' + publicPostText(row.firstPost)).toLowerCase().includes(query);
      const select = (rows: (typeof questionThread)[]) =>
        rows
          .filter(matches)
          .map(globalBoardRow)
          .filter((row) => !status || row.activity.replyStatus === status);
      const found = scenario === 'empty' ? [] : select(ordinary);
      if (active) {
        const at = (row: (typeof found)[number]) => row.activity.latestReply?.at ?? row.publishedAt ?? row.createdAt;
        found.sort((a, b) => at(b).localeCompare(at(a)) || b.id.localeCompare(a.id));
      }
      // Preserve a final short window so the story can revisit two prior cursors.
      const boundary = newest.length + second.length;
      const start = cursor === last ? boundary : cursor ? newest.length : 0;
      const end = cursor === last ? found.length : cursor ? boundary : newest.length;
      const threads = blank ? [] : found.slice(start, end);
      const pinnedThreads = !separatePin || blank || cursor ? [] : select([conversationDiscussion]);
      return Response.json({
        placeId: PAGE_GLOBAL_CONTEXT,
        pinnedThreads,
        threads,
        questions: answersEnabled
          ? [...pinnedThreads, ...threads].map(({ id, activity }) => ({
              threadId: id,
              status: activity.replyStatus,
              answer: publicAcceptedAnswer(id),
            }))
          : undefined,
        next: found.length > end ? (cursor ? last : next) : null,
        rankRefreshedAt: rank && threads.length ? '2026-12-01T09:30:00.000Z' : null,
      });
    }) as typeof fetch;
    globalThis.fetch = recorded;
    return () => {
      releaseHot?.();
      releaseHot = undefined;
      if (globalThis.fetch === recorded) globalThis.fetch = previous;
      resetQuestionExamples();
      releasePolicy();
    };
  };
}

const meta = {
  title: 'Community/Discussions/Global',
  id: 'pages-community-global-discussions',
  component: PageStory,
  parameters: { layout: 'fullscreen' },
  args: {
    visitor: 'Signed Out',
    path: '/discussions',
    prepareSessionOnEntry: true,
    prepareFixture: directory('normal'),
  },
} satisfies Meta<typeof PageStory>;
export default meta;
type Story = StoryObj<typeof meta>;

export const NewDiscussions: Story = {
  name: 'Latest discussions as a visitor',
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const pins = await canvas.findByRole('region', { name: m.board_pin_section_heading() });
    await expect(within(pins).getByRole('link', { name: conversationDiscussion.title! })).toBeVisible();
    await expect(canvas.getByRole('link', { name: conversationLong.title! })).toBeVisible();
    const rows = within(canvas.getByRole('list', { name: m.board_directory_discussion() }));
    const answer = rows.getByText(m.board_question_answered()).closest('a');
    await expect(answer).toBeVisible();
    await expect(answer).toHaveAttribute(
      'href',
      exactRevisionHref(publicAcceptedAnswer(otherAuthorsQuestionThread.id)!, getLocale()),
    );
    const noReplies = rows.getByRole('link', { name: unansweredQuestionThread.title! }).closest('li')!;
    await expect(noReplies).toHaveTextContent(m.discussion_no_replies());
    await expect(canvas.getAllByRole('link', { name: 'Mira Okabe' })[0]).toHaveAttribute(
      'href',
      `/${getLocale()}/@mira`,
    );
    await expect(canvasElement.scrollWidth).toBeLessThanOrEqual(canvasElement.clientWidth + 1);
  },
};
export const RepliesWithoutAnswers: Story = {
  name: 'Find discussions with replies before answers are enabled',
  args: { path: '/discussions?sort=hot', prepareFixture: directory('off'), previewNewTabs: true },
};

export const GlobalAnswers: Story = {
  name: 'Global moderator sets the answer policy',
  args: {
    visitor: 'Signed In',
    credentialMode: 'session',
    accountId: globalAnswerModerator,
  },
};

// Exercise the private endpoints through the ordinary discussion list. An empty
// disclosed page can still have a continuation on either tab.
function readingPlaces(interrupted: boolean) {
  return () => {
    const releaseDirectory = directory('normal')();
    const releaseRequests = prepareStoryServerRequests();
    const previous = globalThis.fetch;
    let pending = interrupted;
    const recorded = (async (input: RequestInfo | URL, init?: RequestInit) => {
      const request = new Request(input, init);
      const { origin, pathname, searchParams } = new URL(request.url);
      const saved = pathname === '/v1/me/thread-reading-positions';
      if (
        origin !== storyKernelOrigin ||
        request.method !== 'GET' ||
        (!saved && pathname !== '/v1/me/thread-read-frontiers')
      )
        return previous(input, init);
      if (
        request.headers.get('authorization') !== 'Bearer recorded-story-token' ||
        storyAccountId() !== discussionReaderId
      )
        return Response.json({}, { status: 401 });
      const cursors = [null, 'quiet', 'winter', 'lines'];
      const page = cursors.indexOf(searchParams.get('cursor'));
      if (page < 0) return Response.json({ code: 'invalid_cursor' }, { status: 400 });
      if (pending && page === 2) {
        pending = false;
        // Leave the reader a chance to stop before the delayed rejection arrives.
        await new Promise((resolve) => setTimeout(resolve, 2_000));
        return Response.json({}, { status: 503 });
      }
      const threads = [[conversationDiscussion, conversationUntitled], [], [conversationLong], [questionThread]][page]!;
      return Response.json({
        next: cursors[page + 1] ?? null,
        items: threads.map((thread) => {
          const heading = { threadId: thread.id, title: thread.title, kind: 'discussion' };
          const frontier = readingFrontier(thread);
          const postId = frontier.next.postId;
          if (saved) return { ...heading, position: postId ? { state: 'saved', postId } : { state: 'restart' } };
          return { ...heading, frontier };
        }),
      });
    }) as typeof fetch;
    globalThis.fetch = recorded;
    return () => {
      if (globalThis.fetch === recorded) globalThis.fetch = previous;
      releaseRequests();
      releaseDirectory();
    };
  };
}

export const ReadingPlaces: Story = {
  tags: ['interaction'],
  name: 'Find the translation question on a later page',
  args: {
    visitor: 'Signed In',
    credentialMode: 'session',
    accountId: discussionReaderId,
    prepareFixture: readingPlaces(false),
  },
  play: async (context) => {
    await pageReady(context);
    await userEvent.click(
      await within(context.canvasElement).findByRole('button', {
        name: m.board_directory_discussion() + ' · ' + m.thread_content_more_actions(),
      }),
    );
    await userEvent.click(await screen.findByRole('button', { name: m.thread_saved_discussions_title() }));
    const dialog = within(await screen.findByRole('dialog', { name: m.thread_saved_discussions_title() }));
    await userEvent.click(await dialog.findByRole('button', { name: m.thread_saved_discussions_resumable() }));
    const title = dialog.getByRole('searchbox', { name: m.thread_saved_discussions_find() });
    await userEvent.type(title, 'translation');
    await expect(await dialog.findByText(questionThread.title!, {}, { timeout: 5_000 })).toBeVisible();
    await expect(title).toHaveFocus();
    await userEvent.click(dialog.getByRole('button', { name: m.thread_saved_discussions_resumable() }));
    await userEvent.clear(title);
    await userEvent.type(title, m.threads_untitled());
    await expect(await dialog.findByText(m.threads_untitled(), {}, { timeout: 5_000 })).toBeVisible();
  },
};

export const InterruptedPlaces: Story = {
  name: 'Retry at the interrupted discussion page',
  args: { ...ReadingPlaces.args, prepareFixture: readingPlaces(true) },
};

export const HotDiscussions: Story = {
  name: 'Popular discussions as a member',
  args: {
    visitor: 'Signed In',
    credentialMode: 'session',
    accountId: discussionReaderId,
    path: '/discussions?sort=hot',
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const start = await canvas.findByRole('link', { name: m.board_start_thread() });
    const href = new URL(start.getAttribute('href')!, window.location.href);
    await expect(href.pathname).toBe(`/${getLocale()}/discussions/new/${PAGE_GLOBAL_CONTEXT}`);
    await expect(href.searchParams.get('returnTo')).toBe(discussionWindowHref(getLocale(), { sort: 'hot' }));
  },
};
export const VisibleActivity: Story = {
  name: 'A member sees a new reply on an older question',
  args: {
    visitor: 'Signed In',
    credentialMode: 'session',
    accountId: discussionReaderId,
    path: '/discussions?sort=active',
    prepareFixture: directory('activity'),
  },
  play: async ({ canvasElement }) => {
    await within(canvasElement).findByRole('link', { name: questionThread.title! });
    const row = canvasElement.querySelector('ol [data-content-item-link="discussion"]')!;
    await expect(row).toHaveAccessibleName(questionThread.title!);
    const origin = discussionWindowHref(getLocale(), { sort: 'active' });
    const times = row.closest('li')!.querySelectorAll('time');
    await expect(times).toHaveLength(1);
    await expect(times[0]).toHaveAttribute('datetime', questionReplies[1]!.createdAt);
    await expect(row.closest('li')!.querySelector('[data-discussion-activity]')).toHaveAttribute(
      'href',
      threadLocation(getLocale(), questionThread, undefined, questionReplies[1]!.id, undefined, origin),
    );
  },
};

let activityVisit: PageStoryContext | undefined;
function captureActivityWindow(context: PageStoryContext) {
  activityVisit = context;
  return () => {
    if (activityVisit === context) activityVisit = undefined;
  };
}

export const ActivityReturnInteraction: Story = {
  tags: ['!dev', 'interaction'],
  args: { ...VisibleActivity.args, onReady: captureActivityWindow },
  play: async ({ canvasElement }) => {
    const view = within(canvasElement);
    const question = await view.findByRole('link', { name: questionThread.title! });
    const latest = question.closest('li')!.querySelector<HTMLAnchorElement>('a[data-discussion-activity]')!;
    latest.focus();
    await userEvent.keyboard('{Enter}');
    await view.findByRole('heading', { name: questionThread.title!, level: 1 });
    await waitFor(() => expect(canvasElement.querySelector('#post-' + questionReplies[1]!.id)).toBeVisible());
    const back = within(canvasElement.querySelector<HTMLElement>('[data-slot="conversation-navigation"]')!).getByRole(
      'link',
      { name: m.board_directory_global() },
    );
    back.focus();
    await userEvent.keyboard('{Enter}');
    const activity = () => canvasElement.querySelector(`a[data-discussion-activity="${questionThread.id}"]`);
    await waitFor(() => expect(activity()).toHaveFocus());
    const unread = () =>
      canvasElement.querySelector<HTMLButtonElement>(`button[data-history-return-key="unread-${questionThread.id}"]`)!;
    unread().focus();
    await userEvent.keyboard('{Enter}');
    await userEvent.click(await screen.findByRole('button', { name: m.thread_unread_jump() }));
    await waitFor(() => expect(canvasElement.querySelector('#post-' + questionReplies[1]!.id)).toBeVisible());
    await userEvent.click(
      within(canvasElement.querySelector<HTMLElement>('[data-slot="conversation-navigation"]')!).getByRole('link', {
        name: m.board_directory_global(),
      }),
    );
    await waitFor(() => expect(unread()).toHaveFocus());

    // An account change in a second tab replaces the reader without remounting this route.
    const { queryClient, router } = activityVisit!;
    setStoryRequestContext({ visitor: 'Signed Out', url: router.state.location.publicHref });
    queryClient.setQueryData(sessionQuery.queryKey, { state: 'signed-out', subject: null, csrfToken: null });
    await waitFor(() => expect(view.queryByRole('link', { name: questionThread.title! })).toBeNull());
    await view.findByRole('link', { name: largeConversationThread.title! });
    await expect(view.queryAllByText(m.discussion_check_unread())).toHaveLength(0);
    await expect(activity()).toBeNull();
  },
};

const nextDiscussionPage = (page: number) =>
  [m.search_window_next(), m.library_window_number({ page }), m.rw_discussion_pages_after_list()].join(' · ');

export const WithheldActivity: Story = {
  name: 'A guest sees the earlier visible reply on the next page',
  args: { path: '/discussions?sort=active', prepareFixture: directory('activity') },
  play: async ({ canvasElement }) => {
    const view = within(canvasElement);
    const nav = await view.findByRole('navigation', { name: m.rw_discussion_pages_after_list() });
    await expect(view.queryByRole('link', { name: questionThread.title! })).toBeNull();
    await userEvent.click(within(nav).getByRole('link', { name: nextDiscussionPage(2) }));
    const question = await view.findByRole('link', { name: questionThread.title! });
    const row = question.closest('li')!;
    const origin = discussionWindowHref(getLocale(), { sort: 'active', cursor: activeCursor });
    await expect(row.querySelector('[data-discussion-activity]')).toHaveAttribute(
      'href',
      threadLocation(getLocale(), questionThread, undefined, questionReplies[0]!.id, undefined, origin),
    );
    await expect(row).not.toHaveTextContent(m.board_question_answered());
  },
};

export const AnsweredQuestions: Story = {
  args: { path: '/discussions?replyStatus=answered&questionsOnly=yes' },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(await canvas.findByRole('link', { name: questionThread.title! })).toBeVisible();
    const selected = publicAcceptedAnswer(questionThread.id)!;
    const jump = canvas.getByRole('link', { name: m.board_question_answered() + ' · ' + questionThread.title });
    await expect(jump).toHaveAttribute('href', exactRevisionHref(selected, getLocale()));
    const filter = await canvas.findByRole('button', { name: (name) => name.startsWith(m.search_filters()) });
    await expect(filter).toHaveTextContent(m.board_question_answered());
    await userEvent.click(filter);
    const panel = within(
      await within(canvasElement.ownerDocument.body).findByRole('dialog', { name: m.search_filters() }),
    );
    const status = panel.getByRole('combobox', { name: m.board_question_filter() });
    await waitFor(() => expect(status).toBeVisible());
    await expect(status).toHaveTextContent(m.board_question_answered());
    const check = panel.getByRole('checkbox', { name: m.board_discussion_questions_only() });
    await expect(check).toBeChecked();
    await userEvent.click(check);
    await expect(status).toHaveTextContent(m.board_question_answered());
    await chooseSelectOptionByName(status, m.board_discussion_any_status());
    await chooseSelectOptionByName(status, m.board_question_answered());
    await expect(check).not.toBeChecked();
    await expect(panel.getByRole('link', { name: m.board_discussion_reset() })).toBeVisible();
    await userEvent.keyboard('{Escape}');
    await waitFor(() =>
      expect(canvas.getByRole('button', { name: (name) => name.startsWith(m.search_filters()) })).toHaveFocus(),
    );
  },
};

const replyPhrase = 'restores the pause';

function matchedAnswer() {
  const reply = questionReplies[1]!;
  const place = discussionWindowHref(getLocale(), { sort: 'hot', replyStatus: 'answered', questionsOnly: 'yes' });
  return {
    context: threadLocation(getLocale(), questionThread, undefined, reply.id, undefined, place),
    version: exactRevisionHref({ postId: reply.id, revisionId: reply.revisionId }, getLocale()),
  };
}

// Keep the submitted search and position in the original tab.
function answerTab(destination: URL) {
  const href = destination.pathname + destination.search + destination.hash;
  const { context, version } = matchedAnswer();
  if (href !== context && href !== version) return;
  const preview = new URL('iframe.html', window.location.href);
  preview.searchParams.set('viewMode', 'story');
  preview.searchParams.set('id', 'pages-community-global-discussions--find-answer-in-replies');
  preview.searchParams.set('globals', 'locale:' + getLocale());
  preview.searchParams.set('answer', href === context ? 'context' : 'version');
  return preview;
}

function answerDestination() {
  const target = new URLSearchParams(window.location.search).get('answer');
  return target === 'context' || target === 'version' ? matchedAnswer()[target] : undefined;
}

export const FindAnswerInReplies: Story = {
  name: 'Find a phrase from an answer after opening posts have no matches',
  args: { path: '/discussions?sort=hot&replyStatus=answered&questionsOnly=yes' },
  render: (args) => <PageStory {...args} path={answerDestination() ?? args.path} previewNewTabs={answerTab} />,
  play: async (story) => {
    if (answerDestination()) return;
    await pageReady(story);
    const canvas = within(story.canvasElement);
    const opening = await waitFor(() => {
      const field = canvas.getByRole('searchbox', { name: m.board_discussion_search_label() });
      expect(field.closest('header')).toBeTruthy();
      return field;
    });
    await userEvent.type(opening, replyPhrase + '{Enter}');
    await canvas.findByText(m.board_discussion_search_open_empty());
    await userEvent.click(await canvas.findByRole('button', { name: m.board_discussion_search_replies_choose() }));
    const screen = within(story.canvasElement.ownerDocument.body);
    const picker = within(await screen.findByRole('search', { name: m.thread_search_replies() }));
    await expect(picker.getByRole('searchbox', { name: m.gapreplysearch_field() })).toHaveValue(replyPhrase);
    const submit = picker.getByRole('button', { name: m.search_submit() });
    await userEvent.click(submit);
    const matches = await screen.findByRole('list', { name: m.thread_search_replies() });
    await expect(within(matches).getByText(/Which translation keeps the repeated line/)).toBeVisible();
    await expect(within(matches).getByText(/restores the pause/)).toBeVisible();
    const [context, version] = within(matches).getAllByRole('link');
    await expect(context).toHaveAttribute('href', matchedAnswer().context);
    await expect(context).toHaveAttribute('target', '_blank');
    await expect(version).toHaveAttribute('href', matchedAnswer().version);
  },
};

export const WithdrawnAnswer: Story = {
  args: { path: '/discussions?replyStatus=answered&questionsOnly=yes', prepareFixture: directory('withdrawn') },
};
export const Empty: Story = { args: { prepareFixture: directory('empty') } };
export const Sparse: Story = {
  args: { prepareFixture: directory('sparse'), path: '/discussions?sort=hot' },
  play: async ({ canvasElement }) => {
    const view = within(canvasElement);
    const question = await view.findByRole('link', { name: questionThread.title! });
    const origin = discussionWindowHref(getLocale(), { sort: 'hot', cursor: hotCursor });
    await expect(question).toHaveAttribute(
      'href',
      threadLocation(getLocale(), questionThread, undefined, undefined, undefined, origin),
    );
    const pages = () => within(view.getByRole('navigation', { name: m.rw_discussion_pages_after_list() }));
    await userEvent.click(pages().getByRole('link', { name: nextDiscussionPage(2) }));
    await waitFor(() =>
      expect(pages().getByRole('status', { name: m.library_window_number({ page: 2 }) })).toBeVisible(),
    );
    const previous = pages().getByRole('link', {
      name: [m.search_window_previous(), m.library_window_number({ page: 1 }), m.rw_discussion_pages_after_list()].join(
        ' · ',
      ),
    });
    await expect(previous).toHaveAttribute('href', origin);
    await userEvent.click(previous);
    await expect(await view.findByRole('link', { name: questionThread.title! })).toBeVisible();
  },
};
export const Expired: Story = {
  args: { path: '/discussions?sort=hot&replyStatus=answered&questionsOnly=yes&cursor=expired' },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await canvas.findByText(m.board_discussion_search_restart_help());
    const filters = within(canvas.getByRole('search', { name: m.board_discussion_search_label() }));
    await expect(filters.getByText(m.board_question_answered())).toBeVisible();
    await expect(filters.getByRole('link', { name: m.board_discussion_reset() })).toBeVisible();
    await expect(canvas.getByRole('link', { name: m.board_directory_restart() })).toHaveAttribute(
      'href',
      expect.stringContaining('replyStatus=answered&questionsOnly=yes'),
    );
  },
};
export const Unavailable: Story = { args: { prepareFixture: directory('unavailable') } };

export const DiscussionMenuInteraction: Story = {
  tags: ['!dev', 'interaction'],
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const pins = within(await canvas.findByRole('region', { name: m.board_pin_section_heading() }));
    const name = `${m.report_more()}: ${conversationDiscussion.title}`;
    const more = () => pins.getByRole('button', { name });
    more().focus();
    await userEvent.keyboard('{Enter}');
    const sheet = window.matchMedia('(max-width: 767px), (pointer: coarse)').matches;
    const menu = await screen.findByRole(sheet ? 'dialog' : 'menu', { name: sheet ? m.report_more() : name });
    const actions = within(menu);
    const copy = await actions.findByRole(sheet ? 'button' : 'menuitem', { name: m.report_copy() });
    await waitFor(() => expect(copy).toBeVisible());
    await expect(screen.queryByText(m.thread_content_edit())).toBeNull();
    if (sheet) await expect(menu).toHaveAccessibleDescription(conversationDiscussion.title!);
    else await waitFor(() => expect(copy).toHaveFocus());
    await userEvent.keyboard('{Escape}');
    await waitFor(() => {
      expect(menu).not.toBeInTheDocument();
      expect(more()).toHaveFocus();
    });
    await expect(pins.getByRole('link', { name: conversationDiscussion.title! })).toBeVisible();

    // A blocked copy must leave the URL in its own row and the trigger beside the title.
    const clipboard = Object.getOwnPropertyDescriptor(navigator, 'clipboard');
    const left = more().getBoundingClientRect().left;
    try {
      Object.defineProperty(navigator, 'clipboard', { configurable: true, value: undefined });
      await userEvent.click(more());
      await userEvent.click(await screen.findByRole(sheet ? 'button' : 'menuitem', { name: m.report_copy() }));
      const field = await pins.findByRole('textbox', { name: m.report_copy_recovery_link_label() });
      await expect(field).toHaveAccessibleDescription(
        `${m.report_copy_recovery_description()} ${conversationDiscussion.title}`,
      );
      await expect(field).toHaveValue(
        new URL(threadLocation(getLocale(), conversationDiscussion), location.origin).href,
      );
      await expect(field.getBoundingClientRect().right).toBeLessThanOrEqual(canvasElement.clientWidth);
      await expect(more().getBoundingClientRect().left).toBeCloseTo(left, 0);
      field.focus();
      await userEvent.keyboard('{Escape}');
      await waitFor(() => expect(more()).toHaveFocus());
    } finally {
      if (clipboard) Object.defineProperty(navigator, 'clipboard', clipboard);
      else Reflect.deleteProperty(navigator, 'clipboard');
    }
  },
};

export const GuestStartInteraction: Story = {
  tags: ['!dev', 'interaction'],
  play: async ({ canvasElement }) => {
    const start = await within(canvasElement).findByRole('button', { name: m.board_start_thread() });
    await userEvent.click(start);
    const dialog = await screen.findByRole('dialog', { name: m.board_start_thread() });
    await expect(within(dialog).getByRole('link', { name: m.account_sign_in() })).toHaveAttribute(
      'href',
      expect.stringContaining(encodeURIComponent(`/${getLocale()}/discussions/new/${PAGE_GLOBAL_CONTEXT}`)),
    );
    await userEvent.keyboard('{Escape}');
    await waitFor(() => expect(start).toHaveFocus());
  },
};

export const GuestWatchInteraction: Story = {
  tags: ['interaction'],
  args: { path: '/discussions?sort=hot' },
  play: async ({ canvasElement }) => {
    const bell = await within(canvasElement).findByRole('button', { name: m.realm_follow_discussion_notifications() });
    await userEvent.click(bell);
    const watch = await screen.findByRole('button', { name: m.board_watch_start() });
    await userEvent.click(watch);
    const dialog = await screen.findByRole('dialog', { name: m.board_watch_start() });
    const login = within(dialog).getByRole('link', { name: m.account_sign_in() });
    await expect(new URL(login.getAttribute('href')!, window.location.href).searchParams.get('return_to')).toBe(
      `/${getLocale()}/discussions?sort=hot`,
    );
    await userEvent.keyboard('{Escape}');
    await waitFor(() => expect(watch).toHaveFocus());
    await userEvent.keyboard('{Escape}');
    await waitFor(() => expect(bell).toHaveFocus());
  },
};

export const ExpiredRestartInteraction: Story = {
  tags: ['!dev', 'interaction'],
  args: { path: '/discussions?sort=hot&cursor=expired' },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await canvas.findByText(m.rw_discussion_expired());
    await userEvent.click(canvas.getByRole('link', { name: m.board_directory_restart() }));
    await canvas.findByRole('region', { name: m.board_pin_section_heading() });
    await expect(canvas.getByRole('button', { name: `${m.board_sort_label()} ${m.board_sort_hot()}` })).toBeVisible();
    await expect(canvasElement.querySelector('ol [data-content-item-link="discussion"]')).toHaveAccessibleName(
      otherAuthorsQuestionThread.title!,
    );
  },
};

export const RetryInteraction: Story = {
  tags: ['!dev', 'interaction'],
  args: { prepareFixture: directory('unavailable') },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(await canvas.findByRole('button', { name: m.subject_section_retry() }));
    await expect(await canvas.findByRole('link', { name: conversationLong.title! })).toBeVisible();
    await expect(canvas.queryByText(m.rw_discussion_unavailable())).toBeNull();
  },
};

export const SortAndReturnInteraction: Story = {
  tags: ['!dev', 'interaction'],
  args: { prepareFixture: directory('delayed') },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const sort = await canvas.findByRole('button', { name: `${m.board_sort_label()} ${m.board_sort_new()}` });
    await userEvent.click(sort);
    const hotLink = await within(canvasElement.ownerDocument.body).findByRole('menuitem', { name: m.board_sort_hot() });
    await userEvent.click(hotLink);
    await waitFor(() => expect(releaseHot).toBeDefined());
    try {
      await waitFor(() => expect(sort).toHaveFocus());
      await waitFor(() => expect(canvasElement.querySelector('[data-slot="loading-feedback"]')).toBeVisible());
      await expect(sort).toHaveTextContent(m.board_sort_new());
      await expect(canvas.getByRole('link', { name: largeConversationThread.title! })).toBeVisible();
    } finally {
      releaseHot?.();
    }
    await waitFor(() => expect(sort).toHaveTextContent(m.board_sort_hot()));
    await waitFor(() =>
      expect(canvasElement.querySelector('ol [data-content-item-link="discussion"]')).toHaveAccessibleName(
        otherAuthorsQuestionThread.title!,
      ),
    );
    const pages = () => within(canvas.getByRole('navigation', { name: m.rw_discussion_pages_after_list() }));
    const next = pages().getByRole('link', { name: nextDiscussionPage(2) });
    next.focus();
    await userEvent.keyboard('{Enter}');
    const question = await canvas.findByRole('link', { name: questionThread.title! });
    const origin = discussionWindowHref(getLocale(), { sort: 'hot', cursor: hotCursor });
    await expect(question).toHaveAttribute(
      'href',
      threadLocation(getLocale(), questionThread, undefined, undefined, undefined, origin),
    );
    await expect(canvas.queryByRole('region', { name: m.board_pin_section_heading() })).toBeNull();
    await waitFor(() => expect(canvas.getByRole('region', { name: m.board_directory_discussion() })).toHaveFocus());
    await userEvent.tab();
    await expect(question).toHaveFocus();
    await userEvent.keyboard('{Enter}');
    await canvas.findByRole('heading', { level: 1, name: questionThread.title! });
    const breadcrumb = within(canvasElement.querySelector<HTMLElement>('[data-slot="conversation-navigation"]')!);
    const back = breadcrumb.getByRole('link', { name: m.board_directory_global() });
    await expect(back).toHaveAttribute('href', `${origin}#discussion-${questionThread.id}`);
    await userEvent.click(back);
    await waitFor(() => expect(canvas.getByRole('link', { name: questionThread.title! })).toHaveFocus());
    await expect(canvas.getByRole('button', { name: `${m.board_sort_label()} ${m.board_sort_hot()}` })).toBeVisible();
    await expect(pages().getByRole('status', { name: m.library_window_number({ page: 2 }) })).toBeVisible();
    await userEvent.click(pages().getByRole('link', { name: nextDiscussionPage(3) }));
    await waitFor(() =>
      expect(pages().getByRole('status', { name: m.library_window_number({ page: 3 }) })).toBeVisible(),
    );
    await userEvent.click(
      pages().getByRole('link', {
        name: [m.library_window_number({ page: 1 }), m.rw_discussion_pages_after_list()].join(' · '),
      }),
    );
    await canvas.findByRole('region', { name: m.board_pin_section_heading() });
    await expect(pages().getByRole('status', { name: m.library_window_number({ page: 1 }) })).toBeVisible();
    await expect(canvas.getByRole('button', { name: `${m.board_sort_label()} ${m.board_sort_hot()}` })).toBeVisible();
  },
};

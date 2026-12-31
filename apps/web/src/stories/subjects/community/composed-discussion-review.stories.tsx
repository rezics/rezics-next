import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, userEvent, waitFor, within } from 'storybook/test';
import { discussionReaderId } from '../../../kernel/fake/board-conversation';
import { limitedFoxReader } from '../../../kernel/fake/subject-community';
import { m } from '../../../paraglide/messages.js';
import { visitedPageName } from '../../support/visited-page-name';
import { PageStory, pagePaths, pageReady } from '../../page';

const meta = {
  title: 'Subjects/Community/Composed Discussion Review',
  id: 'pages-subjects-composed-discussion-review',
  parameters: { layout: 'fullscreen' },
} satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;

export const Overview: Story = {
  render: () => <PageStory visitor="Signed Out" path={pagePaths.subject} />,
  play: async (context) => {
    await pageReady(context);
    const canvas = within(context.canvasElement);
    await expect(await canvas.findByRole('link', { name: 'A small book with lasting questions' })).toBeVisible();
    const join = canvas.getByRole('navigation', { name: m.subject_community_join() });
    const discussion = within(join).getByRole('link', { name: new RegExp(m.subject_discussion()) });
    await expect(discussion).toHaveAttribute('href', expect.stringMatching(/\/discussion$/));
    await expect(discussion).toBeVisible();
  },
};

export const ReviewContinuation: Story = {
  render: () => <PageStory visitor="Signed Out" path={pagePaths.subject} />,
  play: async (context) => {
    await pageReady(context);
    const canvas = within(context.canvasElement);
    const heading = await canvas.findByRole('link', { name: m.subject_book_community_reviews() });
    await userEvent.click(heading);
    const reviews = await canvas.findByRole('region', { name: m.subject_reviews() });
    const more = await within(reviews).findByRole('link', { name: visitedPageName(2) });
    await userEvent.click(more);
    await expect(await canvas.findByRole('link', { name: 'Reading it again' })).toBeVisible();
    await userEvent.keyboard('{Control>}k{/Control}');
    await expect(canvas.getByRole('searchbox', { name: m.subject_book_review_search() })).toHaveFocus();
    await expect(context.canvasElement.querySelector('[data-slot="community-next"]')).toBeNull();
  },
};

export const DiscussionContinuation: Story = {
  render: () => (
    <PageStory visitor="Signed Out" path={`${pagePaths.subject}/discussion?node=threads&cursor=community-next`} />
  ),
  play: async (context) => {
    await pageReady(context);
    const canvas = within(context.canvasElement);
    await expect(await canvas.findByRole('link', { name: 'The final meeting' })).toBeVisible();
    await expect(context.canvasElement.querySelector('[data-slot="community-next"]')).toBeNull();
  },
};

export const CursorRefused: Story = {
  render: () => <PageStory visitor="Signed Out" path={`${pagePaths.subject}/reviews?node=reviews&cursor=refuse`} />,
  play: async (context) => {
    await pageReady(context);
    const canvas = within(context.canvasElement);
    await expect(await canvas.findByText(m.subject_community_frontier_expired())).toBeVisible();
    const restart = canvas.getByRole('link', { name: m.subject_relation_restart() });
    await expect(restart).toHaveAttribute('href', expect.stringMatching(/\/reviews#reviews$/));
  },
};

const foxTitle = 'What does the fox teach the prince?';

function activeDiscussion(accountId: string) {
  return (
    <PageStory
      visitor="Signed In"
      credentialMode="session"
      accountId={accountId}
      prepareSessionOnEntry
      path={`${pagePaths.subject}/discussion?sort=active#subject-community-feed`}
    />
  );
}

export const Active: Story = {
  name: 'Recent activity · an older discussion receives a reply',
  render: () => activeDiscussion(discussionReaderId),
};

export const Withheld: Story = {
  name: 'Recent activity · the latest reply is hidden from this reader',
  render: () => activeDiscussion(limitedFoxReader),
};

function questionList(accountId: string, status: 'answered' | 'unaccepted') {
  return (
    <PageStory
      visitor="Signed In"
      credentialMode="session"
      accountId={accountId}
      prepareSessionOnEntry
      path={`${pagePaths.subject}/questions?sort=oldest&replyStatus=${status}`}
    />
  );
}

export const AnsweredQuestions: Story = {
  name: 'Oldest questions · the accepted answer precedes a later reply',
  render: () => questionList(discussionReaderId, 'answered'),
};

export const RepliesWithoutAnswer: Story = {
  name: 'Oldest questions · a second reader sees only the later reply',
  render: () => questionList(limitedFoxReader, 'unaccepted'),
};

export const ReadAndReply: Story = {
  render: () => (
    <PageStory
      visitor="Signed In"
      credentialMode="session"
      accountId={discussionReaderId}
      prepareSessionOnEntry
      path={`${pagePaths.subject}/discussion`}
    />
  ),
  play: async (context) => {
    await pageReady(context);
    const canvas = within(context.canvasElement);
    const replyLink = () =>
      within(canvas.getByRole('link', { name: foxTitle }).closest('li')!).getByRole('link', {
        name: m.thread_posts_heading(),
      });
    await canvas.findByRole('link', { name: foxTitle });
    const replies = replyLink();
    const origin = new URL(replies.getAttribute('href')!, document.baseURI).searchParams.get('subjectReturn');
    replies.focus();
    await userEvent.keyboard('{Enter}');
    await waitFor(() =>
      expect(context.canvasElement.querySelector('#thread-posts-heading')?.parentElement).toHaveFocus(),
    );
    const reply = await waitFor(() => {
      const first = context.canvasElement.querySelector<HTMLElement>('[data-slot="conversation-reply"]')!;
      const action = within(first).getByRole('button', { name: m.thread_reply_to_post() });
      expect(action).toBeEnabled();
      return action;
    });
    await userEvent.click(reply);
    const toThread = await canvas.findByRole('button', { name: m.thread_reply_cancel_target() });
    await expect(canvas.getByRole('button', { name: m.thread_write_send() })).toHaveAccessibleDescription(/Noa Lin/u);
    await userEvent.click(toThread);
    const back = canvas.getByRole('link', { name: m.subject_discussion() });
    await expect(back).toHaveAttribute('href', origin!);
    await userEvent.click(back);
    await waitFor(() => expect(replyLink()).toHaveFocus());
  },
};

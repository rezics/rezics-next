import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, userEvent, waitFor, within } from 'storybook/test';
import { prepareStoryServerRequests } from '../../../../.storybook/react-start';
import { PageStory, type PageStoryContext, pagePaths, pageReady } from '../../page';
import { conversationDiscussionReplies } from '../../../kernel/fake/board-conversation';
import { changeReviewVoteElsewhere, holdHomeFeedRequest } from '../../../kernel/fake/home-feed-stories';
import { m } from '../../../paraglide/messages.js';

let visit: PageStoryContext | undefined;

function ReviewFeed({
  visitor,
  selected,
  interruption,
}: {
  visitor: 'Signed In' | 'Signed Out';
  selected: boolean;
  interruption?: 'review-vote-lost' | 'review-vote-interrupted';
}) {
  return (
    <PageStory
      visitor={visitor}
      path={pagePaths.home}
      homeFeedFixture={interruption ?? (selected ? 'review-selected' : 'review-omitted')}
      prepareFixture={prepareStoryServerRequests}
      onReady={(context) => {
        visit = context;
        return () => {
          if (visit === context) visit = undefined;
        };
      }}
    />
  );
}

const meta = {
  title: 'Feeds/Home/Review Votes',
  id: 'pages-discovery-home-native-reactions-prepared',
  component: ReviewFeed,
  parameters: { layout: 'fullscreen' },
  args: { visitor: 'Signed In', selected: false },
} satisfies Meta<typeof ReviewFeed>;
export default meta;
type Story = StoryObj<typeof meta>;

export const CurrentViewer: Story = {
  name: 'Read without vote counts',
  play: async (context) => {
    await pageReady(context);
    const title = await within(context.canvasElement).findByRole('link', {
      name: 'A small book with lasting questions',
    });
    const row = title.closest('li')!;
    await expect(row.querySelector('[data-slot="feed-reaction-cluster"]')).toBeNull();
    await expect(row.querySelector('[data-slot="community-activity"]')).toBeVisible();
  },
};

export const Anonymous: Story = {
  name: 'Sign in to vote on a review',
  args: { visitor: 'Signed Out', selected: true },
};

export const LostVote: Story = {
  name: 'Downvote recorded before a lost response',
  args: { selected: true, interruption: 'review-vote-lost' },
};
export const InterruptedVote: Story = {
  name: 'Downvote interrupted before recording',
  args: { selected: true, interruption: 'review-vote-interrupted' },
};

export const ReviewWithCurrentAdvice: Story = {
  name: 'Change a vote on a review',
  args: { selected: true },
  play: async (context) => {
    await pageReady(context);
    const canvas = within(context.canvasElement);
    const row = () => within(canvas.getByRole('link', { name: 'A small book with lasting questions' }).closest('li')!);
    const up = () => row().getByRole('button', { name: new RegExp(m.reaction_upvote()) });
    const down = () => row().getByRole('button', { name: new RegExp(m.reaction_downvote()) });
    await waitFor(() => expect(up()).toHaveAttribute('aria-pressed', 'true'));
    await waitFor(() => expect(down()).toBeEnabled());
    await userEvent.click(down());
    await waitFor(() => expect(down()).toHaveAttribute('aria-pressed', 'true'));
    await waitFor(() => expect(up()).toBeEnabled());
    up().focus();
    await userEvent.keyboard('{Enter}');
    await waitFor(() => expect(up()).toHaveAttribute('aria-pressed', 'true'));
    await waitFor(() => expect(down()).toBeEnabled());
  },
};

export const ReturnToReview: Story = {
  name: 'Return after voting elsewhere',
  args: { selected: true },
  play: async (context) => {
    await pageReady(context);
    const { canvasElement } = context;
    const canvas = within(canvasElement);
    const vote = (label: string) => canvas.getByRole('button', { name: new RegExp(label) });
    await waitFor(() => expect(vote(m.reaction_upvote())).toHaveAttribute('aria-pressed', 'true'));
    const held = holdHomeFeedRequest();
    try {
      changeReviewVoteElsewhere('downvote');
      const view = canvasElement.ownerDocument.defaultView!;
      view.dispatchEvent(new PageTransitionEvent('pageshow', { persisted: true }));
      await waitFor(() => expect(held.requests).toHaveLength(1));
      await expect(canvasElement.querySelector('[data-feed-id]')).toBeNull();
    } finally {
      held.release();
    }
    await waitFor(() => expect(vote(m.reaction_downvote())).toHaveAttribute('aria-pressed', 'true'));
    await expect(vote(m.reaction_upvote())).toHaveAttribute('aria-pressed', 'false');
    await expect(canvas.getByText('Storytelling')).toBeVisible();
    const parent = canvas.getByRole('link', { name: m.thread_branch_parent_destination() });
    const reply = parent.closest('[data-feed-id]')!.getAttribute('data-feed-id');
    const post = conversationDiscussionReplies[1]!.parentId;
    parent.focus();
    await userEvent.keyboard('{Enter}');
    await waitFor(() => expect(canvasElement.ownerDocument.activeElement).toHaveAttribute('id', `post-${post}`));
    visit!.router.history.back();
    await waitFor(() =>
      expect(canvasElement.ownerDocument.activeElement?.closest('[data-feed-id]')).toHaveAttribute(
        'data-feed-id',
        reply!,
      ),
    );
    await expect(vote(m.reaction_downvote())).toHaveAttribute('aria-pressed', 'true');
  },
};

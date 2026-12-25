import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, userEvent, waitFor, within } from 'storybook/test';
import { prepareStoryServerRequests } from '../../../../.storybook/react-start';
import { PageStory, pagePaths, pageReady } from '../../page';
import { m } from '../../../paraglide/messages.js';

function ReviewFeed({ visitor, selected }: { visitor: 'Signed In' | 'Signed Out'; selected: boolean }) {
  return (
    <PageStory
      visitor={visitor}
      path={pagePaths.home}
      homeFeedFixture={selected ? 'review-selected' : 'review-omitted'}
      prepareFixture={prepareStoryServerRequests}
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

export const ReviewWithCurrentAdvice: Story = {
  name: 'Change a vote on a review',
  args: { selected: true },
  play: async (context) => {
    await pageReady(context);
    const title = await within(context.canvasElement).findByRole('link', {
      name: 'A small book with lasting questions',
    });
    const row = within(title.closest('li')!);
    const up = () => row.getByRole('button', { name: new RegExp(m.reaction_upvote()) });
    const down = () => row.getByRole('button', { name: new RegExp(m.reaction_downvote()) });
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

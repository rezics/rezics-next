import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, within, userEvent, waitFor } from 'storybook/test';
import {
  interruptDiscussionActivity,
  newestRealmDiscussions,
  participationAccountId,
} from '../../../kernel/fake/realm-home-interface';
import { m } from '../../../paraglide/messages.js';
import { threadPostsHeadingId } from '../../../threads/thread-href';
import { PageStory, pagePaths, pageReady } from '../../page';

const meta = {
  title: 'Feeds/Items/Conversation Activity',
  id: 'patterns-feed-conversation-activity',
  component: PageStory,
  parameters: { layout: 'fullscreen' },
  args: {
    path: pagePaths.home,
    visitor: 'Signed In',
    accountId: participationAccountId,
    credentialMode: 'session',
    prepareSessionOnEntry: true,
    homeFeedFixture: 'conversation-counts',
  },
} satisfies Meta<typeof PageStory>;
export default meta;
type Story = StoryObj<typeof meta>;

async function replies(canvasElement: HTMLElement, index: number) {
  await pageReady({ canvasElement });
  const heading = await within(canvasElement).findByRole('heading', { name: newestRealmDiscussions[index]!.title });
  const link = heading.closest('li')?.querySelector<HTMLAnchorElement>('[data-slot="community-activity"]');
  if (!link) throw new Error('Missing discussion link');
  await expect(link.hash).toBe('#' + threadPostsHeadingId);
  return link;
}

export const CurrentZero: Story = {
  play: async ({ canvasElement }) => {
    await expect(await replies(canvasElement, 1)).toHaveTextContent(/^0$/);
    await expect(await replies(canvasElement, 0)).toHaveTextContent(/^3\+$/);
  },
};

export const PopulatedLowerBound: Story = {
  play: async ({ canvasElement }) => {
    const link = await replies(canvasElement, 0);
    link.focus();
    await userEvent.keyboard('{Enter}');
    await waitFor(() =>
      expect(
        canvasElement.querySelector('[data-slot="conversation-opening"] [data-slot="community-activity"]'),
      ).toHaveAccessibleName(m.board_thread_replies({ count: '4' })),
    );
  },
};

export const WithheldWithRetry: Story = {
  args: { homeFeedFixture: 'conversation-withheld', prepareFixture: interruptDiscussionActivity },
  play: async ({ canvasElement }) => {
    const link = await replies(canvasElement, 0);
    await expect(link).toHaveTextContent(/^$/);
    await userEvent.click(link);
    await expect(await within(canvasElement).findByText(m.board_thread_activity_unavailable())).toBeVisible();
  },
};

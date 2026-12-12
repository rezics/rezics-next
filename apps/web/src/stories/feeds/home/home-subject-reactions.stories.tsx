import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, userEvent, waitFor, within } from 'storybook/test';
import { prepareStoryServerRequests } from '../../../../.storybook/react-start';
import { PageStory, pagePaths, pageReady } from '../../page';
import { m } from '../../../paraglide/messages.js';
import { getLocale } from '../../../paraglide/runtime.js';

const meta = {
  title: 'Feeds/Home/Subject Reactions',
  id: 'pages-discovery-home-subject-reactions',
  parameters: { layout: 'fullscreen' },
} satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;

export const SignedInSelected: Story = {
  name: 'Change a saved vote',
  tags: ['interaction'],
  render: () => (
    <PageStory
      visitor="Signed In"
      path={pagePaths.home}
      homeFeedFixture="reading-voted"
      prepareFixture={prepareStoryServerRequests}
    />
  ),
  play: async (context) => {
    await pageReady(context);
    const canvas = within(context.canvasElement);
    const upvote = (count: number) => ({
      name: `${m.reaction_upvote()} ${new Intl.NumberFormat(getLocale()).format(count)}`,
    });
    const selected = await canvas.findByRole('button', upvote(43));
    await expect(selected).toHaveAttribute('aria-pressed', 'true');
    await userEvent.click(selected);
    await waitFor(() => expect(canvas.getByRole('button', upvote(42))).toHaveAttribute('aria-pressed', 'false'));
    await waitFor(() => expect(canvas.getByRole('button', upvote(42))).toBeEnabled());
    canvas.getByRole('button', upvote(42)).focus();
    await userEvent.keyboard('{Enter}');
    await waitFor(() => expect(canvas.getByRole('button', upvote(43))).toHaveAttribute('aria-pressed', 'true'));
  },
};

export const SignedOut: Story = {
  name: 'Guest sign-in from a book vote',
  render: () => (
    <PageStory
      visitor="Signed Out"
      path={pagePaths.home}
      homeFeedFixture="reading"
      prepareFixture={prepareStoryServerRequests}
    />
  ),
  play: async (context) => {
    await pageReady(context);
    const action = await within(context.canvasElement).findByRole('link', {
      name: `${m.reaction_upvote()} ${new Intl.NumberFormat(getLocale()).format(17)}`,
    });
    await expect(action.getAttribute('href')).toContain('/auth/sign-in?return_to=');
  },
};

export const ProjectionUnavailable: Story = {
  name: 'Book votes unavailable',
  render: () => (
    <PageStory
      visitor="Signed In"
      path={pagePaths.home}
      homeFeedFixture="votes-unavailable"
      prepareFixture={prepareStoryServerRequests}
    />
  ),
};

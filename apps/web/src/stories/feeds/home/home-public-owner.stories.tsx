import type { Meta, StoryObj } from '@storybook/react-vite';
import { prepareStoryServerRequests } from '../../../../.storybook/react-start';
import { expect, userEvent, waitFor, within } from 'storybook/test';
import { ReadingHome } from './reading-home';
import { reviewId } from '../../../kernel/fixtures/collection-showcase';
import { m } from '../../../paraglide/messages.js';
import { PageStory, type PageStoryContext, pagePaths, pageReady } from '../../page';

const meta = {
  title: 'Feeds/Home/Collections and Realms',
  id: 'pages-discovery-home-public-owners',
  parameters: { layout: 'fullscreen' },
} satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;

export const Anonymous: Story = {
  render: () => (
    <PageStory
      visitor="Signed Out"
      path={pagePaths.home}
      homeFeedFixture="public-owners"
      prepareFixture={prepareStoryServerRequests}
    />
  ),
};
export const PreparedPrivateStateUnavailable: Story = {
  name: 'Member without follow information',
  render: () => (
    <PageStory
      visitor="Signed In"
      path={pagePaths.home}
      homeFeedFixture="public-owners"
      prepareFixture={prepareStoryServerRequests}
    />
  ),
};

let groupVisit: PageStoryContext | undefined;
export const ReadingGroup: Story = {
  name: 'Read a book before and after a screening',
  render: () => (
    <ReadingHome
      visitor="Signed In"
      path={pagePaths.home}
      homeFeedFixture="reading-group"
      onReady={(visit) => {
        groupVisit = visit;
        return () => {
          if (groupVisit === visit) groupVisit = undefined;
        };
      }}
    />
  ),
};

export const ReturnToBook: Story = {
  ...ReadingGroup,
  name: 'Interaction · return to the second appearance of the same book',
  tags: ['!dev', 'interaction'],
  play: async (context) => {
    await pageReady(context);
    const { canvasElement } = context;
    const book = () =>
      canvasElement.querySelector<HTMLAnchorElement>(`[data-feed-id] [data-collection-member-id="${reviewId(713)}"] a`);
    await waitFor(() => expect(canvasElement.querySelector('[data-feed-source="continue"]')).toBeVisible());
    book()!.focus();
    await userEvent.keyboard('{Enter}');
    const via = await within(canvasElement).findByRole('link', { name: m.rw_collections_back() });
    await expect(via.getAttribute('href')).toContain(`#collection-member-${reviewId(713)}`);
    groupVisit!.router.history.back();
    await waitFor(() => expect(book()).toHaveFocus());
  },
};

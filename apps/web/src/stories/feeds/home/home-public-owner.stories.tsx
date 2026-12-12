import type { Meta, StoryObj } from '@storybook/react-vite';
import { prepareStoryServerRequests } from '../../../../.storybook/react-start';
import { PageStory, pagePaths } from '../../page';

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

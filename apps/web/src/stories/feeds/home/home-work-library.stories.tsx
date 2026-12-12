import type { Meta, StoryObj } from '@storybook/react-vite';
import { prepareStoryServerRequests } from '../../../../.storybook/react-start';
import { PageStory, pagePaths } from '../../page';

const meta = {
  title: 'Feeds/Home/Work Library Actions',
  id: 'pages-discovery-home-work-library-prepared',
  parameters: { layout: 'fullscreen' },
} satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;

export const ProjectionStates: Story = {
  name: 'Saved, unsaved and unknown works',
  render: () => (
    <PageStory
      visitor="Signed In"
      path={pagePaths.home}
      homeFeedFixture="reading"
      prepareFixture={prepareStoryServerRequests}
    />
  ),
};

export const Unavailable: Story = {
  name: 'Reading progress without personal ratings or saved state',
  render: () => (
    <PageStory
      visitor="Signed In"
      path={pagePaths.home}
      homeFeedFixture="reading-unavailable"
      prepareFixture={prepareStoryServerRequests}
    />
  ),
};

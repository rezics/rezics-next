import type { Meta, StoryObj } from '@storybook/react-vite';
import { exploreZonePreviewPath } from '../kernel/fake/zone-explore';
import { PageStory } from './page';

const meta = {
  title: 'Zones/Reference/Explore Prototype',
  id: 'pages-community-zones-explore',
  tags: ['!dev'],
  parameters: {
    layout: 'fullscreen',
    docs: { description: { component: 'Historical prototype of the combined Zone and Realm directory.' } },
  },
} satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;

export const Home: Story = {
  render: () => <PageStory visitor="Signed Out" path={exploreZonePreviewPath} />,
};

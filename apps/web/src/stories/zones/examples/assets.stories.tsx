import type { Meta, StoryObj } from '@storybook/react-vite';
import { prepareZoneDirectoryStory } from '../../../kernel/fake/zone-directory';
import { assetZoneId } from '../../../kernel/fixtures/asset-examples';
import { PageStory } from '../../page';

const home = '/zones/' + assetZoneId;
const meta = {
  title: 'Zones/Examples/Creative assets',
  id: 'zones-examples-assets',
  parameters: {
    layout: 'fullscreen',
    docs: {
      description: {
        component:
          'A fictional collection using the saved Assets starter. Browse the second page or choose one asset type. Compare the two formats of Harbor lantern under Asset versions. Files and permissions remain separate.',
      },
    },
  },
  render: () => (
    <PageStory visitor="Signed Out" prepareFixture={prepareZoneDirectoryStory} path={home} previewNewTabs />
  ),
} satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;

export const Browse: Story = {};
export const Versions: Story = {
  render: () => (
    <PageStory
      visitor="Signed Out"
      prepareFixture={prepareZoneDirectoryStory}
      path={home + '/asset-versions'}
      previewNewTabs
    />
  ),
};
export const Packages: Story = {
  render: () => (
    <PageStory
      visitor="Signed Out"
      prepareFixture={prepareZoneDirectoryStory}
      path={home + '/packages'}
      previewNewTabs
    />
  ),
};
export const Releases: Story = {
  render: () => (
    <PageStory
      visitor="Signed Out"
      prepareFixture={prepareZoneDirectoryStory}
      path={home + '/packages/releases'}
      previewNewTabs
    />
  ),
};

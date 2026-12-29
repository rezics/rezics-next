import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, userEvent, waitFor, within } from 'storybook/test';
import { prepareZoneDirectoryStory } from '../../../kernel/fake/zone-directory';
import { assetZoneId } from '../../../kernel/fixtures/asset-examples';
import { m } from '../../../paraglide/messages.js';
import { PageStory } from '../../page';
import { followZoneMenu } from '../zone-navigation';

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
export const ChooseVersion: Story = {
  tags: ['!dev', 'interaction'],
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const body = within(canvasElement.ownerDocument.body);
    await waitFor(() => expect(canvasElement.querySelector('[data-asset-home]')).toBeVisible());
    await followZoneMenu(canvasElement, 'Blender');
    const chip = (name: string) => canvas.findByRole('link', { name: m.zone_asset_filter_remove({ name }) });
    await chip('Blender');
    await userEvent.click(await canvas.findByRole('button', { name: m.search_filters() }));
    const filters = within(await body.findByRole('dialog', { name: m.search_filters() }));
    await userEvent.click(filters.getByRole('checkbox', { name: 'GLB' }));
    await userEvent.click(filters.getByRole('button', { name: m.collection_filter_apply() }));
    await chip('GLB');
    const exact = () =>
      canvasElement.querySelector<HTMLAnchorElement>(
        '[data-asset-card] a[href*="/subjects/0193cb00-0003-7000-8000-000000008101?"]',
      );
    await expect(exact()).toBeVisible();
    await userEvent.click(exact()!);
    await canvas.findByRole('heading', { name: 'Harbor lantern', level: 1 });
    await userEvent.click(await canvas.findByRole('link', { name: m.zone_asset_return() }));
    await waitFor(() => expect(exact()).toHaveFocus());
    await expect(await chip('Blender')).toBeVisible();
    await expect(await chip('GLB')).toBeVisible();
  },
};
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

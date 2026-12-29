import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, userEvent, waitFor, within } from 'storybook/test';
import { prepareZoneDirectoryStory } from '../../../kernel/fake/zone-directory';
import { assetSubject } from '../../../kernel/fixtures/asset-detail';
import { assetZoneId } from '../../../kernel/fixtures/asset-examples';
import { m } from '../../../paraglide/messages.js';
import { PageStory } from '../../page';
import { followZoneMenu } from '../zone-navigation';

const home = '/zones/' + assetZoneId;
const routeWait = { timeout: 15000 };

async function catalogueReady({ canvasElement }: { canvasElement: HTMLElement }) {
  await waitFor(
    () =>
      expect(
        canvasElement.querySelector(
          '[data-asset-home] [data-zone-row="feature"] [data-slot="cover"][data-state="loaded"]',
        ),
      ).toBeVisible(),
    routeWait,
  );
}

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
  play: async ({ canvasElement }) => {
    await waitFor(
      () => expect(canvasElement.querySelector('main [data-slot="cover-grid"] a[href]')).toBeVisible(),
      routeWait,
    );
  },
} satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;

export const Browse: Story = { play: catalogueReady };
export const ChooseVersion: Story = {
  tags: ['!dev', 'interaction'],
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const body = within(canvasElement.ownerDocument.body);
    await catalogueReady({ canvasElement });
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
        '[data-asset-card] a[href*="/subjects/' + assetSubject(101) + '?"]',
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

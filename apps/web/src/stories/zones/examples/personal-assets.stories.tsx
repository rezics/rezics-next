import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, userEvent, waitFor, within } from 'storybook/test';
import { m } from '../../../paraglide/messages.js';
import { preparePersonalAssets } from '../../../kernel/fake/example-personal-assets';
import { prepareZoneDirectoryStory } from '../../../kernel/fake/zone-directory';
import { labelOperations } from '../../../kernel/fake/library-labels';
import { assetZoneId, exampleAssets } from '../../../kernel/fixtures/asset-examples';
import { getLocale } from '../../../paraglide/runtime.js';
import { PageStory } from '../../page';
import { likeVisit } from '../../support/like-visit';

const routeWait = { timeout: 15_000 };
const home = '/zones/' + assetZoneId;
const path = home + '/my-assets';
const lantern = exampleAssets.find((entry) => entry.values?.['schema:encodingFormat'] === 'GLB')!;
const version = home + '/subjects/' + lantern.id;
const unillustrated = exampleAssets.find((entry) => entry.type === 'rezics:CreativeAsset' && !entry.artwork)!;
const visitor = likeVisit(false);
function personalVisit(populated: boolean) {
  return () => {
    const viewer = visitor.prepareFixture();
    const directory = prepareZoneDirectoryStory();
    const assets = preparePersonalAssets(getLocale(), populated, visitor.accountId);
    return () => {
      assets();
      directory();
      viewer();
    };
  };
}
const savedVisit = personalVisit(true);
const emptyVisit = personalVisit(false);
const meta = {
  title: 'Zones/Examples/Personal assets',
  id: 'zones-examples-assets-personal',
  parameters: {
    layout: 'fullscreen',
    admitted: [
      'personal_library',
      'collections',
      'reading_progress',
      'library_label.assignment_list',
      ...labelOperations,
      'library_label.assign',
      'library_label.unassign',
    ],
  },
  render: () => <PageStory visitor="Signed In" {...visitor} prepareFixture={savedVisit} path={path} previewNewTabs />,
} satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;

export const Saved: Story = { name: 'Browse the current reader’s saved assets in this Zone' };
export const Empty: Story = {
  render: () => <PageStory visitor="Signed In" {...visitor} prepareFixture={emptyVisit} path={path} previewNewTabs />,
};
export const Guest: Story = {
  render: () => (
    <PageStory visitor="Signed Out" prepareFixture={prepareZoneDirectoryStory} path={path} previewNewTabs />
  ),
};
export const GuestVersion: Story = {
  name: 'Sign in to save this version',
  render: () => (
    <PageStory visitor="Signed Out" prepareFixture={prepareZoneDirectoryStory} path={version} previewNewTabs />
  ),
};
export const Version: Story = {
  name: 'Save one version of the lantern',
  render: () => (
    <PageStory visitor="Signed In" {...visitor} prepareFixture={emptyVisit} path={version} previewNewTabs />
  ),
};

export const CompareFormats: Story = {
  ...Version,
  name: 'Compare two exports of the same lantern revision',
  play: async ({ canvasElement }) => {
    const screen = within(canvasElement.ownerDocument.body);
    await userEvent.click(await screen.findByRole('button', { name: m.asset_versions_model() }, routeWait));
    await userEvent.click(await screen.findByRole('button', { name: m.asset_versions_differences() }, routeWait));
    const comparison = within(screen.getByRole('dialog', { name: m.asset_versions_model() }));
    await expect(comparison.getByText('GLB')).toBeVisible();
    await expect(comparison.getByText('FBX')).toBeVisible();
  },
};

export const WithoutCover: Story = {
  name: 'Save an asset with no cover or published version',
  render: () => (
    <PageStory
      visitor="Signed In"
      {...visitor}
      prepareFixture={emptyVisit}
      path={home + '/subjects/' + unillustrated.id}
      previewNewTabs
    />
  ),
};

export const SavedVersion: Story = {
  ...Version,
  name: 'Find the restored lantern version in the full Library',
  play: async ({ canvasElement }) => {
    const screen = within(canvasElement.ownerDocument.body);
    await userEvent.click(await screen.findByRole('button', { name: m.library_wishlist() }, routeWait));
    await userEvent.click(await screen.findByRole('button', { name: m.library_wishlist_create() }));
    await userEvent.click(await screen.findByRole('button', { name: m.library_wishlist_add() }));
    await screen.findByRole('link', { name: m.library_wishlist_saved() });
    const remove = await screen.findByRole('button', { name: m.library_wishlist_remove() });
    await waitFor(() => expect(remove).toBeEnabled());
    await userEvent.click(remove);
    const review = await screen.findByRole('region', { name: m.library_subject_label_unassign_review_heading() });
    await expect(review).toHaveTextContent('GLB');
    await userEvent.click(within(review).getByRole('button', { name: m.library_subject_label_review_remove() }));
    const undo = await screen.findByRole('button', { name: m.library_subject_label_undo() });
    await waitFor(() => expect(undo).toBeEnabled());
    await userEvent.click(undo);
    const saved = await screen.findByRole('link', { name: m.library_wishlist_saved() });
    await expect(saved.getAttribute('href')).toContain('/library?label=');
    await waitFor(() => expect(screen.getByRole('button', { name: m.library_wishlist_remove() })).toBeEnabled());
    await userEvent.click(screen.getByRole('link', { name: m.library_asset_library() }));
    const asset = await screen.findByRole('link', { name: /Harbor lantern.*GLB/ }, routeWait);
    await expect(asset.getAttribute('href')).toContain('/subjects/' + lantern.id + '/');
    await expect(screen.queryByRole('link', { name: /Harbor lantern.*FBX/ })).toBeNull();
  },
};

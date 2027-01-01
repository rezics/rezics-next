import { chooseSelectValue } from '../../support/select-option';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, userEvent, waitFor, within } from 'storybook/test';
import { m } from '../../../paraglide/messages.js';
import { prepareStoryServerRequests } from '../../../../.storybook/react-start';
import { pathOwner, pathPage, pathZone, preparePaths, studioNamespace } from '../../../kernel/fake/paths';
import { PageStory } from '../../page';

const meta = { title: 'Account/Paths', id: 'pages-account-paths', parameters: { layout: 'fullscreen' } } satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;

function prepare() {
  const stopRequests = prepareStoryServerRequests();
  const stopPaths = preparePaths();
  return () => {
    stopPaths();
    stopRequests();
  };
}
function owner(path: string) {
  return (
    <PageStory
      path={path}
      visitor="Signed In"
      accountId={pathOwner}
      credentialMode="session"
      prepareFixture={prepare}
    />
  );
}

export const Resource: Story = { render: () => owner('/my/paths?family=plugin&targetId=aurora.components') };
export const Namespaces: Story = { render: () => owner('/my/paths') };
export const Names: Story = { render: () => owner('/my/paths?namespaceId=' + studioNamespace) };
// Synthetic names with the same destination, both through Root and through a local alias.
export const DestinationNames: Story = {
  render: () => owner('/my/paths?namespaceId=' + studioNamespace + '&family=plugin&targetId=aurora.components'),
};
export const PluginAlias: Story = { render: () => owner('/npm/aurora/ui-legacy') };
export const NamespaceAlias: Story = {
  render: () => <PageStory visitor="Signed Out" path="/aurora" prepareFixture={prepare} />,
};
export const PublicNamespace: Story = {
  render: () => <PageStory visitor="Signed Out" path="/npm" prepareFixture={prepare} />,
};
export const Plugin: Story = {
  render: () => <PageStory visitor="Signed Out" path="/npm/aurora/ui" prepareFixture={prepare} />,
};
export const UnnamedNamespace: Story = {
  render: () => (
    <PageStory
      visitor="Signed Out"
      path={'/p?namespaceId=' + studioNamespace + '&path=aurora%2Fui'}
      prepareFixture={prepare}
    />
  ),
};
export const ExplicitAddress: Story = {
  render: () => <PageStory visitor="Signed Out" path="/p/npm/aurora/ui" prepareFixture={prepare} />,
};

// A hidden or unavailable grant must keep its own role when a same-name recipient is added.
export const DistinctGrants: Story = {
  tags: ['!dev'],
  render: () => owner('/my/paths?namespaceId=' + studioNamespace),
  play: async ({ canvasElement }) => {
    const page = within(canvasElement);
    await userEvent.click(await page.findByRole('button', { name: m.paths_manage() }));
    const dialog = within(await within(canvasElement.ownerDocument.body).findByRole('dialog'));
    await userEvent.click(dialog.getByRole('button', { name: m.realm_members_add_member() }));
    const field = dialog.getByRole('textbox', { name: m.access_account() });
    await userEvent.type(field, '@ari{Enter}');
    await expect(await dialog.findByText(m.messaging_start_already_selected())).toBeVisible();
    await userEvent.type(field, '-archive{Enter}');
    await expect(await dialog.findByText('@ari-archive')).toBeVisible();
    const form = new FormData(dialog.getByRole('button', { name: m.library_entry_management_save() }).closest('form')!);
    await expect(form.getAll('accountId')).toEqual([
      '019b37c0-182e-7000-8000-000000000405',
      '019b37c0-182e-7000-8000-000000000406',
      '019b37c0-182e-7000-8000-000000000408',
    ]);
    await expect(form.getAll('role')).toEqual(['reader', 'editor', 'reader']);
  },
};

export const ZonePageTarget: Story = {
  ...Names,
  play: async ({ canvasElement }) => {
    const page = within(canvasElement);
    await userEvent.click(await page.findByRole('button', { name: m.paths_add() }));
    const dialog = within(await within(canvasElement.ownerDocument.body).findByRole('dialog'));
    await chooseSelectValue(dialog.getByRole('combobox', { name: m.access_resource() }), 'zone-page');
    const group = within(await dialog.findByRole('group', { name: m.library_following_kind_zone() }));
    await userEvent.click(group.getByRole('button', { name: m.paths_choose() }));
    const modal = async () =>
      within(
        await within(canvasElement.ownerDocument.body).findByRole('dialog', { name: m.library_following_kind_zone() }),
      );
    const picker = await (await modal()).findByRole('combobox', { name: m.zones_owner_title() });
    await userEvent.click(picker);
    const directory = within(canvasElement.ownerDocument.body);
    const editions = await directory.findByRole('option', { name: /editions/ });
    await expect(directory.getByRole('option', { name: /notes/ })).toBeInTheDocument();
    await userEvent.click(editions);
    await userEvent.click((await modal()).getByRole('button', { name: m.paths_use_target() }));
    await waitFor(() => expect(group.getByRole('button', { name: m.catalogue_terms_action() })).toHaveFocus());
    const select = await dialog.findByRole('combobox', { name: m.zone_editor_page() });
    await chooseSelectValue(select, pathPage);
    const form = () => new FormData(select.closest('form')!);
    await expect(form().get('zoneId')).toBe(pathZone);
    await expect(form().get('targetId')).toBe(pathPage);
    await userEvent.click(group.getByRole('button', { name: m.catalogue_terms_action() }));
    await expect(form().get('targetId')).toBeNull();
    const second = await modal();
    const link = second.getByRole('textbox', { name: m.paths_zone_page_link() });
    await userEvent.click(link);
    await userEvent.paste('/en/zones/' + pathZone + '/editions');
    await expect(await second.findByRole('button', { name: m.paths_use_target() })).toBeVisible();
    await userEvent.keyboard('{Escape}');
    await waitFor(() => expect(group.getByRole('button', { name: m.catalogue_terms_action() })).toHaveFocus());
    await expect(form().get('targetId')).toBe(pathPage);
  },
};

export const OpenNamespace: Story = {
  ...Namespaces,
  play: async ({ canvasElement }) => {
    const page = within(canvasElement);
    await userEvent.click(await page.findByText(m.paths_open_address()));
    const input = page.getByRole('textbox', { name: m.library_copy_link() });
    await userEvent.type(input, '/en/npm{Enter}');
    await expect(await page.findByRole('button', { name: m.exposure_open() })).toBeVisible();
    await userEvent.clear(input);
    await expect(page.queryByRole('button', { name: m.exposure_open() })).toBeNull();
    await userEvent.paste('/de/my/paths?namespaceId=' + studioNamespace);
    await userEvent.click(await page.findByRole('button', { name: m.exposure_open() }));
    await expect(await page.findByRole('heading', { name: 'Aurora Studio' })).toBeVisible();
  },
};

// The public route resolves to a page in a particular Zone. Save that pair, never the route text.
export const SaveZonePageName: Story = {
  ...Names,
  play: async ({ canvasElement }) => {
    const page = within(canvasElement);
    await userEvent.click(await page.findByRole('button', { name: m.paths_add() }));
    const dialog = within(await within(canvasElement.ownerDocument.body).findByRole('dialog'));
    await chooseSelectValue(dialog.getByRole('combobox', { name: m.access_resource() }), 'zone-page');
    const group = within(dialog.getByRole('group', { name: m.library_following_kind_zone() }));
    await userEvent.click(group.getByRole('button', { name: m.paths_choose() }));
    const link = group.getByRole('textbox', { name: m.paths_zone_page_link() });
    await userEvent.type(link, '/en/zones/' + pathZone + '/unavailable{Enter}');
    await expect(await group.findByRole('alert')).toBeVisible();
    await userEvent.clear(link);
    await userEvent.type(link, '/en/zones/' + pathZone + '/editions{Enter}');
    await userEvent.click(await group.findByRole('button', { name: m.paths_use_target() }));
    await userEvent.type(dialog.getByRole('textbox', { name: new RegExp(m.library_label_name()) }), 'aurora/editions');
    await userEvent.click(dialog.getByRole('button', { name: m.paths_add() }));
    const row = await page.findByText('Aurora Shelf');
    await expect(row).toBeVisible();
    await expect(row.parentElement).toHaveTextContent('/editions');
    await expect(page.getByRole('link', { name: 'npm/aurora/editions' })).toBeVisible();
  },
};

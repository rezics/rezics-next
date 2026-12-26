import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, userEvent, within } from 'storybook/test';
import { m } from '../../../paraglide/messages.js';
import { prepareStoryServerRequests } from '../../../../.storybook/react-start';
import { pathOwner, preparePaths, studioNamespace } from '../../../kernel/fake/paths';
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

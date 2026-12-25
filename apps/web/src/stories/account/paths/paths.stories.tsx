import type { Meta, StoryObj } from '@storybook/react-vite';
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

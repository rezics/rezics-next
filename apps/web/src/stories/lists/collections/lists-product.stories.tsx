import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, waitFor, within } from 'storybook/test';
import { prepareCollectionDirectory } from '../../../kernel/fake/a-collection-review';
import { setCollectionStoryMode } from '../../../kernel/fake/collection-page-stories';
import { exactCollectionShare, exactCollectionShareFixture } from '../../../kernel/fake/collection-exact-share';
import { setLibraryNavigationStoryState } from '../../../kernel/fake/library-pins';
import { m } from '../../../paraglide/messages.js';
import { getLocale } from '../../../paraglide/runtime.js';
import { PageStory } from '../../page';

const meta = {
  title: 'Lists/Collections/Lists',
  id: 'pages-lists-product',
  parameters: { layout: 'fullscreen' },
} satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;

function prepareOwner(empty = false) {
  setCollectionStoryMode(empty ? 'first-guide' : 'many', empty);
  setLibraryNavigationStoryState({
    builtins: empty ? 'none' : 'everything-liked',
    collectionCount: empty ? 0 : 2,
    directoryPages: !empty,
    pinCount: 0,
    previews: 'recorded',
  });
  return () => {
    setCollectionStoryMode('many');
    setLibraryNavigationStoryState({});
  };
}

const first = () => prepareOwner(true);
const archive = () => prepareOwner();

export const MyLists: Story = {
  render: () => (
    <PageStory visitor="Signed In" credentialMode="session" path="/collections/mine" prepareFixture={archive} />
  ),
};

export const FirstList: Story = {
  render: () => (
    <PageStory visitor="Signed In" credentialMode="session" path="/collections/mine" prepareFixture={first} />
  ),
};

function prepareDelayedDirectory() {
  const clear = prepareCollectionDirectory('preparing');
  const release = prepareOwner();
  return () => {
    clear();
    release();
  };
}

export const DiscoveryPreparing: Story = {
  render: () => (
    <PageStory
      visitor="Signed In"
      credentialMode="session"
      path="/collections"
      prepareFixture={prepareDelayedDirectory}
    />
  ),
};

const guide = exactCollectionShareFixture();
const { collection, original, duplicate } = exactCollectionShare;
const list = '/collections/' + collection.id;
const point = list + '/members/' + duplicate.id;
export const OpenSharedList: Story = {
  render: () => <PageStory visitor="Signed Out" path="/collections" prepareFixture={guide.prepare} />,
};
export const ReadInOrder: Story = {
  render: () => <PageStory visitor="Signed Out" path={point + '?view=context'} prepareFixture={guide.prepare} />,
};

export const ContinueSharedList: Story = {
  ...OpenSharedList,
  tags: ['!dev', 'interaction'],
  play: async ({ canvas, canvasElement, userEvent }) => {
    const form = within(await canvas.findByRole('form', { name: m.collection_lists_open() }));
    const field = form.getByRole('textbox');
    const open = form.getByRole('button', { name: m.collection_lists_go() });
    await userEvent.type(field, 'https://example.org' + point);
    await userEvent.click(open);
    await expect(form.getByRole('alert')).toBeVisible();
    await expect(guide.reads).toHaveLength(0);
    await userEvent.clear(field);
    const fragment = '#collection-member-' + duplicate.id;
    await userEvent.type(field, point + '?layout=list&cursor=expired&returnTo=private' + fragment);
    await userEvent.click(open);
    const context = await canvas.findByRole('link', { name: m.collection_reading_find_in_collection() });
    await expect(context).toHaveAttribute('href', '/' + getLocale() + point + '?layout=list&view=context');
    await expect(canvasElement.querySelector('[data-slot="collection-member-note"]')).toHaveTextContent(
      duplicate.note,
      { normalizeWhitespace: false },
    );
    await userEvent.click(context);
    const previous = await canvas.findByRole('link', { name: m.collection_lists_previous() });
    await expect(previous).toHaveAttribute(
      'href',
      '/' + getLocale() + list + '/members/' + original.id + '?layout=list#collection-member-' + original.id,
    );
    await userEvent.click(previous);
    await waitFor(() =>
      expect(canvasElement.querySelector('[data-slot="collection-member-note"]')).toHaveTextContent(original.note!),
    );
    await expect(guide.reads.at(-1)).toMatchObject({ memberId: original.id, hasAuthorization: false });
    await expect(guide.listCursors).toHaveLength(0);
  },
};

export const CreateAfterInterruption: Story = {
  ...FirstList,
  tags: ['!dev', 'interaction'],
  play: async ({ canvas, canvasElement, userEvent }) => {
    const main = within(await canvas.findByRole('main'));
    await userEvent.click(await main.findByRole('link', { name: m.collection_lists_new() }));
    const title = await main.findByRole('textbox', { name: m.library_collection_title() });
    const value = 'One winter, two readings';
    await userEvent.type(title, value);
    await userEvent.click(main.getByRole('link', { name: m.collection_lists_mine() }));
    const prompt = await within(canvasElement.ownerDocument.body).findByRole('alertdialog');
    await userEvent.click(within(prompt).getByRole('button', { name: m.library_collection_draft_navigation_stay() }));
    await expect(title).toHaveValue(value);
    await userEvent.click(main.getByText(m.library_visibility_private(), { selector: 'strong' }));
    await userEvent.click(main.getByRole('button', { name: m.library_collection_create() }));
    await expect(await main.findByRole('heading', { name: value, level: 1 })).toBeVisible();
    await expect(main.getByRole('link', { name: m.collection_lists_mine() })).toHaveAttribute(
      'href',
      '/' + getLocale() + '/collections/mine',
    );
    await expect(main.queryByRole('button', { name: m.collection_reading_public_order() })).toBeNull();
    await userEvent.click(await main.findByRole('button', { name: m.library_collection_add_items() }));
    await expect(await main.findByRole('combobox', { name: m.library_collection_find_subject() })).toBeVisible();
  },
};

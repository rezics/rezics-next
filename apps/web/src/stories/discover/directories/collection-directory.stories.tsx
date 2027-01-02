import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, userEvent, waitFor, within } from 'storybook/test';
import { prepareCollectionDirectory } from '../../../kernel/fake/a-collection-review';
import { m } from '../../../paraglide/messages.js';
import { PageStory, pageReady } from '../../page';

const prepareMany = () => prepareCollectionDirectory('many');
const meta = {
  title: 'Discover/Collections/Directory',
  id: 'discover-directories-browse-collections',
  parameters: {
    layout: 'fullscreen',
    docs: {
      description: {
        component: 'The public Collection directory uses the application route and an illustrative Search response.',
      },
    },
  },
  render: () => <PageStory visitor="Signed In" path="/collections" prepareFixture={prepareCollectionDirectory} />,
} satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;

export const Directory: Story = {
  play: async (context) => {
    await pageReady(context);
    const canvas = within(context.canvasElement);
    await expect(await canvas.findByRole('heading', { name: m.collection_discovery_heading() })).toBeVisible();
    await expect(await canvas.findByRole('link', { name: 'Stories for a slower afternoon' })).toBeVisible();
  },
};

export const Many: Story = {
  render: () => <PageStory visitor="Signed Out" path="/collections" prepareFixture={prepareMany} />,
};

export const Continuation: Story = {
  tags: ['interaction', '!dev'],
  render: Many.render!,
  play: async (context) => {
    await Directory.play?.(context);
    const canvas = within(context.canvasElement);
    await userEvent.click(canvas.getByRole('link', { name: (name) => name.startsWith(m.search_window_next()) }));
    const retry = await canvas.findByRole('button', { name: m.collection_discovery_retry() });
    retry.focus();
    await userEvent.keyboard('{Enter}');
    await expect(await canvas.findByText(m.collection_discovery_page_empty())).toBeVisible();
    await waitFor(() => expect(canvas.getByRole('region', { name: m.collection_discovery_heading() })).toHaveFocus());
    await userEvent.click(canvas.getByRole('link', { name: (name) => name.startsWith(m.search_window_next()) }));
    await expect(await canvas.findByRole('link', { name: 'The next coastal journey' })).toBeVisible();
    await expect(canvas.queryByRole('link', { name: (name) => name.startsWith(m.search_window_next()) })).toBeNull();
  },
};

export const PreviewReturn: Story = {
  tags: ['interaction', '!dev'],
  play: async (context) => {
    await Directory.play?.(context);
    const canvas = within(context.canvasElement);
    const collection = canvas.getByRole('link', { name: 'Stories for a slower afternoon' }).closest('li')!;
    const preview = within(collection).getByRole('link', { name: 'A Garden for the Rain' });
    const occurrence = preview.closest<HTMLElement>('[data-collection-member-id]')!.dataset.collectionMemberId;
    const history = context.canvasElement.ownerDocument.defaultView!.history;
    const detail = () => canvas.findByRole<HTMLAnchorElement>('link', { name: m.rw_collections_back() });
    preview.focus();
    await userEvent.keyboard('{Enter}');
    for (let visit = 0; visit < 2; visit++) {
      await detail();
      history.back();
      await waitFor(() =>
        expect(context.canvasElement.querySelector(`[data-collection-member-id="${occurrence}"] a`)).toHaveFocus(),
      );
      history.forward();
    }
    const back = await detail();
    await expect(back.hash).toBe(`#collection-member-${occurrence}`);
    back.focus();
    await userEvent.keyboard('{Enter}');
    await waitFor(() => expect(context.canvasElement.querySelector(`#collection-member-${occurrence}`)).toHaveFocus());
  },
};

// Both same-title Collections preview the same Subject. Its destination alone cannot identify the opener.
export const SearchReturn: Story = {
  tags: ['interaction', '!dev'],
  play: async (context) => {
    await Directory.play?.(context);
    const canvas = within(context.canvasElement);
    const input = await canvas.findByRole('searchbox', { name: m.collection_discovery_search() });
    await userEvent.type(input, 'Harbour walks{Enter}');
    const results = await canvas.findByRole('region', { name: m.search_results() });
    const link = await within(results).findByRole('link', { name: 'Harbour walks · @windward' });
    const opener = link.closest('li')!.querySelector<HTMLAnchorElement>('[data-collection-member-id] a')!;
    const occurrence = opener.closest<HTMLElement>('[data-collection-member-id]')!.dataset.collectionMemberId;
    opener.focus();
    await userEvent.keyboard('{Enter}');
    await canvas.findByRole('heading', { level: 1, name: opener.textContent! });
    context.canvasElement.ownerDocument.defaultView!.history.back();
    await waitFor(() =>
      expect(context.canvasElement.querySelector(`[data-collection-member-id="${occurrence}"] a`)).toHaveFocus(),
    );
  },
};

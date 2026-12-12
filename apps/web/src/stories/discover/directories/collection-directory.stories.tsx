import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, userEvent, within } from 'storybook/test';
import { prepareCollectionDirectoryContinuation } from '../../../kernel/fake/a-collection-review';
import { m } from '../../../paraglide/messages.js';
import { PageStory, pageReady } from '../../page';

const meta = {
  title: 'Discover/Collections',
  id: 'discover-directories-browse-collections',
  parameters: {
    layout: 'fullscreen',
    docs: {
      description: {
        component: 'The public Collection directory uses the application route and an illustrative Search response.',
      },
    },
  },
  render: () => <PageStory visitor="Signed In" path="/collections" />,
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

export const Continuation: Story = {
  tags: ['interaction', '!dev'],
  render: () => (
    <PageStory visitor="Signed Out" path="/collections" prepareFixture={prepareCollectionDirectoryContinuation} />
  ),
  play: async (context) => {
    await Directory.play?.(context);
    const canvas = within(context.canvasElement);
    await userEvent.click(canvas.getByRole('link', { name: m.collection_discovery_more() }));
    await expect(await canvas.findByRole('link', { name: 'The next coastal journey' })).toBeVisible();
    await expect(canvas.queryByRole('link', { name: m.collection_discovery_more() })).toBeNull();
  },
};

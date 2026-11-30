import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, userEvent, within } from 'storybook/test';
import { m } from '../../../paraglide/messages.js';
import { PageStory, pageReady } from '../../page';

const meta = {
  title: 'Discover/Directories/Browse Collections',
  parameters: {
    layout: 'fullscreen',
    docs: {
      description: {
        component: 'The public Collection directory uses the application route and an illustrative Search response.',
      },
    },
  },
  render: () => <PageStory visitor="Signed Out" path="/collections" />,
} satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;

export const Directory: Story = {
  play: async (context) => {
    await pageReady(context);
    const canvas = within(context.canvasElement);
    await expect(canvas.getByRole('heading', { name: m.collection_discovery_heading(), exact: true })).toBeVisible();
    await expect(await canvas.findByRole('link', { name: 'Books I come back to' })).toBeVisible();
  },
};

export const Continuation: Story = {
  tags: ['interaction', '!dev'],
  play: async (context) => {
    await Directory.play?.(context);
    const canvas = within(context.canvasElement);
    await userEvent.click(canvas.getByRole('link', { name: m.collection_discovery_more() }));
    await expect(await canvas.findByRole('link', { name: 'A one-page shelf' })).toBeVisible();
    await expect(canvas.queryByRole('link', { name: m.collection_discovery_more() })).toBeNull();
  },
};

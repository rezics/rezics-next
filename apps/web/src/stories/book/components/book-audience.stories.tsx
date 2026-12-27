import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, within } from 'storybook/test';
import { m } from '../../../paraglide/messages.js';
import { getLocale } from '../../../paraglide/runtime.js';
import { BookStory, bookReady } from '../../support/book-showcase-story';

const meta = {
  title: 'Book/Components/Reading Audience',
  id: 'book-components-reading-audience',
  component: BookStory,
  parameters: {
    layout: 'fullscreen',
    docs: {
      description: {
        component:
          'Public reading and planned counts on this exact book. Open either list to see profiles or narrow it to people you follow.',
      },
    },
  },
} satisfies Meta<typeof BookStory>;
export default meta;
type Story = StoryObj<typeof meta>;

export const FollowedReaders: Story = {
  play: async (context) => {
    await bookReady(context);
    await context.canvas.findByRole('list', { name: m.work_audience_public() });
  },
};

export const Visitor: Story = {
  args: { member: false },
  play: async (context) => {
    await bookReady(context);
    const list = await context.canvas.findByRole('list', { name: m.work_audience_public() });
    await expect(within(list).getByRole('button', { name: m.work_audience_reading({ count: '25' }) })).toBeVisible();
  },
};

export const FilterPeople: Story = {
  name: 'Interaction · public statuses and private following',
  tags: ['!dev', 'interaction'],
  play: async (context) => {
    await bookReady(context);
    const { canvas, canvasElement, userEvent } = context;
    const open = await canvas.findByRole('button', { name: m.work_audience_reading({ count: '25' }) });
    await userEvent.click(open);
    const panel = within(await within(canvasElement.ownerDocument.body).findByRole('dialog'));
    await expect(await panel.findByRole('link', { name: /Selina Lim/ })).toBeVisible();
    await userEvent.click(await panel.findByRole('button', { name: m.library_following_heading() }));
    await expect(await panel.findByRole('link', { name: /Haruka Aizawa/ })).toHaveAttribute(
      'href',
      `/${getLocale()}/@haruka`,
    );
    await expect(panel.queryByRole('link', { name: /Selina Lim/ })).toBeNull();
    await expect(await panel.findByRole('link', { name: /Rowan Vale/ })).toHaveAttribute(
      'href',
      `/${getLocale()}/@rowanvale`,
    );
  },
};

export const Sparse: Story = { args: { state: 'sparse' } };
export const Edition: Story = { args: { subject: 'edition' } };

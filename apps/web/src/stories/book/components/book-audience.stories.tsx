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
      description: { component: 'Public statuses on this exact work from a sample of people the reader follows.' },
    },
  },
} satisfies Meta<typeof BookStory>;
export default meta;
type Story = StoryObj<typeof meta>;

export const FollowedReaders: Story = {
  play: async (context) => {
    await bookReady(context);
    const list = await context.canvas.findByRole('list', { name: m.work_audience_following() });
    await expect(within(list).getByRole('link', { name: /Haruka Aizawa/ })).toHaveAttribute(
      'href',
      `/${getLocale()}/@haruka`,
    );
    await expect(within(list).getByRole('link', { name: /Rowan Vale/ })).toHaveAttribute(
      'href',
      `/${getLocale()}/@rowanvale`,
    );
  },
};

export const Visitor: Story = {
  args: { member: false },
  play: async (context) => {
    await bookReady(context);
    await expect(context.canvas.queryByRole('list', { name: m.work_audience_following() })).toBeNull();
  },
};

export const Sparse: Story = { args: { state: 'sparse' } };
export const Edition: Story = { args: { subject: 'edition' } };

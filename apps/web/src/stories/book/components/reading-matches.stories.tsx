import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, within } from 'storybook/test';
import { readingMatchLabels } from '../../../features/pages/reading-match-labels';
import { book } from '../../../kernel/fixtures/book-showcase';
import { m } from '../../../paraglide/messages.js';
import { BookStory, bookReady } from '../../support/book-showcase-story';

const meta = {
  title: 'Book/Components/Reading Matches',
  id: 'book-components-reading-matches',
  component: BookStory,
  parameters: {
    layout: 'fullscreen',
    admitted: [
      'personal_library',
      'collections',
      'reading_progress',
      'reading_match.list',
      'reading_match.mine',
      'reading_match.put',
    ],
    docs: {
      description: {
        component: 'A signed-in reader chooses whether to appear among 22 fictional volunteers for one book.',
      },
    },
  },
} satisfies Meta<typeof BookStory>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Partners: Story = {};

export const Consent: Story = {
  name: 'Interaction · opt in, visit the next page and withdraw from the request list',
  tags: ['!dev', 'interaction'],
  play: async (context) => {
    await bookReady(context);
    const { canvas, canvasElement, userEvent } = context;
    const copy = readingMatchLabels();
    await userEvent.click(await canvas.findByRole('button', { name: copy.find }));
    const panel = within(await within(canvasElement.ownerDocument.body).findByRole('dialog'));
    await expect(await panel.findByText(copy.consent)).toBeVisible();
    await expect(panel.queryByRole('link', { name: /Haruka Aizawa/ })).toBeNull();
    await userEvent.click(await panel.findByRole('button', { name: copy.start }));
    await expect(await panel.findByRole('link', { name: /Haruka Aizawa/ })).toBeVisible();
    await userEvent.click(
      await panel.findByRole('button', {
        name: [m.search_window_next(), m.library_window_number({ page: 2 }), copy.find].join(' · '),
      }),
    );
    await expect(await panel.findByRole('link', { name: /Jin Tan/ })).toBeVisible();
    await userEvent.click(panel.getByRole('button', { name: copy.mine }));
    await userEvent.click(await panel.findByRole('button', { name: copy.stop + ' · ' + book.label }));
    await expect(await panel.findByText(copy.none)).toBeVisible();
    await userEvent.click(panel.getByRole('button', { name: copy.find }));
    await expect(await panel.findByRole('button', { name: copy.start })).toBeVisible();
    await expect(panel.queryByRole('link', { name: /Haruka Aizawa/ })).toBeNull();
  },
};

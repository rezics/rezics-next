import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, userEvent, within } from 'storybook/test';
import { book, bookRealm, bookSeries, bookSummary } from '../../../kernel/fixtures/book-showcase';
import { getLocale } from '../../../paraglide/runtime.js';
import { BookStory, atView, bookReady } from '../../support/book-showcase-story';

const meta = {
  title: 'Book/Works/Series and Reading Order',
  id: 'catalogue-series-reading-visit',
  parameters: {
    layout: 'fullscreen',
    docs: {
      description: {
        component: 'An illustrative Book Series visit that opens an ordered volume and returns to the same series.',
      },
    },
  },
} satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;

export const Home: Story = {
  render: () => <BookStory subject="series" realm />,
  play: async (context) => {
    await atView(context, 'overview');
    await expect(
      await within(context.canvasElement).findByRole('heading', { level: 1, name: bookSeries.label }),
    ).toBeVisible();
  },
};

export const SignedInSeries: Story = {
  name: 'Signed-in reader · Global series',
  render: () => <BookStory subject="series" />,
  play: async (context) => {
    await atView(context, 'overview');
    await expect(
      await within(context.canvasElement).findByRole('heading', { level: 1, name: bookSeries.label }),
    ).toBeVisible();
    await expect(context.canvasElement.querySelector('[data-slot="rating-control-reserved"]')).toBeNull();
    await expect(context.canvasElement.querySelector('[data-slot="book-rating-personal"]')).toBeNull();
  },
};

export const Contents: Story = {
  render: () => <BookStory subject="series" view="contents" realm />,
  play: async (context) => {
    await atView(context, 'contents');
    await expect(
      await within(context.canvasElement).findByRole('heading', { level: 1, name: bookSeries.label }),
    ).toBeVisible();
  },
};

export const SeriesReturnInteraction: Story = {
  name: 'Interaction · series → ordered Book → series',
  render: () => <BookStory subject="series" view="contents" realm />,
  tags: ['!dev', 'interaction'],
  play: async (context) => {
    const frameUrl = window.location.href;
    await atView(context, 'contents');
    const canvas = within(context.canvasElement);
    const volume = await canvas.findByRole('link', { name: bookSummary(book.id, getLocale()).label.value });
    await expect(new URL(volume.getAttribute('href')!, window.location.origin).searchParams.get('realm')).toBe(
      bookRealm,
    );
    await userEvent.click(volume);
    await bookReady(context);
    await userEvent.click((await canvas.findAllByRole('link', { name: bookSeries.label }))[0]!);
    await expect(await canvas.findByRole('heading', { level: 1, name: bookSeries.label })).toBeVisible();
    window.history.back();
    await bookReady(context);
    window.history.forward();
    await expect(await canvas.findByRole('heading', { level: 1, name: bookSeries.label })).toBeVisible();
    await expect(window.location.href).toBe(frameUrl);
  },
};

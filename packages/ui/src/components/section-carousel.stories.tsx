import type { Meta, StoryObj } from '@storybook/react-vite';
import { storyCover } from '../../../../scripts/storybook/media.ts';
import { useId } from 'react';
import { expect, userEvent, waitFor, within } from 'storybook/test';
import { CoverCard } from './cover-card.tsx';
import { SectionCarousel, type SectionCarouselProps } from './section-carousel.tsx';

const books = [
  { id: 'little-prince', art: 'moon', title: 'The Little Prince', creator: 'Antoine de Saint-Exupéry' },
  { id: 'earthsea', art: 'coast', title: 'A Wizard of Earthsea', creator: 'Ursula K. Le Guin' },
  { id: 'wind-in-the-willows', art: 'bridge', title: 'The Wind in the Willows', creator: 'Kenneth Grahame' },
  { id: 'secret-garden', art: 'garden', title: 'The Secret Garden', creator: 'Frances Hodgson Burnett' },
];
type Book = (typeof books)[number];

const title = 'Reading shelf';
const labels = {
  previous: 'Previous books',
  next: 'Next books',
  viewAll: 'View full reading shelf',
  retry: 'Retry loading books',
  loadMore: 'Load more books',
};
const initialPage = { items: books.slice(0, 3), nextCursor: 'remaining-books' };
const loadPage: SectionCarouselProps<Book>['loadPage'] = async (cursor, { signal, limit }) => {
  signal.throwIfAborted();
  if (cursor !== initialPage.nextCursor) throw new Error('Unexpected reading shelf cursor.');
  return { items: books.slice(initialPage.items.length, initialPage.items.length + limit), nextCursor: null };
};

function Shelf({ mode }: { mode: unknown }) {
  const id = useId();
  const bookAnchor = (book: Book) => `${id}-${book.id}`;
  return (
    <div className="mx-auto w-full max-w-lg space-y-8">
      <SectionCarousel
        title={title}
        href={`#${id}`}
        initialPage={initialPage}
        loadPage={loadPage}
        getItemKey={(book) => book.id}
        itemClassName="basis-1/2"
        labels={labels}
        renderItem={(book) => (
          <CoverCard
            title={book.title}
            secondary={book.creator}
            href={`#${bookAnchor(book)}`}
            cover={{ subject: { ...book, types: ['schema:Book'] }, ...storyCover(book.art, mode) }}
          />
        )}
      />
      <section aria-labelledby={id} className="space-y-3">
        <h2 id={id} className="text-lg font-semibold">
          Full reading shelf
        </h2>
        <ul className="space-y-2">
          {books.map((book) => (
            <li id={bookAnchor(book)} key={book.id}>
              <p>{book.title}</p>
              <p className="text-sm text-muted-foreground">{book.creator}</p>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}

const meta = {
  title: 'Data Display/Work Shelf Carousel',
  id: 'data-display-section-carousel',
  component: SectionCarousel<Book>,
  tags: ['autodocs'],
  parameters: {
    layout: 'padded',
    docs: {
      description: {
        component:
          'A horizontal shelf with automatic continuation and illustrative cover designs. Reaching the last visible card requests the next fixture page. The final card links to the full shelf. Browse the Cover Card Work Shelf story for the fixed-window and explicit-continuation presentation used by Continue Reading and Realm Publications.',
      },
    },
  },
  render: (_, { globals }) => <Shelf mode={globals.media} />,
} satisfies Meta<SectionCarouselProps<Book>>;
export default meta;
type Story = StoryObj;

export const ReadingShelf: Story = {};

export const LoadNextPage: Story = {
  async play({ canvasElement }) {
    const canvas = within(canvasElement);
    const carousel = within(canvas.getByRole('group', { name: title }));
    const next = carousel.getByRole('button', { name: labels.next });
    await waitFor(() => expect(next).toBeEnabled());
    expect(carousel.queryByRole('link', { name: 'The Secret Garden' })).toBeNull();
    await userEvent.click(next);
    await expect(await carousel.findByRole('link', { name: 'The Secret Garden' })).toBeInTheDocument();
    await expect(await carousel.findByRole('link', { name: labels.viewAll })).toHaveAttribute(
      'href',
      canvas.getByRole('link', { name: title }).getAttribute('href'),
    );
  },
};

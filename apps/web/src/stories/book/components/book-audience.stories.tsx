import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, waitFor, within } from 'storybook/test';
import { BookAudienceProvider, BookFriendsFollowing, BookReadingStatus } from '../../../features/pages/book-audience';
import { book, bookSparse } from '../../../kernel/fixtures/book-showcase';
import { m } from '../../../paraglide/messages.js';
import { getLocale } from '../../../paraglide/runtime.js';
import { bookAudienceFixture } from '../../support/book-audience-fixture';

type Props = { sparse?: boolean; followedReaders?: boolean };

function AudienceExample({ sparse = false, followedReaders = false }: Props) {
  const subject = sparse ? bookSparse : book;
  const locale = getLocale();
  const recommendationHref = new URL('./?path=/story/pages-library-books--home', window.location.href).href;
  return (
    <BookAudienceProvider
      value={bookAudienceFixture({ subjectId: subject.id, member: true, followedReaders, recommendationHref })}
    >
      <div className="mx-auto grid max-w-3xl gap-8 p-4">
        <h1 className="text-2xl font-semibold">{subject.label}</h1>
        <BookReadingStatus subjectId={subject.id} locale={locale} />
        <BookFriendsFollowing subjectId={subject.id} locale={locale} />
      </div>
    </BookAudienceProvider>
  );
}

const meta = {
  title: 'Book/Components/Reading Audience',
  id: 'book-components-reading-audience',
  component: AudienceExample,
  parameters: {
    layout: 'fullscreen',
    docs: {
      description: {
        component:
          'Synthetic Atlas counts and reader initials. The Book Share dialog copies a shareable Storybook address. The sparse fixture has no audience result.',
      },
    },
  },
} satisfies Meta<typeof AudienceExample>;
export default meta;
type Story = StoryObj<typeof meta>;

export const ReadersAndEmptyFriends: Story = {
  play: async ({ canvas, canvasElement, userEvent }) => {
    const status = canvas.getByRole('list', { name: 'Reading status' });
    const numbers = new Intl.NumberFormat(getLocale());
    await expect(within(status).getByText(numbers.format(1438) + ' people are currently reading')).toBeVisible();
    await expect(within(status).getByText(numbers.format(4094) + ' people want to read')).toBeVisible();
    const groups = status.querySelectorAll('[data-slot="avatar-group"]');
    await expect(groups).toHaveLength(2);
    for (const group of groups) await expect(group.querySelectorAll('[data-slot="avatar"]')).toHaveLength(3);

    const friends = canvas.getByRole('region', { name: 'Friends & Following' });
    await expect(within(friends).getByText('No one you know has read this book.')).toBeVisible();
    const recommend = within(friends).getByRole('button', { name: 'Recommend it to a friend' });
    await userEvent.click(recommend);
    const dialog = await within(canvasElement.ownerDocument.body).findByRole('dialog', { name: m.book_share_title() });
    await waitFor(() => expect(within(dialog).getByRole('button', { name: m.book_share_copy() })).toBeVisible());
    await userEvent.keyboard('{Escape}');
    await waitFor(() => expect(recommend).toHaveFocus());
  },
};

export const FollowedReaders: Story = {
  args: { followedReaders: true },
  play: async ({ canvas }) => {
    const friends = within(canvas.getByRole('region', { name: 'Friends & Following' }));
    await expect(friends.getByText('Mika Orrell')).toBeVisible();
    await expect(friends.getByText('Currently reading')).toBeVisible();
    await expect(friends.getByText('Rowan Vale')).toBeVisible();
    await expect(friends.getByText('Read this book')).toBeVisible();
    await expect(friends.queryByText('No one you know has read this book.')).toBeNull();
  },
};

export const Sparse: Story = {
  args: { sparse: true },
  play: async ({ canvas }) => {
    await expect(canvas.queryByRole('list', { name: 'Reading status' })).toBeNull();
    await expect(canvas.queryByRole('region', { name: 'Friends & Following' })).toBeNull();
  },
};

import type { Meta, StoryObj } from '@storybook/react-vite';
import { prepareStoryServerRequests } from '../../../../.storybook/react-start';
import { prepareBookShowcase } from '../../../kernel/fake/book-showcase';
import { prepareGameShowcase } from '../../../kernel/fake/game-showcase';
import { book } from '../../../kernel/fixtures/book-showcase';
import { game } from '../../../kernel/fixtures/game-showcase';
import accounts from '../../../kernel/recorded/accounts.json';
import { PageStory } from '../../page';

const meta = {
  title: 'Library/Entries/Status Management',
  parameters: { layout: 'fullscreen' },
} satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;

const admitted = ['personal_library', 'library_entry.delete', 'reading_progress', 'collections'];

function prepareBook() {
  const requests = prepareStoryServerRequests();
  const release = prepareBookShowcase('entry-history');
  return () => {
    release();
    requests();
  };
}

function prepareGame() {
  const requests = prepareStoryServerRequests();
  const release = prepareGameShowcase('rich', 'show');
  return () => {
    release();
    requests();
  };
}

export const Book: Story = {
  name: 'Book with reading history',
  parameters: {
    admitted: [
      ...admitted,
      'library_entry_state_history.list',
      'library_entry_state_history.review',
      'library_entry_state_history.restore',
    ],
  },
  render: () => (
    <PageStory
      visitor="Signed In"
      credentialMode="session"
      accountId={accounts.accounts[0]!.id}
      path={`/library/entries/${book.id}`}
      prepareFixture={prepareBook}
      audienceFixture="book"
      ratingsFixture="book-showcase-ratings"
    />
  ),
};

export const Game: Story = {
  name: 'Game in progress',
  parameters: { admitted },
  render: () => (
    <PageStory
      visitor="Signed In"
      credentialMode="session"
      accountId={accounts.accounts[0]!.id}
      path={`/library/entries/${game.id}`}
      prepareFixture={prepareGame}
      audienceFixture="game"
      ratingsFixture="subject-ratings-global"
    />
  ),
};

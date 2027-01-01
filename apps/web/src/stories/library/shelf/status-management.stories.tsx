import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, userEvent, waitFor, within } from 'storybook/test';
import { libraryStateLabel } from '../../../library/profiles';
import { m } from '../../../paraglide/messages.js';
import { getLocale } from '../../../paraglide/runtime.js';
import { recordedBookState } from '../../../kernel/fake/library-entry-states';
import { prepareStoryServerRequests } from '../../../../.storybook/react-start';
import { changeReviewedBookState, prepareBookShowcase } from '../../../kernel/fake/book-showcase';
import { prepareGameShowcase } from '../../../kernel/fake/game-showcase';
import { book, bookShowcaseDefinitions } from '../../../kernel/fixtures/book-showcase';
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

export const RestoreReadingStatus: Story = {
  ...Book,
  tags: ['!dev', 'interaction'],
  name: 'Review and restore a previous reading status',
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const label = (role: string) =>
      libraryStateLabel(bookShowcaseDefinitions.release, 'schema:Book', recordedBookState(role)!, getLocale())!.text;
    const current = () => canvasElement.querySelector('[data-library-entry-state]');
    const history = within(await canvas.findByRole('region', { name: m.library_entry_management_history() }));
    const expand = await history.findByRole('button', { name: m.library_entry_management_all_history() });
    await expect(history.getAllByRole('listitem')).toHaveLength(3);
    await userEvent.click(expand);
    await expect(history.getAllByRole('listitem')).toHaveLength(4);
    await userEvent.click(history.getAllByRole('button', { name: m.library_entry_history_review() })[0]!);
    const confirm = await history.findByRole('button', { name: m.library_entry_history_restore() });
    await expect(current()).toHaveTextContent(label('active'));
    await userEvent.click(confirm);
    await waitFor(() => expect(current()).toHaveTextContent(label('paused')));
    await expect(await history.findByText(m.library_entry_history_recorded_success())).toBeVisible();
  },
};

export const ChangedBeforeRestore: Story = {
  ...Book,
  name: 'Review again after the saved status changes',
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const history = within(await canvas.findByRole('region', { name: m.library_entry_management_history() }));
    await userEvent.click((await history.findAllByRole('button', { name: m.library_entry_history_review() }))[0]!);
    const restore = await history.findByRole('button', { name: m.library_entry_history_restore() });
    changeReviewedBookState();
    await userEvent.click(restore);
    await expect(await history.findByText(m.library_entry_history_reloaded())).toBeVisible();
    await waitFor(() => expect(history.getAllByRole('listitem')).toHaveLength(3));
    await expect(history.queryByRole('button', { name: m.library_entry_history_restore() })).toBeNull();
    const label = libraryStateLabel(
      bookShowcaseDefinitions.release,
      'schema:Book',
      recordedBookState('planned')!,
      getLocale(),
    )!.text;
    await expect(canvasElement.querySelector('[data-library-entry-state]')).toHaveTextContent(label);
  },
};

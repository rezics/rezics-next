import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, waitFor, within } from 'storybook/test';
import {
  committedHistoryRemovals,
  historyQuery,
  otherHistoryQuery,
  prepareSearchHistory,
  searchHistoryAccount,
  searchHistoryReads,
} from '../../../kernel/fake/search-history';
import { m } from '../../../paraglide/messages.js';
import { PageStory } from '../../page';

const meta = {
  title: 'Discover/Search/Search History Page',
  id: 'pages-discover-search-history',
  parameters: { layout: 'fullscreen' },
} satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;

const history = prepareSearchHistory();
const emptyHistory = prepareSearchHistory('empty');

function HistoryPage({ empty = false }: { empty?: boolean }) {
  return (
    <PageStory
      visitor="Signed In"
      accountId={searchHistoryAccount}
      credentialMode="session"
      path="/search/history"
      prepareFixture={empty ? emptyHistory : history}
    />
  );
}

export const SyncedHistory: Story = {
  render: () => <HistoryPage />,
  play: async ({ canvas }) => {
    const history = within(await canvas.findByRole('region', { name: m.search_history() }));
    await expect(history.getByRole('heading', { level: 1, name: m.search_history() })).toBeVisible();
    await expect(await history.findByRole('link', { name: historyQuery })).toBeVisible();
    await expect(history.getByRole('link', { name: otherHistoryQuery })).toBeVisible();
  },
};

export const Empty: Story = {
  render: () => <HistoryPage empty />,
  play: async ({ canvas }) => {
    const history = within(await canvas.findByRole('region', { name: m.search_history() }));
    await waitFor(() => expect(searchHistoryReads()).toBeGreaterThan(0));
    await waitFor(() => expect(history.queryByText(m.search_history_syncing())).toBeNull());
    await expect(await history.findByText(m.search_history_empty())).toBeVisible();
    await expect(history.getByRole('button', { name: m.search_history_clear() })).toBeDisabled();
    await expect(history.getByRole('link', { name: m.discover_by_type() })).toBeVisible();
  },
};

export const RemoveOne: Story = {
  tags: ['!dev'],
  render: () => <HistoryPage />,
  play: async ({ canvas, userEvent }) => {
    const history = within(await canvas.findByRole('region', { name: m.search_history() }));
    const removed = m.search_history_remove({ name: historyQuery });
    const retained = m.search_history_remove({ name: otherHistoryQuery });
    await userEvent.click(await history.findByRole('button', { name: removed }));
    await expect(
      await history.findByText(m.search_history_management_removed({ name: historyQuery })),
    ).toBeInTheDocument();
    await expect(history.queryByRole('link', { name: historyQuery })).toBeNull();
    await expect(history.getByRole('button', { name: retained })).toHaveFocus();
    await waitFor(() => expect(committedHistoryRemovals()).toBe(1));
  },
};

const scopes = prepareSearchHistory('scopes');
export const ChangeScope: Story = {
  name: 'Search a recent collection or Realm',
  render: () => (
    <PageStory
      visitor="Signed In"
      accountId={searchHistoryAccount}
      credentialMode="session"
      path="/search"
      prepareFixture={scopes}
    />
  ),
};

export const WinterReading: Story = {
  name: 'Change a named collection while keeping the query and order',
  render: () => (
    <PageStory
      visitor="Signed In"
      accountId={searchHistoryAccount}
      credentialMode="session"
      path={`/search?${new URLSearchParams({
        q: 'Mira',
        sort: 'rating',
        filter: JSON.stringify({ collection: { id: '438cb7b1-e7a2-4a40-831e-a90b1b143264' } }),
      })}`}
      prepareFixture={scopes}
    />
  ),
};

import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, waitFor, within } from 'storybook/test';
import {
  committedHistoryIds,
  historyQuery,
  otherHistoryQuery,
  prepareSearchHistory,
  searchHistoryAccount,
  searchHistoryReads,
  secondHistoryId,
} from '../../../kernel/fake/search-history';
import { m } from '../../../paraglide/messages.js';
import { getLocale } from '../../../paraglide/runtime.js';
import { languageDisplayName } from '../../../search/language-display-name';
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
const languageHistory = prepareSearchHistory('languages');

function HistoryPage({ fixture = history }: { fixture?: typeof history }) {
  return (
    <PageStory
      visitor="Signed In"
      accountId={searchHistoryAccount}
      credentialMode="session"
      path="/search/history"
      prepareFixture={fixture}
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
  render: () => <HistoryPage fixture={emptyHistory} />,
  play: async ({ canvas }) => {
    const history = within(await canvas.findByRole('region', { name: m.search_history() }));
    await waitFor(() => expect(searchHistoryReads()).toBeGreaterThan(0));
    await waitFor(() => expect(history.queryByText(m.search_history_syncing())).toBeNull());
    await expect(await history.findByText(m.search_history_empty())).toBeVisible();
    await expect(history.getByRole('button', { name: m.search_history_clear() })).toBeDisabled();
    await expect(history.getByRole('link', { name: m.discover_by_type() })).toBeVisible();
  },
};

export const LanguageOrder: Story = {
  name: 'Same search in a different language order',
  render: () => <HistoryPage fixture={languageHistory} />,
};

export const RemoveOne: Story = {
  ...LanguageOrder,
  name: 'Interaction · remove the second language order by keyboard',
  tags: ['!dev', 'interaction'],
  play: async ({ canvas, userEvent }) => {
    const history = within(await canvas.findByRole('region', { name: m.search_history() }));
    const en = languageDisplayName('en', getLocale());
    const ja = languageDisplayName('ja', getLocale());
    const removed = `${otherHistoryQuery} · ${ja} → ${en}`;
    const retained = `${otherHistoryQuery} · ${en} → ${ja}`;
    const remove = await history.findByRole('button', { name: m.search_history_remove({ name: removed }) });
    const links = history.getAllByRole('link');
    await expect(links).toHaveLength(2);
    links[1]!.focus();
    await userEvent.tab();
    await expect(remove).toHaveFocus();
    await userEvent.keyboard('{Enter}');
    const status = await history.findByText(m.search_history_management_removed({ name: removed }));
    await expect(status).toHaveAttribute('role', 'status');
    await expect(status).toBeVisible();
    await waitFor(() => expect(committedHistoryIds()).toEqual([secondHistoryId]));
    await expect(history.getByRole('button', { name: m.search_history_remove({ name: retained }) })).toHaveFocus();
    const survivor = history.getByRole('link');
    const url = new URL(survivor.getAttribute('href')!, window.location.origin);
    await expect(url.searchParams.get('q')).toBe(otherHistoryQuery);
    await expect(url.searchParams.getAll('language')).toEqual(['en', 'ja']);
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

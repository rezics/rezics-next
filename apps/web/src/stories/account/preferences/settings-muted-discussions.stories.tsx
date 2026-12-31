import { SettingsWorkspacePage } from '../../../routes/-settings-workspace';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { useEffect, useRef, useState } from 'react';
import { expect, userEvent, waitFor, within } from 'storybook/test';
import { m } from '../../../paraglide/messages.js';
import { getLocale } from '../../../paraglide/runtime.js';
import { readSettingsPage } from '../../../settings/actions';
import { settingsContent } from '../../../settings/adapters/presentation';
import type { MutedDiscussionsIO } from '../../../settings/muted-discussions-native';
import type { SettingsPage } from '../../../settings/preferences';
import type { WatchManagementIO } from '../../../settings/watch-native';
import { AppShell } from '../../../shell/shell';
import { PatternStory } from '../../page';

const meta = {
  title: 'Account/Preferences/Muted Discussions',
  id: 'pages-account-settings-muted-discussions',
  parameters: { layout: 'fullscreen' },
} satisfies Meta;
export default meta;

const visibleId = '00000000-0000-7000-8000-000000000001';
const hiddenId = '00000000-0000-7000-8000-000000000002';
const laterId = '00000000-0000-7000-8000-000000000003';
const untitledId = '00000000-0000-7000-8000-000000000004';
const duplicateId = '00000000-0000-7000-8000-000000000005';
const untitledThread = '00000000-0000-7000-8000-000000000015';
const duplicateThread = '00000000-0000-7000-8000-000000000016';
const watches: WatchManagementIO = {
  read: async ({ accountId }) => ({
    kind: 'page',
    page: { viewer: { state: 'current', accountId }, actions: { remove: 'available' }, watches: [], next: null },
  }),
  stop: async () => ({ kind: 'removed' }),
};

/** The ordinary Settings route is rendered with illustrative owner inventory responses. */
function Preview() {
  const [page, setPage] = useState<SettingsPage | null>(null);
  const cleared = useRef(new Set<string>());
  const [mutedDiscussionsIO] = useState<MutedDiscussionsIO>(() => ({
    read: async (accountId, cursor) => {
      const locale = getLocale();
      const items =
        cursor === null
          ? [
              {
                id: visibleId,
                target: {
                  title: 'Reading together at the harbour',
                  href: `/${locale}/threads/harbour/reading-together`,
                },
              },
              { id: hiddenId, target: null },
            ]
          : [
              {
                id: laterId,
                target: { title: 'Winter reading list', href: `/${locale}/threads/winter/winter-reading-list` },
              },
              { id: untitledId, target: { title: ' ', href: `/${locale}/threads/${untitledThread}/thread` } },
              {
                id: duplicateId,
                target: {
                  title: 'Winter reading list',
                  href: `/${locale}/threads/${duplicateThread}/winter-reading-list`,
                },
              },
            ];
      return {
        kind: 'page',
        page: {
          accountId,
          items: items.filter(({ id }) => !cleared.current.has(id)),
          next: cursor === null ? 'later' : null,
        },
      };
    },
    clear: async (_accountId, id) => {
      cleared.current.add(id);
      return 'cleared';
    },
  }));
  useEffect(() => {
    void readSettingsPage().then(setPage);
  }, []);
  return page ? (
    <SettingsWorkspacePage
      page={page}
      csrfToken={null}
      watchesIO={watches}
      mutedDiscussionsIO={mutedDiscussionsIO}
      content={settingsContent}
    />
  ) : (
    <p role="status">{m.settings_muted_discussions_loading()}</p>
  );
}

export const Inventory: StoryObj<typeof meta> = {
  render: () => (
    <PatternStory visitor="Signed In" path="/settings#watches">
      <AppShell>
        <Preview />
      </AppShell>
    </PatternStory>
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const region = within(await canvas.findByRole('region', { name: m.settings_muted_discussions_heading() }));
    await userEvent.click(region.getByRole('button', { name: m.settings_muted_discussions_show() }));
    await expect(await region.findByRole('link', { name: 'Reading together at the harbour' })).toBeVisible();
    await expect(region.getByText(m.settings_muted_discussions_withheld())).toBeVisible();
    await expect(region.getAllByRole('button', { name: m.settings_muted_discussions_unmute() })).toHaveLength(2);
    await expect(region.getAllByRole('link')).toHaveLength(1);
    const body = within(canvasElement.ownerDocument.body);
    const find = () => region.getByRole('button', { name: m.rwmuterows_find() });
    const finder = async () => within(await body.findByRole('dialog', { name: m.rwmuterows_find() }));
    find().focus();
    await userEvent.keyboard('{Enter}');
    const first = await finder();
    await expect(first.queryByText(m.settings_muted_discussions_withheld())).toBeNull();
    await userEvent.type(await first.findByRole('searchbox'), 'winter');
    await expect(first.getByText(m.search_no_results())).toBeVisible();
    await userEvent.click(first.getByRole('button', { name: m.rwmuterows_cancel() }));
    await waitFor(() => expect(find()).toHaveFocus());
    const next = region.getByRole('button', { name: [m.search_window_next(), m.library_window_number({ page: 2 }), m.settings_muted_discussions_heading()].join(' · ') });
    await expect(next).toBeEnabled();
    await userEvent.click(next);
    const untitled = await region.findByRole('link', { name: m.threads_untitled() });
    await expect(untitled).toHaveAttribute('href', `/${getLocale()}/threads/${untitledThread}/thread`);
    await expect(
      region.getByRole('button', {
        name: m.settings_muted_discussions_unmute(),
        description: `2 ${m.threads_untitled()}`,
      }),
    ).toBeVisible();
    await userEvent.click(find());
    const later = await finder();
    const search = await later.findByRole('searchbox');
    await expect(search).toHaveValue('');
    await userEvent.type(search, 'WINTER');
    const matches = later.getAllByRole('button', { name: /Winter reading list/ });
    await expect(matches).toHaveLength(2);
    await userEvent.click(matches[1]!);
    const links = () => region.getAllByRole('link', { name: 'Winter reading list' });
    await waitFor(() => expect(links()[1]).toHaveFocus());
    await expect(links()[1]).toHaveAttribute('href', `/${getLocale()}/threads/${duplicateThread}/winter-reading-list`);
    await userEvent.tab();
    await expect(region.getAllByRole('button', { name: m.settings_muted_discussions_unmute() })[2]).toHaveFocus();
    await userEvent.keyboard('{Enter}');
    await region.findByText(m.settings_muted_discussions_cleared());
    await expect(links()).toHaveLength(1);
    await expect(links()[0]).toHaveAttribute('href', `/${getLocale()}/threads/winter/winter-reading-list`);
    await expect(region.getByText(m.settings_muted_discussions_cleared())).toHaveFocus();
    await userEvent.keyboard('{Enter}');
    await expect(region.getByRole('link', { name: m.threads_untitled() })).toBeVisible();
    await userEvent.click(region.getByRole('button', { name: [m.search_window_previous(), m.library_window_number({ page: 1 }), m.settings_muted_discussions_heading()].join(' · ') }));
    await expect(await region.findByRole('link', { name: 'Reading together at the harbour' })).toBeVisible();
    await expect(region.queryByRole('link', { name: m.threads_untitled() })).toBeNull();
  },
};

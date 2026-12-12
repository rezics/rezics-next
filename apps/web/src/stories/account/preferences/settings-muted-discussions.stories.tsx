import type { Meta, StoryObj } from '@storybook/react-vite';
import { useEffect, useRef, useState } from 'react';
import { expect, userEvent, within } from 'storybook/test';
import { m } from '../../../paraglide/messages.js';
import { getLocale } from '../../../paraglide/runtime.js';
import { readSettingsPage } from '../../../settings/actions';
import { settingsContent } from '../../../settings/adapters/presentation';
import type { MutedDiscussionsIO } from '../../../settings/muted-discussions-native';
import type { SettingsPage } from '../../../settings/preferences';
import { SettingsPageView } from '../../../settings/settings-page';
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
const untitledThread = '00000000-0000-7000-8000-000000000015';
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
    <SettingsPageView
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
    const next = region.getByRole('button', { name: m.settings_muted_discussions_next() });
    await expect(next).toBeEnabled();
    await userEvent.click(next);
    const untitled = await region.findByRole('link', { name: m.threads_untitled() });
    await expect(untitled).toHaveAttribute('href', `/${getLocale()}/threads/${untitledThread}/thread`);
    await expect(
      region.getByRole('button', { name: m.settings_muted_discussions_unmute(), description: m.threads_untitled() }),
    ).toBeVisible();
    await userEvent.click(region.getByRole('button', { name: m.settings_watches_previous() }));
    await expect(await region.findByRole('link', { name: 'Reading together at the harbour' })).toBeVisible();
    await expect(region.queryByRole('link', { name: m.threads_untitled() })).toBeNull();
  },
};

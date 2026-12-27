import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, within } from 'storybook/test';
import { prepareStoryServerRequests } from '../../../../.storybook/react-start';
import {
  settingsWatchesFixture,
  watchSettingsAccount,
  watchedPublication,
  watchedChoice,
  watchedThread,
} from '../../../kernel/fake/settings-watches';
import { prepareDiscussionViews } from '../../../kernel/fake/discussion-views';
import { prepareManagedDiscussions } from '../../../kernel/fake/managed-classification';
import { m } from '../../../paraglide/messages.js';
import { localizeHref } from '../../../paraglide/runtime.js';
import { PageStory } from '../../page';

function loadWatches(loseRemovalResponse = false) {
  const { install, attempts, reads } = settingsWatchesFixture(loseRemovalResponse);
  function prepare() {
    const releaseRequests = prepareStoryServerRequests();
    const releaseFixture = install();
    const clearViews = prepareDiscussionViews(watchSettingsAccount);
    const releaseDirectory = prepareManagedDiscussions('current');
    return () => {
      clearViews();
      releaseDirectory();
      releaseFixture();
      releaseRequests();
    };
  }
  return { prepare, attempts, reads };
}

type WatchesFixture = ReturnType<typeof loadWatches>;
const meta = {
  title: 'Account/Preferences/Watch Management',
  id: 'pages-account-settings-watch-management',
  parameters: {
    layout: 'fullscreen',
    docs: {
      description: {
        component: 'The signed-in Watches section with synthetic owned subscriptions to existing story targets.',
      },
    },
  },
  loaders: [() => ({ fixture: loadWatches() })],
  render: (_, { loaded }) => (
    <PageStory
      visitor="Signed In"
      accountId={watchSettingsAccount}
      credentialMode="session"
      path="/settings?reading-state=default#watches"
      prepareFixture={(loaded.fixture as WatchesFixture).prepare}
    />
  ),
} satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;

export const SavedViews: Story = { parameters: { admitted: ['realm.discussion_classifications'] } };
export const SavedViewsAfterAccessLoss: Story = { parameters: { admitted: [] } };
export const Inventory: Story = {
  name: 'Switch between thread and discussion watches',
  parameters: { admitted: ['realm.discussion_classifications'] },
  play: async ({ canvas, loaded, userEvent }) => {
    const fixture = loaded.fixture as WatchesFixture;
    const watches = within(await canvas.findByRole('region', { name: m.settings_watches_heading() }));
    const thread = watches.getByRole('button', { name: m.settings_watches_thread() });
    const publication = watches.getByRole('button', { name: m.settings_watches_board() });
    await expect(await watches.findByRole('link', { name: watchedThread.title })).toBeVisible();
    await expect(thread).toHaveAttribute('aria-pressed', 'true');

    await userEvent.click(publication);
    const link = await watches.findByRole('link', { name: (name) => name.startsWith(watchedPublication.title) });
    await expect(link).toHaveAttribute('href', localizeHref('/discussions'));
    const { choices } = watchedChoice.scope;
    const topic = watches.getByRole('link', {
      name: (name) => name.includes(m.board_watch_scope_current({ count: choices.length })),
    });
    for (const choice of choices)
      await expect(watches.getByText([choice.fieldName, choice.name].join(' · '))).toBeVisible();
    await expect(topic).toHaveAttribute(
      'href',
      localizeHref(
        `/realms/${watchedChoice.place.placeId}?view=classification&source=managed&filters=${encodeURIComponent(choices.map((item) => item.choiceId).join(','))}&match=any`,
      ),
    );
    await expect(watches.getByText(m.board_directory_global(), { exact: true })).toBeVisible();
    await expect(publication).toHaveAttribute('aria-pressed', 'true');
    await expect(watches.queryByRole('link', { name: watchedThread.title })).not.toBeInTheDocument();
    await expect(fixture.reads).toEqual(['thread', 'publication']);
    await expect(fixture.attempts).toHaveLength(0);
  },
};

export const RetryRemoval: Story = {
  name: 'Retry the same watch removal',
  tags: ['!dev', 'interaction'],
  loaders: [() => ({ fixture: loadWatches(true) })],
  play: async ({ canvas, loaded, userEvent }) => {
    const fixture = loaded.fixture as WatchesFixture;
    const watches = within(await canvas.findByRole('region', { name: m.settings_watches_heading() }));
    await userEvent.click(await watches.findByRole('button', { name: m.settings_watches_stop() }));
    await expect(await watches.findByText(m.settings_watches_uncertain_text())).toBeVisible();
    await expect(fixture.attempts).toHaveLength(1);
    const [original] = fixture.attempts;
    await expect(original).toMatchObject({
      path: `/v1/accounts/${watchSettingsAccount}/watches/${watchedThread.id}`,
      kind: 'thread',
      body: { expectedRevision: watchedThread.revision },
    });
    await expect(original?.key).toMatch(/^"[0-9a-f-]{36}"$/i);

    await userEvent.click(watches.getByRole('button', { name: m.settings_watches_refresh() }));
    await expect(await watches.findByText(m.settings_watches_empty())).toBeVisible();
    const retry = watches.getByRole('button', { name: m.settings_watches_retry_original() });
    await expect(retry).toBeEnabled();
    await userEvent.click(retry);
    await expect(await watches.findByText(m.settings_watches_removed())).toBeVisible();
    await expect(watches.queryByRole('link', { name: watchedThread.title })).not.toBeInTheDocument();
    await expect(fixture.reads).toEqual(['thread', 'thread']);
    await expect(fixture.attempts).toEqual([original, original]);
  },
};

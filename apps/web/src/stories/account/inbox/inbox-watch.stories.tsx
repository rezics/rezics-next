import { storyAccountId } from '../../../kernel/fake/identities';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, within } from 'storybook/test';
import { InboxPageView } from '../../../inbox/inbox-page';
import { inboxContent } from '../../../inbox/adapters/presentation';
import { readyInboxPage, type InboxPage, type InboxPageQuery, type ResolvedInboxPage } from '../../../inbox/inbox-read';
import { m } from '../../../paraglide/messages.js';
import { getLocale } from '../../../paraglide/runtime.js';
import { AppShell } from '../../../shell/shell';
import { PageStory, PatternStory } from '../../page';
import { openWatchGroup } from './watch.interaction';

const meta = {
  title: 'Account/Inbox/Inbox Watch Updates',
  id: 'pages-account-inbox-watch-updates',
  parameters: {
    layout: 'fullscreen',
    docs: {
      description: {
        component:
          'Expand a watched discussion to read a thread update and a mention with a withheld actor. Moderation and publication notices remain separate.',
      },
    },
  },
} satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;

function InboxStory({ fixture }: { fixture: string }) {
  return <PageStory visitor="Signed In" path={`/inbox?fixture=${fixture}`} />;
}

function withheldItems(): ResolvedInboxPage['items'] {
  const base = {
    createdAt: '2026-11-04T10:00:00.000Z',
    unread: true,
    actorId: null,
    actor: {
      state: 'withheld' as const,
      displayName: 'Former or unavailable account' as const,
      handle: null,
      avatar: null,
      avatarUrl: null,
    },
    threadId: null,
    postId: null,
    decisionId: null,
    reportId: null,
    unavailable: true,
    text: '',
  };
  return [
    { ...base, id: 'thread-watch-hidden', kind: 'thread_watch' },
    { ...base, id: 'board-watch-hidden', kind: 'publication_activity' },
  ];
}

async function mixedWatchPlay({ canvasElement }: { canvasElement: HTMLElement }) {
  const view = within(canvasElement);
  const list = await view.findByRole('list', { name: m.inbox_heading() });
  await openWatchGroup(list);
  const rows = within(list)
    .getAllByRole('listitem')
    .filter((row) => row.hasAttribute('data-notice-id'));
  await expect(rows.map((row) => row.dataset.kind)).toEqual([
    'thread_watch',
    'mention',
    'moderation_decision',
    'publication_activity',
  ]);
  await expect(rows.map((row) => row.dataset.unread)).toEqual(['true', 'true', 'false', 'true']);
  await expect(within(rows[1]!).getByText(m.inbox_actor_unknown())).toBeVisible();
  await expect(rows[1]).not.toHaveAttribute('data-actor-id');
  await expect(within(rows[2]!).getByText(m.inbox_actor_moderation())).toBeVisible();
  await expect(within(rows[3]!).getByText(m.inbox_kind_publication_activity())).toBeVisible();
  await expect(view.getByRole('link', { name: m.inbox_notification_preferences() })).toHaveAttribute(
    'href',
    `/${getLocale()}/settings#notifications`,
  );
}

export const MixedWatch: Story = {
  name: 'Installed thread watch notice',
  render: () => <InboxStory fixture="thread-watch" />,
  play: mixedWatchPlay,
};

function Example({ state }: { state: 'inaccessible' | 'failed' }) {
  const loadPage = async (query: InboxPageQuery): Promise<InboxPage> => {
    if (state === 'failed') return { signedIn: true, state: 'unavailable', failure: { status: 503, retryable: true } };
    return readyInboxPage(query.kind ? [] : withheldItems(), null, storyAccountId(), query.selection, query.kind);
  };
  return (
    <PatternStory visitor="Signed In" path={state === 'failed' ? '/inbox' : '/inbox?fixture=withheld-watch'}>
      <AppShell>
        <InboxPageView loadPage={loadPage} content={inboxContent} />
      </AppShell>
    </PatternStory>
  );
}

export const InaccessibleTarget: Story = {
  name: 'Inaccessible watch targets',
  render: () => <Example state="inaccessible" />,
  play: async ({ canvasElement }) => {
    const list = within(await within(canvasElement).findByRole('list', { name: m.inbox_heading() }));
    await expect(list.getAllByText(m.inbox_unavailable_item())).toHaveLength(2);
    await expect(list.queryAllByRole('link')).toHaveLength(0);
    await expect(list.queryByText('Momo')).toBeNull();
  },
};
export const ReadFailure: Story = {
  name: 'Watch page read failure',
  render: () => <Example state="failed" />,
  play: async ({ canvasElement }) => {
    const view = within(canvasElement);
    await view.findByText(m.inbox_unavailable());
    await expect(view.queryByRole('list', { name: m.inbox_heading() })).toBeNull();
    await expect(view.queryByRole('button', { name: m.inbox_triage_mark() })).toBeNull();
  },
};

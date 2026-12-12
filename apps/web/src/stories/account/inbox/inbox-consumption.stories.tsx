import type { Meta, StoryObj } from '@storybook/react-vite';
import { useMemo, useState } from 'react';
import { expect, fn, userEvent, waitFor, within } from 'storybook/test';
import { InboxPageView } from '../../../inbox/inbox-page';
import { inboxContent } from '../../../inbox/adapters/presentation';
import {
  nativeInboxEnvelope,
  resolveInboxItems,
  type InboxNotice,
  type InboxNoticeSeenAttempt,
  type InboxPage,
  type InboxPageQuery,
} from '../../../inbox/inbox-read';
import { m } from '../../../paraglide/messages.js';
import { getLocale } from '../../../paraglide/runtime.js';
import { AppShell } from '../../../shell/shell';
import { PageStory, PatternStory } from '../../page';
import { openWatchGroup } from './watch.interaction';
import { inboxTriageStory, resetInboxTriageStory } from '../../../kernel/fake/notifications';
import { storyAccountId } from '../../../kernel/fake/identities';
import recordedWatch from '../../../kernel/recorded/notifications-inbox-thread-watch.json';
import recordedThread from '../../../kernel/recorded/thread.json';

const meta = {
  title: 'Account/Inbox/Inbox Consumption',
  id: 'pages-account-inbox-consumption',
  parameters: {
    layout: 'fullscreen',
    docs: {
      description: {
        component:
          'Installed signed-in Inbox consumption: recorded thread_watch decoding, keyboard return to the original range, named empty/sparse/unknown-command/observation recovery. API evidence is the fake native page and one-item mark-seen transport. Native runtime acceptance remains separate.',
      },
    },
  },
} satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;

function InboxStory({ fixture }: { fixture: string }) {
  return <PageStory visitor="Signed In" path={`/inbox?fixture=${fixture}`} />;
}

async function installedWatch({ canvasElement }: { canvasElement: HTMLElement }) {
  const view = within(canvasElement);
  const list = await view.findByRole('list', { name: m.inbox_heading() });
  const watch = await openWatchGroup(list);
  await expect(recordedWatch.items[0]?.kind).toBe('thread_watch');
  await expect(recordedWatch.items[0]?.actor).toMatchObject({ state: 'available', avatar: null, avatarUrl: null });
  const delivery = watch.getByText(m.rw_messages_delivery(), { selector: 'summary' });
  await userEvent.click(delivery);
  delivery.focus();
  await userEvent.tab();
  const preference = { name: `${m.inbox_notification_preferences()} · ${m.settings_notification_thread_watch()}` };
  const link = watch.getByRole('link', preference);
  await expect(link).toHaveAttribute('href', `/${getLocale()}/settings?notification=thread_watch#notifications`);
  await expect(link).toHaveFocus();
  await userEvent.keyboard('{Enter}');
  const setting = await view.findByRole('switch', { name: m.settings_notification_thread_watch() });
  await waitFor(() => expect(setting).toHaveFocus());

  window.history.back();
  await view.findByText(m.inbox_return_notice_restored());
  const returned = within(await view.findByRole('list', { name: m.inbox_heading() }));
  const restored = returned.getByRole('link', preference);
  await waitFor(() => expect(restored).toBeVisible());
  await expect(restored).toHaveFocus();
  await expect(restored.closest('[data-notice-id]')).toHaveAttribute('data-notice-id', recordedWatch.items[0]!.id);
  await expect(restored.closest('[data-notice-id]')).toHaveAttribute('data-unread', 'true');
}

export const InstalledWatch: Story = {
  tags: ['!dev'],
  parameters: {
    docs: {
      description: {
        story: 'Open the watched discussion, visit its notification preference and return to the same unread member.',
      },
    },
  },
  render: () => <InboxStory fixture="thread-watch" />,
  play: installedWatch,
};

export const GenuineEmpty: Story = {
  tags: ['!dev'],
  parameters: {
    docs: {
      description: { story: 'The current example is [Inbox Page, Empty](?path=/story/pages-account-inbox--empty).' },
    },
  },
  name: 'Genuine empty Inbox',
  render: () => <InboxStory fixture="empty" />,
  play: async ({ canvasElement }) => {
    await within(canvasElement).findByText(m.inbox_empty());
    await expect(within(canvasElement).queryByRole('list', { name: m.inbox_heading() })).toBeNull();
  },
};

export const SparseContinuing: Story = {
  tags: ['!dev'],
  parameters: {
    docs: {
      description: {
        story: 'The current example is [Inbox Page, Sparse Unread](?path=/story/pages-account-inbox--sparse-unread).',
      },
    },
  },
  name: 'Sparse continuing unread page',
  render: () => <InboxStory fixture="sparse-unread" />,
  play: async ({ canvasElement }) => {
    const main = within(canvasElement);
    await main.findByText(m.inbox_selection_sparse());
    const unread = main.getByRole('button', { name: m.inbox_triage_filter_unread() });
    unread.focus();
    await userEvent.keyboard('{Enter}');
    await main.findByText(m.inbox_triage_no_unread_loaded());
    const next = await main.findByRole('button', { name: m.inbox_next_page() });
    next.focus();
    await userEvent.keyboard('{Enter}');
    await main.findByRole('list', { name: m.inbox_heading() });
  },
};

function nativeNotice(id: string, kind: InboxNotice['kind'], unread = true): InboxNotice {
  const moderation = kind === 'moderation_decision';
  const threadId = moderation ? null : '01a17a3b-0884-721b-91ef-d7ffd7bb58f1';
  const postId = moderation ? null : '01a17a3b-0884-721b-91ef-d7ffd7bb58f2';
  return {
    id,
    kind,
    createdAt: '2026-11-04T10:00:00.000Z',
    unread,
    actorId: moderation ? null : '01a17a3b-0884-721b-91ef-d7ffd7bb58f0',
    threadId,
    postId,
    decisionId: moderation ? '01a17a3b-0884-721b-91ef-d7ffd7bb58f4' : null,
    reportId: null,
    actor: moderation
      ? { state: 'system', displayName: 'Moderation team', handle: null, avatar: null, avatarUrl: null }
      : {
          state: 'available',
          accountId: '01a17a3b-0884-721b-91ef-d7ffd7bb58f0',
          displayName: 'Momo',
          handle: 'momo',
          avatar: null,
          avatarUrl: null,
          automated: false,
        },
    target: moderation
      ? { state: 'withheld', threadId: null, postId: null, boardId: null, threadTitle: null, boardTitle: null }
      : {
          state: 'available',
          threadId,
          postId,
          boardId: '01a17a3b-0884-721b-91ef-d7ffd7bb58f7',
          threadTitle: 'Reading together',
          boardTitle: 'Books',
        },
    summary: kind === 'thread_watch' ? 'A new post on a thread you watch' : 'A useful update summary',
    actions: {
      open: moderation
        ? { kind: 'moderation_decision', decisionId: '01a17a3b-0884-721b-91ef-d7ffd7bb58f4' }
        : { kind: 'thread_post', threadId: threadId!, postId: postId! },
      markSeen: { method: 'POST', path: `/v1/accounts/${storyAccountId()}/notifications/${id}:markSeen` },
    },
  };
}

export const KeyboardReturn: Story = {
  render: () => <InboxStory fixture="keyboard-return" />,
  play: async ({ canvasElement }) => {
    const view = within(canvasElement);
    const watchLink = { name: /^A new post on a thread you watch\./ };
    const { id, title, firstPost } = recordedThread.thread;
    const href = inboxContent.threadHref(getLocale(), { id, title, postId: firstPost.id });
    await view.findByRole('list', { name: m.inbox_heading() });
    const unread = () => view.getByRole('button', { name: m.inbox_triage_filter_unread() });
    await waitFor(() => expect(unread()).toHaveAttribute('aria-disabled', 'false'));
    unread().focus();
    await userEvent.keyboard('{Enter}');
    await waitFor(() => expect(unread()).toHaveAttribute('aria-pressed', 'true'));
    await waitFor(() => expect(unread()).toHaveAttribute('aria-disabled', 'false'));
    const list = await view.findByRole('list', { name: m.inbox_heading() });
    const destination = within(list).getByRole('link', watchLink);
    destination.focus();
    await expect(destination).toHaveFocus();
    await expect(destination).toHaveAttribute('href', href);
    await userEvent.keyboard('{Enter}');
    await view.findByRole('heading', { level: 1, name: title });
    await waitFor(() => expect(canvasElement.querySelector(`#post-${firstPost.id}`)).toBeVisible(), { timeout: 8_000 });

    window.history.back();
    await view.findByText(m.inbox_return_notice_restored());
    const returnedList = await view.findByRole('list', { name: m.inbox_heading() });
    const row = within(returnedList).getByRole('listitem');
    await expect(unread()).toHaveAttribute('aria-pressed', 'true');
    await expect(within(row).getByRole('link', watchLink)).toHaveAttribute('href', href);
    await expect(within(row).getByRole('button', { name: m.inbox_notice_mark_seen() })).toHaveFocus();
  },
};

const recoveryCommand = fn<(attempt: InboxNoticeSeenAttempt) => Promise<void>>();

function RecoveryPreview() {
  const loadPage = useMemo(
    () =>
      async (query: InboxPageQuery): Promise<InboxPage> => {
        const resolved = await resolveInboxItems(
          nativeInboxEnvelope(
            [nativeNotice('watch-origin', 'thread_watch'), nativeNotice('other-mention', 'mention')],
            null,
            storyAccountId(),
            query.selection,
          ),
          inboxContent.threadHref,
        );
        return { signedIn: true, state: 'ready', ...resolved };
      },
    [],
  );
  return (
    <PatternStory visitor="Signed In" path="/inbox">
      <AppShell>
        <InboxPageView
          loadPage={loadPage}
          acknowledgeNotice={(attempt) => recoveryCommand(attempt)}
          content={inboxContent}
        />
      </AppShell>
    </PatternStory>
  );
}

export const UnknownCommandRecovery: Story = {
  name: 'Unknown command then exact original recovery',
  beforeEach: () => {
    recoveryCommand.mockReset().mockRejectedValueOnce(new Error('Response lost')).mockResolvedValue(undefined);
  },
  render: () => <RecoveryPreview />,
  play: async ({ canvasElement }) => {
    const view = within(canvasElement);
    const list = await view.findByRole('list', { name: m.inbox_heading() });
    const watch = await openWatchGroup(list);
    const row = watch.getByRole('button', { name: m.inbox_notice_mark_seen() }).closest('[data-notice-id]');
    if (!(row instanceof HTMLElement)) throw new Error('Missing watched notification');
    await expect(row).toHaveAttribute('data-notice-id', 'watch-origin');
    await userEvent.click(within(row).getByRole('button', { name: m.inbox_notice_mark_seen() }));
    await within(row).findByText(m.inbox_notice_seen_unknown());
    await expect(row).toHaveAttribute('data-unread', 'true');
    await expect(recoveryCommand).toHaveBeenCalledTimes(1);
    const original = recoveryCommand.mock.calls[0]![0];
    await expect(original).toEqual({
      accountId: storyAccountId(),
      noticeId: 'watch-origin',
      idempotencyKey: expect.stringMatching(/\S/),
    });
    const summary = within(list).getByText('Reading together', { selector: 'summary bdi' });
    await userEvent.click(summary);
    await expect(row).not.toBeVisible();
    const find = view.getByRole('button', { name: m.rwnoticeseen_find() });
    find.focus();
    await userEvent.keyboard('{Enter}');
    await expect(row).toBeVisible();
    await expect(within(row).getByRole('button', { name: m.inbox_notice_seen_retry() })).toHaveFocus();
    await expect(recoveryCommand).toHaveBeenCalledTimes(1);
    await userEvent.keyboard('{Enter}');
    await within(row).findByText(m.inbox_notice_marked_seen());
    await expect(row).toHaveAttribute('data-unread', 'false');
    await expect(list.querySelector('[data-notice-id="other-mention"]')).toHaveAttribute('data-unread', 'true');
    await expect(view.queryByRole('button', { name: m.rwnoticeseen_find() })).toBeNull();
    await expect(recoveryCommand).toHaveBeenCalledTimes(2);
    await expect(recoveryCommand.mock.calls[1]![0]).toEqual(original);
  },
};

function ObservationStory() {
  useState(() => {
    resetInboxTriageStory();
  });
  return <InboxStory fixture="observation-recovery" />;
}

export const ObservationRecovery: Story = {
  name: 'Validated receipt then failed page observation',
  render: () => <ObservationStory />,
  play: async ({ canvasElement }) => {
    const view = within(canvasElement);
    const list = await view.findByRole('list', { name: m.inbox_heading() });
    const watch = await openWatchGroup(list);
    await userEvent.click(watch.getByRole('button', { name: m.inbox_notice_mark_seen() }));
    await view.findByText(m.inbox_acknowledged_observation_unavailable());
    await expect(view.queryByText(m.inbox_notice_seen_retry())).toBeNull();
    const reload = view.getByRole('button', { name: m.rwnoticeseen_reload() });
    await expect(reload).toBeVisible();
    const reads = inboxTriageStory.pageReads;
    await userEvent.click(reload);
    await waitFor(() => expect(inboxTriageStory.pageReads).toBe(reads + 1));
    await expect(inboxTriageStory.writes).toHaveLength(1);
  },
};

function OneItemAckStory() {
  useState(() => {
    resetInboxTriageStory();
  });
  return <InboxStory fixture="thread-watch" />;
}

export const OneItemAcknowledgement: Story = {
  name: 'One-item acknowledgement of recorded thread_watch',
  render: () => <OneItemAckStory />,
  play: async ({ canvasElement }) => {
    const view = within(canvasElement);
    const list = await view.findByRole('list', { name: m.inbox_heading() });
    const row = within(list).getAllByRole('listitem')[0]!;
    await userEvent.click(within(row).getByRole('button', { name: m.inbox_notice_mark_seen() }));
    await within(row).findByText(m.inbox_notice_marked_seen());
    await expect(inboxTriageStory.writes.length).toBeGreaterThan(0);
  },
};

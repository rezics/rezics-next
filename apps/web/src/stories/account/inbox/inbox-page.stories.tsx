import recordedThread from '../../../kernel/recorded/thread.json';
import { triageJourney } from './triage.interaction';
import { confirmedLoadedReconciliation } from './mark-loaded.interaction';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { useMemo, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { expect, userEvent, waitFor, within } from 'storybook/test';
import { InboxPageView } from '../../../inbox/inbox-page';
import { inboxContent } from '../../../inbox/adapters/presentation';
import { readInboxPage, readyInboxPage, type InboxPage, type InboxPageQuery } from '../../../inbox/inbox-read';
import { m } from '../../../paraglide/messages.js';
import { sessionQuery } from '../../../session/query';
import { AppShell } from '../../../shell/shell';
import { InboxVisit } from './inbox-visit';
import { PageStory, PatternStory } from '../../page';
import {
  recordedReply,
  reportTitle,
  withdrawnReplyId,
  inboxReadRecoveryStory,
  inboxTriageStory,
  inboxTriageVisit,
  inboxSeenAccessStory,
  inboxSeenRecoveryStory,
  largeInboxNoticeCount,
} from '../../../kernel/fake/notifications';
import { INBOX_PAGE_SIZE } from '../../../inbox/inbox-work';
import { env } from '../../../../.storybook/cloudflare-workers';
import { setStoryRequestContext } from '../../../../.storybook/react-start';
import { getLocale } from '../../../paraglide/runtime.js';

const meta = {
  title: 'Account/Inbox/Inbox Page',
  id: 'pages-account-inbox',
  parameters: { layout: 'fullscreen' },
} satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;

async function inboxMain(canvasElement: HTMLElement) {
  return within(canvasElement).findByRole('main');
}

async function inboxNoticeList(canvasElement: HTMLElement) {
  const main = await inboxMain(canvasElement);
  return within(main).findByRole('list', { name: m.inbox_heading() });
}

async function rowsReady({ canvasElement }: { canvasElement: HTMLElement }) {
  await inboxNoticeList(canvasElement);
}

function recordedPostHref(postId = recordedReply.id) {
  const { id, title } = recordedThread.thread;
  return inboxContent.threadHref(getLocale(), { id, title, postId });
}

function noticeLink(list: HTMLElement, label: string) {
  return within(list).getByRole('link', { name: (name) => name === label || name.startsWith(`${label}. `) });
}

async function readablePostAnchor({ canvasElement }: { canvasElement: HTMLElement }) {
  const list = await inboxNoticeList(canvasElement);
  await expect(noticeLink(list, recordedThread.thread.title)).toHaveAttribute('href', recordedPostHref());
}

async function emptyReady({ canvasElement }: { canvasElement: HTMLElement }) {
  const canvas = within(canvasElement);
  await canvas.findByText(m.inbox_empty());
  await expect(canvas.queryByRole('list', { name: m.inbox_heading() })).toBeNull();
}

function InboxStory({ fixture }: { fixture: string }) {
  if (fixture === 'mixed' || fixture === 'large-inbox' || fixture.startsWith('report-'))
    return <InboxVisit fixture={fixture} />;
  return <PageStory visitor="Signed In" path={`/inbox?fixture=${fixture}`} />;
}

export const DiscussionAlerts: Story = {
  name: 'Discussion alerts',
  render: () => <InboxVisit fixture="discussion-alerts" />,
  play: async ({ canvasElement }) => {
    const list = await inboxNoticeList(canvasElement);
    const report = (postId: string) =>
      inboxContent.threadHref(getLocale(), { id: recordedThread.thread.id, title: reportTitle, postId });
    const discussion = list.querySelector('details[data-inbox-conversation] > summary')!;
    await userEvent.click(discussion);
    const answer = within(list).getByText(m.inbox_answer_accepted()).closest('[data-notice-id]')!;
    await expect(answer.querySelector('a')).toHaveAttribute(
      'href',
      inboxContent.threadHref(getLocale(), {
        id: recordedThread.thread.id,
        postId: recordedReply.id,
        revisionId: recordedReply.revisionId,
      }),
    );
    const status = list.querySelector<HTMLElement>('[data-kind="status_change"]')!;
    await expect(within(status).getByText(m.inbox_status_changed({ status: 'Fixed' }))).toBeVisible();
    await expect(status.querySelector('a')).toHaveAttribute('href', report(recordedThread.thread.firstPost.id));
    await expect(within(list).getByText(m.inbox_view_match())).toBeVisible();
  },
};
export const Mixed: Story = {
  name: 'Mixed replies and moderation',
  render: () => <InboxVisit fixture="mixed" />,
};

export const NotificationOptionsReturn: Story = {
  ...Mixed,
  name: 'Close notification options without marking a reply read',
  tags: ['!dev', 'interaction'],
  play: async ({ canvasElement }) => {
    await readablePostAnchor({ canvasElement });
    const list = await inboxNoticeList(canvasElement);
    const row = noticeLink(list, recordedThread.thread.title).closest<HTMLElement>('[data-notice-id]')!;
    const main = within(await inboxMain(canvasElement));
    const bulk = main.getByRole('button', { name: m.inbox_triage_mark() });
    await expect(bulk).toHaveAccessibleDescription(m.inbox_triage_mark_help());
    await expect(main.queryByRole('button', { name: m.inbox_triage_mark_older() })).toBeNull();
    const disclosure = row.querySelector<HTMLButtonElement>('[data-inbox-reason]')!;
    await expect(disclosure).toHaveAttribute('aria-expanded', 'false');
    await userEvent.click(disclosure);
    const reason = await within(canvasElement.ownerDocument.body).findByRole('dialog', {
      name: m.rw_messages_delivery(),
    });
    const entry = within(reason);
    await expect(entry.getByRole('link', { name: m.inbox_notice_detail_heading() })).toHaveAttribute(
      'href',
      expect.stringContaining('/inbox/notice?noticeId='),
    );
    await waitFor(() => expect(entry.getByText(m.inbox_notice_reason_reply())).toBeVisible());
    await waitFor(() => expect(entry.getByRole('link', { name: m.inbox_notice_detail_heading() })).toHaveFocus());
    await userEvent.tab();
    await expect(
      entry.getByRole('link', {
        name: `${m.inbox_notification_preferences()} · ${m.settings_notification_reply()}`,
      }),
    ).toHaveFocus();
    await userEvent.click(entry.getByRole('button', { name: m.inbox_conversation_mute_options() }));
    const mute = await entry.findByRole('button', { name: m.inbox_conversation_mute() });
    await userEvent.click(mute);
    // The fixture applies the mute and drops its response. Only a status read can expose the inverse.
    const unmute = await entry.findByRole('button', { name: m.inbox_conversation_unmute() });
    await expect(entry.getByRole('button', { name: m.thread_mute_check() })).toHaveFocus();
    await userEvent.click(unmute);
    await expect(await entry.findByRole('button', { name: m.inbox_conversation_mute() })).toBeEnabled();
    await expect(reason.scrollWidth).toBeLessThanOrEqual(reason.clientWidth);
    await userEvent.keyboard('{Escape}');
    await waitFor(() => expect(disclosure).toHaveFocus());
    await expect(within(row).getByRole('button', { name: m.inbox_notice_mark_seen() })).toBeEnabled();
    await expect(row).toHaveAttribute('data-unread', 'true');
    disclosure.blur();
    const viewport = canvasElement.ownerDocument.documentElement;
    await expect(viewport.scrollWidth).toBeLessThanOrEqual(viewport.clientWidth);
  },
};
export const Empty: Story = { name: 'Empty', render: () => <InboxStory fixture="empty" />, play: emptyReady };
export const NoUnread: Story = {
  name: 'No unread notices',
  tags: ['interaction'],
  render: () => <InboxStory fixture="all-read" />,
  play: async ({ canvasElement }) => {
    const main = within(await inboxMain(canvasElement));
    const list = await inboxNoticeList(canvasElement);
    await expect(within(list).getAllByRole('listitem').length).toBeGreaterThan(0);
    await expect(main.queryByRole('button', { name: m.rwtriage_first() })).toBeNull();
    await expect(await main.findByText(m.inbox_unread_none())).toBeVisible();
    await expect(main.queryByText(m.inbox_triage_no_unread_loaded())).toBeNull();
    const unread = main.getByRole('button', { name: m.inbox_triage_filter_unread() });
    await userEvent.click(unread);
    await expect(await main.findByRole('heading', { name: m.inbox_triage_no_unread_loaded() })).toBeVisible();
    await expect(unread).toHaveFocus();
    await expect(main.queryByText(m.inbox_empty())).toBeNull();
    await expect(main.queryByRole('button', { name: m.inbox_next_page() })).toBeNull();
  },
};
export const Unavailable: Story = {
  name: 'Unavailable item',
  render: () => <InboxStory fixture="unavailable" />,
  play: rowsReady,
};
export const SparseUnread: Story = {
  beforeEach: inboxTriageVisit,
  render: () => <InboxStory fixture="sparse-unread" />,
  play: async ({ canvasElement }) => {
    const main = within(await inboxMain(canvasElement));
    await main.findByRole('list', { name: m.inbox_heading() });
    await waitFor(() => expect(inboxTriageStory.sparseCounts).toBe(2));
    await waitFor(() => expect(main.queryByText(m.inbox_unread_mismatch())).toBeNull());
    const unread = main.getByRole('button', { name: m.inbox_triage_filter_unread() });
    unread.focus();
    await expect(unread).toHaveFocus();
    await userEvent.keyboard('{Enter}');
    await waitFor(() => expect(unread).toHaveAttribute('aria-pressed', 'true'));
    await main.findByRole('list', { name: m.inbox_heading() });
  },
};
export const Preparing: Story = {
  name: 'Service unavailable (503)',
  render: () => <InboxStory fixture="preparing" />,
  play: async ({ canvasElement }) => {
    const status = (await within(canvasElement).findByText(m.inbox_unavailable())).closest('section')!;
    await expect(status).toHaveAttribute('data-response-status', '503');
    await expect(within(canvasElement).queryByText(m.inbox_empty())).toBeNull();
    await expect(within(canvasElement).getByRole('button', { name: m.inbox_retry() })).not.toHaveAttribute(
      'aria-disabled',
      'true',
    );
    await expect(within(status).queryByText(m.inbox_preparing())).toBeNull();
    await expect(within(status).queryByText(m.settings_retry_wait())).toBeNull();
  },
};

function WaitingInboxStory() {
  useState(() => {
    inboxReadRecoveryStory.reads = 0;
  });
  return <InboxStory fixture="retry-after" />;
}

export const RetryAfterRecovery: Story = {
  name: 'Unavailable, wait, then retry',
  render: () => <WaitingInboxStory />,
  play: async ({ canvasElement }) => {
    const view = within(canvasElement);
    const status = (await view.findByText(m.inbox_unavailable())).closest('section')!;
    await expect(status).toHaveAttribute('data-response-code', 'deadline_exceeded');
    await expect(status).toHaveAttribute('data-retry-after', '2');
    await within(status).findByText(m.settings_retry_wait());
    const retry = within(canvasElement).getByRole('button', { name: m.inbox_retry() });
    await expect(retry).toHaveAttribute('aria-disabled', 'true');
    await waitFor(() => expect(retry).not.toHaveAttribute('aria-disabled', 'true'), { timeout: 5000 });
    await expect(inboxReadRecoveryStory.reads).toBe(1);
    await expect(view.queryByText(m.inbox_empty())).toBeNull();
    await userEvent.click(retry);
    await view.findByText(m.inbox_empty());
    await expect(inboxReadRecoveryStory.reads).toBe(2);
    await expect(view.queryByText(m.inbox_unavailable())).toBeNull();
  },
};
export const Closed: Story = {
  name: 'Inbox closed',
  render: () => <InboxStory fixture="closed" />,
  play: async ({ canvasElement }) => {
    const status = (await within(canvasElement).findByText(m.inbox_closed())).closest('section')!;
    await expect(status).toHaveAttribute('data-response-status', '403');
    await expect(status).toHaveAttribute('data-response-code', 'platform_closed');
    await within(canvasElement).findByRole('button', { name: m.inbox_retry() });
  },
};
export const UnavailableOperation: Story = {
  name: 'Inbox unavailable',
  render: () => <InboxStory fixture="unavailable-operation" />,
  play: async ({ canvasElement }) => {
    const status = (await within(canvasElement).findByText(m.inbox_unavailable())).closest('section')!;
    await expect(status).toHaveAttribute('data-response-status', '500');
    await within(canvasElement).findByRole('button', { name: m.inbox_retry() });
    await expect(within(canvasElement).queryByText(m.inbox_empty())).toBeNull();
  },
};
export const MoreThanNinetyNine: Story = {
  name: 'More than 99 unread',
  render: () => <InboxStory fixture="many" />,
  play: rowsReady,
};
const largeInboxDescription = {
  docs: {
    description: {
      story: `Synthetic inbox with ${largeInboxNoticeCount} notices. Under Unread → Reply → page two, expand Letters from B-612. Mira’s two replies at 18:00 UTC open different posts. The older reply at 12:45 UTC disappears on opening. Return through the notification or read the opening post. Moderation finds a report and an older decision beyond page twelve. Access to the reported post changes on opening the receipt. Other topics illustrate density.`,
    },
  },
};

export const WatchedReplies: Story = {
  name: 'Watched replies after a page of unrelated notices',
  render: () => <InboxVisit fixture="reply-desk" />,
};

export const LargeInbox: Story = {
  name: '247 notices',
  render: () => <InboxStory fixture="large-inbox" />,
  parameters: largeInboxDescription,
};

export const WithdrawnReply: Story = {
  ...LargeInbox,
  name: 'One reply disappears from a readable discussion',
  tags: ['!dev', 'interaction'],
  play: async ({ canvas, canvasElement, userEvent }) => {
    await inboxNoticeList(canvasElement);
    for (const name of [m.inbox_triage_filter_unread(), m.inbox_kind_reply()]) {
      const filter = () => canvas.getByRole('button', { name });
      await waitFor(() => expect(filter()).toHaveAttribute('aria-disabled', 'false'));
      await userEvent.click(filter());
      await waitFor(() => expect(filter()).toHaveAttribute('aria-pressed', 'true'));
      await waitFor(() => expect(filter()).toHaveAttribute('aria-disabled', 'false'));
    }
    await userEvent.click(canvas.getByRole('button', { name: m.inbox_next_page() }));
    const older = () =>
      canvasElement.querySelector<HTMLAnchorElement>(`a[href="${recordedPostHref(withdrawnReplyId)}"]`)!;
    await waitFor(() => expect(older()).toBeInTheDocument());
    const group = older().closest('details[data-inbox-conversation]')!;
    await userEvent.click(group.querySelector('summary')!);
    const recent = group.querySelector<HTMLAnchorElement>(`a[href="${recordedPostHref()}"]`)!;
    const notice = recent.closest<HTMLElement>('[data-notice-id]')!.dataset.noticeId;
    await userEvent.click(recent);
    await waitFor(() => expect(canvasElement.querySelector(`#post-${recordedReply.id}`)).toHaveFocus());
    await userEvent.click(canvas.getByRole('button', { name: m.inbox_notice_back() }));
    await canvas.findByText(m.inbox_return_notice_restored());
    const returned = canvasElement.querySelector<HTMLElement>(`[data-notice-id="${notice}"]`)!;
    await expect(returned).toHaveAttribute('data-unread', 'true');
    await waitFor(() =>
      expect(within(returned).getByRole('button', { name: m.inbox_notice_mark_seen() })).toHaveFocus(),
    );

    const row = older().closest<HTMLElement>('[data-notice-id]')!;
    await userEvent.click(row.querySelector('[data-inbox-reason]')!);
    await userEvent.click(
      await within(canvasElement.ownerDocument.body).findByRole('link', { name: m.inbox_notice_detail_heading() }),
    );
    const open = await canvas.findByRole('link', { name: m.inbox_notice_open_reply() });
    await expect(open).toHaveAttribute('href', recordedPostHref(withdrawnReplyId));
    await userEvent.click(open);
    await canvas.findByText(m.thread_post_notice_unavailable());
    await expect(canvas.getByRole('heading', { name: recordedThread.thread.title, level: 1 })).toHaveFocus();
    await expect(canvasElement.querySelector('[data-slot="post-reading-frame"]')).toBeNull();
    await expect(canvas.getByRole('button', { name: m.inbox_notice_back_to_detail() })).toBeVisible();
    await expect(canvas.getByRole('link', { name: m.thread_reading_position_restart() })).toHaveAttribute(
      'href',
      recordedPostHref(recordedThread.thread.firstPost.id),
    );
  },
};

async function openReply(canvasElement: HTMLElement) {
  const link = noticeLink(await inboxNoticeList(canvasElement), recordedThread.thread.title);
  await expect(link).toHaveAttribute('href', recordedPostHref());
  await userEvent.click(link);
  const canvas = within(canvasElement);
  await canvas.findByRole('button', { name: m.inbox_notice_back() });
  await expect(canvasElement.querySelector('[id^="post-"]')).toBeNull();
  await expect(canvas.queryByText(recordedThread.thread.title)).toBeNull();
  await expect(canvas.queryByRole('link', { name: m.thread_page_restart() })).toBeNull();
}

export const DiscussionLost: Story = {
  name: 'The discussion is no longer available from Inbox',
  tags: ['interaction'],
  render: () => <InboxVisit fixture="mixed" opening="discussion-lost" />,
  play: async ({ canvasElement, canvas }) => {
    await openReply(canvasElement);
    await expect(canvas.getByRole('heading', { name: m.thread_post_notice_discussion_unavailable() })).toHaveFocus();
    await expect(canvas.queryByRole('link', { name: m.thread_reading_position_restart() })).toBeNull();
    await expect(canvas.queryByRole('button', { name: m.status_retry() })).toBeNull();
  },
};

export const InterruptedReply: Story = {
  name: 'Retry an interrupted discussion read from Inbox',
  tags: ['interaction'],
  render: () => <InboxVisit fixture="mixed" opening="interrupted" />,
  play: async ({ canvasElement, canvas }) => {
    await openReply(canvasElement);
    await expect(canvas.getByText(m.thread_post_notice_retry())).toBeVisible();
    await expect(canvas.getByRole('button', { name: m.status_retry() })).toBeEnabled();
  },
};

export const ExpiredReplyPosition: Story = {
  name: 'Find the same reply after its position expires',
  tags: ['interaction'],
  render: () => <InboxVisit fixture="mixed" opening="expired-position" />,
  play: async ({ canvasElement, canvas }) => {
    await openReply(canvasElement);
    await expect(canvas.getByText(m.thread_post_notice_position_expired())).toBeVisible();
    await expect(canvas.getByRole('button', { name: m.status_retry() })).toBeEnabled();
  },
};

export const FirstUnread: Story = {
  tags: ['interaction'],
  parameters: largeInboxDescription,
  render: () => <InboxStory fixture="large-inbox" />,
  play: async ({ canvasElement }) => {
    const list = await inboxNoticeList(canvasElement);
    await expect(list.querySelectorAll('[data-notice-id]')).toHaveLength(INBOX_PAGE_SIZE);
    const unread = Array.from(list.querySelectorAll<HTMLElement>('[data-unread="true"]'));
    const group = unread[0]!.closest('details');
    await expect(group).not.toHaveAttribute('open');
    const first = within(canvasElement).getByRole('button', { name: m.rwtriage_first() });
    first.focus();
    await userEvent.keyboard('{Enter}');
    await expect(group).toHaveAttribute('open');
    await expect(unread[0]).toHaveFocus();
    await userEvent.click(within(unread[0]!).getByRole('button', { name: m.rwtriage_next() }));
    await expect(unread[1]).toHaveFocus();
    await expect(list.querySelectorAll('[data-notice-id]')).toHaveLength(INBOX_PAGE_SIZE);
    await expect(list.querySelectorAll('[data-unread="true"]')).toHaveLength(unread.length);
  },
};

export const UnreadReturn: Story = {
  name: 'Return from a notice and continue on the same page',
  tags: ['interaction'],
  render: () => <InboxStory fixture="mixed" />,
  play: async ({ canvasElement }) => {
    const view = within(canvasElement);
    const list = await inboxNoticeList(canvasElement);
    const first = list.querySelector<HTMLElement>('[data-unread="true"]')!;
    await userEvent.click(view.getByRole('button', { name: m.rwtriage_first() }));
    await expect(first).toHaveFocus();
    const details = { name: m.inbox_notice_detail_heading() };
    await userEvent.click(first.querySelector('[data-inbox-reason]')!);
    const screen = within(canvasElement.ownerDocument.body);
    await userEvent.click(await screen.findByRole('link', details));
    await view.findByRole('heading', { level: 1, name: recordedThread.thread.title });
    const back = view.getByRole('link', { name: m.inbox_notice_back() });
    back.focus();
    await userEvent.keyboard('{Enter}');

    await view.findByText(m.inbox_return_notice_restored());
    const detail = await screen.findByRole('link', details);
    await waitFor(() => expect(detail).toHaveFocus());
    await userEvent.keyboard('{Escape}');
    const returned = await inboxNoticeList(canvasElement);
    const rows = returned.querySelectorAll<HTMLElement>('[data-unread="true"]');
    await expect(rows).toHaveLength(2);
    await expect(rows[0]).toHaveAttribute('data-notice-id', first.dataset.noticeId);
    const origin = within(rows[0]!);
    const disclosure = rows[0]!.querySelector('[data-inbox-reason]');
    await waitFor(() => expect(disclosure).toHaveFocus());
    const mark = origin.getByRole('button', { name: m.inbox_notice_mark_seen() });
    mark.focus();
    await userEvent.keyboard('{Enter}');
    await waitFor(() => expect(rows[0]).toHaveAttribute('data-unread', 'false'));
    await expect(disclosure).toHaveFocus();
    await userEvent.click(origin.getByRole('button', { name: m.rwtriage_next() }));
    await expect(rows[1]).toHaveFocus();
    await expect(rows[1]).toHaveAttribute('data-unread', 'true');
    await expect(within(rows[1]!).getByText(m.rwtriage_end())).toBeVisible();
    await expect(view.getAllByRole('status').some((status) => status.textContent === m.rwtriage_end())).toBe(true);
    await expect(returned.querySelectorAll('[data-notice-id]')).toHaveLength(3);
  },
};

export const LargeInboxPagination: Story = {
  tags: ['!dev'],
  parameters: largeInboxDescription,
  render: () => <InboxStory fixture="large-inbox" />,
  play: async ({ canvasElement }) => {
    const main = within(await inboxMain(canvasElement));
    const readRows = async () =>
      Array.from((await inboxNoticeList(canvasElement)).querySelectorAll('[data-notice-id]'), (row) =>
        row.getAttribute('data-notice-id'),
      );
    const first = await readRows();
    await expect(first).toHaveLength(INBOX_PAGE_SIZE);
    await userEvent.click(main.getByRole('button', { name: m.inbox_next_page() }));
    await waitFor(async () => {
      const rows = await readRows();
      await expect(rows).toHaveLength(INBOX_PAGE_SIZE);
      await expect(rows.some((id) => first.includes(id))).toBe(false);
    });
    await userEvent.click(main.getByRole('button', { name: m.inbox_previous_page() }));
    await waitFor(async () => expect(await readRows()).toEqual(first));
  },
};

export const RowOverlay: Story = {
  name: 'Row overlay',
  render: () => <InboxStory fixture="row-overlay" />,
  play: readablePostAnchor,
};

async function reportNoticeDestination(list: HTMLElement) {
  const row = within(list).getByRole('listitem');
  const heading = within(row).getByRole('heading', { level: 2 });
  await expect(noticeLink(row, heading.textContent!)).toHaveAttribute(
    'href',
    `/${getLocale()}/moderation/reports/01a17a3b-0884-721b-91ef-d7ffd7bb58f3`,
  );
}

export const ReporterAvailable: Story = {
  render: () => <InboxStory fixture="report-available" />,
  play: async ({ canvasElement }) => {
    const list = await inboxNoticeList(canvasElement);
    await reportNoticeDestination(list);
  },
};

export const ReporterUnavailable: Story = {
  render: () => <InboxStory fixture="report-unavailable" />,
  play: async ({ canvasElement }) => {
    const list = await inboxNoticeList(canvasElement);
    await reportNoticeDestination(list);
    await expect(within(list).queryByText(m.inbox_unavailable_item())).toBeNull();
  },
};

function SessionTransitionPage() {
  const client = useQueryClient();
  return (
    <>
      <div className="p-2 text-sm">
        <button type="button" onClick={() => client.removeQueries({ queryKey: sessionQuery.queryKey, exact: true })}>
          Session becomes unknown
        </button>
      </div>
      <AppShell>
        <InboxPageView content={inboxContent} />
      </AppShell>
    </>
  );
}

export const ViewerBecomesUnknown: Story = {
  name: 'Signed-in viewer becomes unknown',
  render: () => (
    <PatternStory visitor="Signed In" path="/inbox?fixture=mixed">
      <SessionTransitionPage />
    </PatternStory>
  ),
  play: async ({ canvasElement }) => {
    const view = within(canvasElement);
    const mainElement = await inboxMain(canvasElement);
    const main = within(mainElement);
    const rows = await main.findByRole('list', { name: m.inbox_heading() });
    const ids = [...rows.querySelectorAll('[data-notice-id]')].map((row) => row.getAttribute('data-notice-id'));
    await expect(ids.length).toBeGreaterThan(0);
    await userEvent.click(view.getByRole('button', { name: 'Session becomes unknown' }));
    const loading = await main.findByText(m.inbox_loading());
    await expect(loading).toHaveAttribute('aria-busy', 'true');
    await expect(main.queryByRole('list', { name: m.inbox_heading() })).toBeNull();
    for (const id of ids) await expect(mainElement.querySelector(`[data-notice-id="${id}"]`)).toBeNull();
    await expect(main.queryByText(m.inbox_seen_unavailable())).toBeNull();
  },
};

const rejectedCursor = 'opaque.signed+rejected/cursor==';
let restartRequests: (string | undefined)[] = [];

function RejectedContinuationExample({ failedReset = false }: { failedReset?: boolean }) {
  const loadPage = useMemo(() => {
    restartRequests = [];
    let firstPages = 0;
    return async (query: InboxPageQuery): Promise<InboxPage> => {
      if (query.kind) return readInboxPage({ data: query });
      restartRequests.push(query.cursor);
      if (query.cursor !== undefined)
        return { signedIn: true, state: 'unavailable', failure: { status: 409, retryAfter: '1' } };
      firstPages++;
      if (failedReset && firstPages === 2)
        return { signedIn: true, state: 'unavailable', failure: { status: 503, retryAfter: '1' } };
      // Illustrative IO sequence over existing fixture rows; no native cursor rejection is claimed.
      const page = await readInboxPage({ data: { selection: query.selection } });
      if (!page.signedIn || page.state !== 'ready') return page;
      const index = firstPages === 1 ? 0 : 1;
      return readyInboxPage(
        page.items.slice(index, index + 1).map((item) => ({ ...item, unread: false })),
        firstPages === 1 ? rejectedCursor : null,
        page.viewer.accountId,
        query.selection,
      );
    };
  }, [failedReset]);
  return (
    <PatternStory visitor="Signed In" path="/inbox?fixture=mixed">
      <InboxPageView loadPage={loadPage} content={inboxContent} />
    </PatternStory>
  );
}

const restartParameters = {
  docs: {
    description: {
      story:
        'Actual Inbox page with illustrative rejected-continuation IO and existing mixed fixture rows. Uses shared locale/theme globals; review at phone390 and desktop1280. Native, runtime and visual proof remain separate.',
    },
  },
};

async function rejectedContinuation({ canvasElement }: { canvasElement: HTMLElement }) {
  const main = within(await inboxMain(canvasElement));
  await main.findByRole('list', { name: m.inbox_heading() });
  await expect(main.queryByRole('button', { name: m.inbox_start_first_page() })).toBeNull();
  const loadMore = await main.findByRole('button', { name: m.inbox_next_page() });
  await waitFor(() => expect(loadMore).toBeEnabled());
  await userEvent.click(loadMore);
  const status = (await main.findByText(m.inbox_unavailable())).closest('section')!;
  await expect(status).toHaveAttribute('data-response-status', '409');
  await expect(main.queryByRole('list', { name: m.inbox_heading() })).toBeNull();
  await expect(main.queryByText(m.inbox_empty())).toBeNull();
  const retry = main.getByRole('button', { name: m.inbox_retry() });
  const restart = main.getByRole('button', { name: m.inbox_start_first_page() });
  await expect(retry).toHaveAttribute('aria-disabled', 'true');
  await expect(restart).toBeDisabled();
  await waitFor(() => expect(retry).not.toHaveAttribute('aria-disabled', 'true'), { timeout: 5000 });
  await expect(restart).toBeEnabled();
  await expect(restartRequests).toEqual([undefined, rejectedCursor]);
}

export const RejectedContinuation: Story = {
  name: 'Rejected continuation with separate first-page choice',
  parameters: restartParameters,
  render: () => <RejectedContinuationExample />,
  play: async (context) => {
    await rejectedContinuation(context);
    const main = within(await inboxMain(context.canvasElement));
    await userEvent.click(main.getByRole('button', { name: m.inbox_retry() }));
    await waitFor(() => expect(restartRequests).toEqual([undefined, rejectedCursor, rejectedCursor]));
    await expect(main.getByText(m.inbox_unavailable()).closest('section')).toHaveAttribute(
      'data-response-status',
      '409',
    );
    await waitFor(() => expect(main.getByRole('button', { name: m.inbox_start_first_page() })).toBeEnabled(), {
      timeout: 5000,
    });
    await expect(main.queryByRole('list', { name: m.inbox_heading() })).toBeNull();
  },
};

export const RestartAfterRejectedContinuation: Story = {
  name: 'Explicit first-page restart after rejection',
  parameters: restartParameters,
  render: () => <RejectedContinuationExample />,
  play: async (context) => {
    await rejectedContinuation(context);
    const main = within(await inboxMain(context.canvasElement));
    await userEvent.click(main.getByRole('button', { name: m.inbox_start_first_page() }));
    const list = within(await main.findByRole('list', { name: m.inbox_heading() }));
    await expect(list.getAllByRole('listitem').map((row) => row.getAttribute('data-notice-id'))).toEqual([
      '01a17a3b-0884-721b-91ef-d7ffd7bb5802',
    ]);
    await expect(restartRequests).toEqual([undefined, rejectedCursor, undefined]);
    await expect(main.queryByRole('button', { name: m.inbox_next_page() })).toBeNull();
    await expect(main.queryByRole('button', { name: m.inbox_start_first_page() })).toBeNull();
    await expect(main.queryByText(m.inbox_unavailable())).toBeNull();
  },
};

export const FirstPageRestartUnavailable: Story = {
  name: 'First-page restart unavailable, then deliberate retry',
  parameters: restartParameters,
  render: () => <RejectedContinuationExample failedReset />,
  play: async (context) => {
    await rejectedContinuation(context);
    const main = within(await inboxMain(context.canvasElement));
    await userEvent.click(main.getByRole('button', { name: m.inbox_start_first_page() }));
    const status = (await main.findByText(m.inbox_unavailable())).closest('section')!;
    await expect(status).toHaveAttribute('data-response-status', '503');
    await expect(main.queryByRole('list', { name: m.inbox_heading() })).toBeNull();
    await expect(main.queryByText(m.inbox_empty())).toBeNull();
    await expect(main.queryByRole('button', { name: m.inbox_start_first_page() })).toBeNull();
    const retry = main.getByRole('button', { name: m.inbox_retry() });
    await expect(retry).toHaveAttribute('aria-disabled', 'true');
    await waitFor(() => expect(retry).not.toHaveAttribute('aria-disabled', 'true'), { timeout: 5000 });
    await expect(restartRequests).toEqual([undefined, rejectedCursor, undefined]);
    await userEvent.click(retry);
    const list = within(await main.findByRole('list', { name: m.inbox_heading() }));
    await expect(list.getAllByRole('listitem').map((row) => row.getAttribute('data-notice-id'))).toEqual([
      '01a17a3b-0884-721b-91ef-d7ffd7bb5802',
    ]);
    await expect(restartRequests).toEqual([undefined, rejectedCursor, undefined, undefined]);
  },
};

function SeenInboxStory({ fixture, transition = false }: { fixture: string; transition?: boolean }) {
  useState(() => {
    inboxSeenRecoveryStory.commands = [];
  });
  return transition ? (
    <PatternStory visitor="Signed In" path={`/inbox?fixture=${fixture}`}>
      <SessionTransitionPage />
    </PatternStory>
  ) : (
    <InboxStory fixture={fixture} />
  );
}

export const SeenRetryAfterRecovery: Story = {
  name: 'Mark seen waits, then retries the original notice after pagination',
  render: () => <SeenInboxStory fixture="seen-wait" />,
  play: async ({ canvasElement }) => {
    const view = within(canvasElement);
    await inboxNoticeList(canvasElement);
    await userEvent.click(view.getByRole('button', { name: m.inbox_triage_mark() }));
    const status = (await view.findByText(m.inbox_seen_unavailable())).closest('section')!;
    await expect(status).toHaveAttribute('data-response-status', '429');
    await expect(status).toHaveAttribute('data-response-code', 'rate_limited');
    await expect(status).toHaveAttribute('data-retry-after', '2');
    await within(status).findByText(m.inbox_seen_rate_limited());
    await within(status).findByText(m.settings_retry_wait());
    const retry = within(status).getByRole('button', { name: m.inbox_seen_retry() });
    await expect(retry).toBeDisabled();
    retry.click();
    await expect(inboxSeenRecoveryStory.commands).toHaveLength(1);
    const original = inboxSeenRecoveryStory.commands[0];
    await userEvent.click(view.getByRole('button', { name: m.inbox_next_page() }));
    await waitFor(() => expect(view.queryByRole('button', { name: m.inbox_next_page() })).toBeNull());
    await waitFor(() => expect(retry).toBeEnabled(), { timeout: 5000 });
    // Expiry and page reads must not replay an uncertain write.
    await expect(inboxSeenRecoveryStory.commands).toHaveLength(1);
    await userEvent.click(retry);
    await waitFor(() => expect(view.queryByText(m.inbox_seen_unavailable())).toBeNull());
    await expect(inboxSeenRecoveryStory.commands).toEqual([original, original]);
    await expect(await inboxNoticeList(canvasElement)).toBeVisible();
  },
};

export const SeenUnavailable: Story = {
  name: 'Mark seen unavailable without a native wait',
  render: () => <SeenInboxStory fixture="seen-unavailable" />,
  play: async ({ canvasElement }) => {
    const view = within(canvasElement);
    await inboxNoticeList(canvasElement);
    await userEvent.click(view.getByRole('button', { name: m.inbox_triage_mark() }));
    const status = (await view.findByText(m.inbox_seen_unavailable())).closest('section')!;
    await expect(status).toHaveAttribute('data-response-status', '503');
    await expect(status).toHaveAttribute('data-response-code', 'deadline_exceeded');
    await expect(within(status).getByRole('button', { name: m.inbox_seen_retry() })).toBeEnabled();
    await expect(within(status).queryByText(m.settings_retry_wait())).toBeNull();
    await expect(view.queryByText(m.inbox_preparing())).toBeNull();
    await expect(await inboxNoticeList(canvasElement)).toBeVisible();
  },
};

export const SeenClosed: Story = {
  name: 'Mark seen closed after a readable Inbox',
  render: () => <SeenInboxStory fixture="seen-closed" />,
  play: async ({ canvasElement }) => {
    const view = within(canvasElement);
    await inboxNoticeList(canvasElement);
    await userEvent.click(view.getByRole('button', { name: m.inbox_triage_mark() }));
    const status = (await view.findByText(m.inbox_seen_closed())).closest('section')!;
    await expect(status).toHaveAttribute('data-response-code', 'platform_closed');
    await expect(await inboxNoticeList(canvasElement)).toBeVisible();
  },
};

export const SeenDenied: Story = {
  name: 'Mark seen denied after a readable Inbox',
  render: () => <SeenInboxStory fixture="seen-denied" />,
  play: async ({ canvasElement }) => {
    const view = within(canvasElement);
    await inboxNoticeList(canvasElement);
    await userEvent.click(view.getByRole('button', { name: m.inbox_triage_mark() }));
    const status = (await view.findByText(m.inbox_seen_denied())).closest('section')!;
    await expect(status).toHaveAttribute('data-response-status', '403');
    await expect(status).toHaveAttribute('data-response-code', 'forbidden');
    await expect(view.queryByText(m.inbox_seen_closed())).toBeNull();
  },
};

export const SeenViewerBecomesUnknown: Story = {
  name: 'Viewer changes while mark seen is waiting',
  render: () => <SeenInboxStory fixture="seen-wait" transition />,
  play: async ({ canvasElement }) => {
    const view = within(canvasElement);
    const main = within(await inboxMain(canvasElement));
    await main.findByRole('list', { name: m.inbox_heading() });
    await userEvent.click(main.getByRole('button', { name: m.inbox_triage_mark() }));
    await main.findByText(m.inbox_seen_rate_limited());
    await userEvent.click(view.getByRole('button', { name: 'Session becomes unknown' }));
    await main.findByText(m.inbox_loading());
    await expect(main.queryByRole('list', { name: m.inbox_heading() })).toBeNull();
    await expect(main.queryByText(m.inbox_seen_unavailable())).toBeNull();
    await expect(main.queryByRole('button', { name: m.inbox_seen_retry() })).toBeNull();
    await expect(inboxSeenRecoveryStory.commands).toHaveLength(1);
  },
};

export const SeenDeniedAccessRecovery: Story = {
  name: 'Default Inbox denied mark-seen recovery checks current access without replaying the mutation and preserves the exact unresolved marker for deliberate retry',
  tags: ['!dev'],
  parameters: {
    docs: {
      description: {
        story:
          'Default Inbox route and PageStory with the existing illustrative session RPC and fake native-response transport. Covers access reads, original marker retry, native Retry-After and signed-out retirement. Source regression only; native, browser and visual verification remain with integration.',
      },
    },
  },
  beforeEach: () => {
    inboxSeenRecoveryStory.commands = [];
    inboxSeenAccessStory.pageReads = 0;
    inboxSeenAccessStory.sessionReads = 0;
    const sessions = env.SESSIONS as unknown as { get(id: unknown): { signedIn(): Promise<unknown> } };
    const original = sessions.get;
    sessions.get = (id) => {
      const existing = original.call(sessions, id);
      return {
        ...existing,
        signedIn: () => {
          inboxSeenAccessStory.sessionReads++;
          return existing.signedIn();
        },
      };
    };
    return () => {
      sessions.get = original;
    };
  },
  render: () => <InboxStory fixture="seen-access-recovery" />,
  play: async ({ canvasElement }) => {
    const main = within(await inboxMain(canvasElement));
    await main.findByRole('list', { name: m.inbox_heading() });
    await userEvent.click(main.getByRole('button', { name: m.inbox_triage_mark() }));
    const status = (await main.findByText(m.inbox_seen_denied())).closest('section')!;
    await expect(status).toHaveAttribute('data-response-status', '403');
    await expect(status).toHaveAttribute('data-response-code', 'forbidden');
    await expect(status).toHaveAttribute('data-retry-after', '2');
    await within(status).findByText(m.inbox_seen_unavailable());
    await within(status).findByText(m.inbox_seen_readable());
    await expect(main.queryByText(m.inbox_empty())).toBeNull();
    const rows = await main.findByRole('list', { name: m.inbox_heading() });
    await expect(noticeLink(rows, recordedThread.thread.title)).toHaveAttribute('href', recordedPostHref());
    await expect(rows.querySelector('[data-unread="true"]')).not.toBeNull();
    await expect(inboxSeenRecoveryStory.commands).toHaveLength(1);
    const original = inboxSeenRecoveryStory.commands[0]!;
    await expect(original.through).toBe('01a17a3b-0884-721b-91ef-d7ffd7bb5801');
    await expect(JSON.parse(original.key!)).toMatch(/^[0-9a-f-]{36}$/i);
    const sessionReads = inboxSeenAccessStory.sessionReads;
    const access = within(status).getByRole('button', { name: m.inbox_check_access() });
    await expect(access).toBeDisabled();
    access.click();
    await expect(inboxSeenAccessStory.pageReads).toBe(1);
    await expect(inboxSeenAccessStory.sessionReads).toBe(sessionReads);
    await waitFor(() => expect(access).toBeEnabled(), { timeout: 5000 });
    await expect(inboxSeenRecoveryStory.commands).toEqual([original]);
    await expect(inboxSeenAccessStory.pageReads).toBe(1);
    await expect(inboxSeenAccessStory.sessionReads).toBe(sessionReads);

    // A current native read denial retires rows; refreshing a session does not grant permission or mark seen.
    await userEvent.click(access);
    await main.findByText(m.inbox_read_denied());
    await waitFor(() => expect(access).toBeEnabled());
    await expect(inboxSeenAccessStory.sessionReads).toBe(sessionReads + 1);
    await expect(inboxSeenAccessStory.pageReads).toBe(2);
    await expect(inboxSeenRecoveryStory.commands).toEqual([original]);
    await expect(main.queryByRole('list', { name: m.inbox_heading() })).toBeNull();
    await expect(main.queryByText(m.inbox_empty())).toBeNull();
    await expect(status).toHaveAttribute('data-response-code', 'forbidden');
    await expect(within(status).queryByRole('button', { name: m.inbox_seen_retry() })).toBeNull();
    await within(status).findByText(m.inbox_seen_access_checked());

    // A readable current page still leaves the failed marker unresolved, with a separate deliberate action.
    await userEvent.click(access);
    await main.findByRole('list', { name: m.inbox_heading() });
    const markerRetry = await within(status).findByRole('button', { name: m.inbox_seen_retry() });
    await expect(inboxSeenAccessStory.sessionReads).toBe(sessionReads + 2);
    await expect(inboxSeenAccessStory.pageReads).toBe(3);
    await expect(inboxSeenRecoveryStory.commands).toEqual([original]);
    await expect(status).toHaveAttribute('data-response-code', 'forbidden');
    await within(status).findByText(m.inbox_seen_denied());
    await userEvent.click(markerRetry);
    await within(status).findByText(m.inbox_seen_rate_limited());
    await expect(inboxSeenRecoveryStory.commands).toEqual([original, original]);
    await expect(inboxSeenAccessStory.pageReads).toBe(3);
    await expect(access).toBeDisabled();
    const retry = within(status).getByRole('button', { name: m.inbox_seen_retry() });
    await expect(retry).toBeDisabled();
    access.click();
    retry.click();
    await expect(inboxSeenRecoveryStory.commands).toEqual([original, original]);
    await waitFor(() => expect(access).toBeEnabled(), { timeout: 5000 });
    await expect(retry).toBeEnabled();
    await expect(inboxSeenAccessStory.pageReads).toBe(3);
    await expect(inboxSeenAccessStory.sessionReads).toBe(sessionReads + 2);
    await expect(inboxSeenRecoveryStory.commands).toEqual([original, original]);

    // Exercise the real viewer boundary through the installed session query, without a replacement view.
    const path = `/${getLocale()}/inbox?fixture=seen-access-recovery`;
    setStoryRequestContext({ visitor: 'Signed Out', url: path });
    await userEvent.click(access);
    const signIn = await main.findByRole('link', { name: m.inbox_sign_in() });
    await expect(signIn).toHaveAttribute('href', `/auth/sign-in?return_to=${encodeURIComponent(path)}`);
    await expect(main.queryByRole('list', { name: m.inbox_heading() })).toBeNull();
    await expect(main.queryByText(m.inbox_seen_unavailable())).toBeNull();
    await expect(main.queryByRole('button', { name: m.inbox_seen_retry() })).toBeNull();
    await expect(main.queryByText(m.inbox_empty())).toBeNull();
    await expect(inboxSeenAccessStory.pageReads).toBe(3);
    await expect(inboxSeenRecoveryStory.commands).toEqual([original, original]);
  },
};

export const TriageJourney = {
  ...triageJourney,
  name: 'Unread triage and deliberate acknowledgement',
  tags: ['interaction'],
  parameters: {
    docs: {
      description: { story: 'Walk through the routed inbox with recorded notice activity and selection changes.' },
    },
  },
};

export const ConfirmedLoadedReconciliation = {
  ...confirmedLoadedReconciliation,
  name: 'Confirmed marker reconciles retained loaded notices',
  tags: ['interaction'],
  parameters: {
    docs: {
      description: {
        story: 'Controls the native marker response and readback while the Inbox query and session remain connected.',
      },
    },
  },
};

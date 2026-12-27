import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, userEvent, waitFor, within } from 'storybook/test';
import { InboxVisit } from './inbox-visit';
import { inboxContent } from '../../../inbox/adapters/presentation';
import { m } from '../../../paraglide/messages.js';
import { getLocale } from '../../../paraglide/runtime.js';
import { PageStory } from '../../page';
import { openWatchGroup } from './watch.interaction';
import { inboxTriageStory, inboxTriageVisit, inboxStoryRecipient } from '../../../kernel/fake/notifications';
import recordedWatch from '../../../kernel/recorded/notifications-inbox-thread-watch.json';
import recordedThread from '../../../kernel/recorded/thread.json';

const meta = {
  title: 'Account/Inbox/Inbox Consumption',
  id: 'pages-account-inbox-consumption',
  beforeEach: inboxTriageVisit,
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
  const delivery = watch.getByTitle(m.rw_messages_delivery());
  await userEvent.click(delivery);
  delivery.focus();
  await userEvent.tab();
  await expect(watch.getByRole('link', { name: m.inbox_notice_detail_heading() })).toHaveFocus();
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

export const KeyboardReturn: Story = {
  render: () => <InboxStory fixture="keyboard-return" />,
  play: async ({ canvasElement }) => {
    const view = within(canvasElement);
    const { id, title, firstPost } = recordedThread.thread;
    const watchLink = { name: (name: string) => name.startsWith(title) };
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
    const notice = destination.closest<HTMLElement>('[data-notice-id]')!;
    await expect(notice).toHaveAttribute('data-actor-id', firstPost.authorId);
    const identity = notice.querySelector('[data-notice-byline]')!;
    await expect(identity).toHaveTextContent('Mira Okabe @mira');
    const portrait = (element: Element) => {
      const fallback = element.querySelector('[data-slot="avatar-fallback"]')!;
      return [fallback.textContent, getComputedStyle(fallback).backgroundColor];
    };
    const sender = portrait(notice);
    await userEvent.keyboard('{Enter}');
    await view.findByRole('heading', { level: 1, name: title });
    const opening = () => canvasElement.querySelector<HTMLElement>(`#post-${firstPost.id}`)!;
    await waitFor(() => expect(opening()).toBeVisible(), { timeout: 8_000 });
    const profile = within(opening()).getByRole('link', { name: 'Mira Okabe @mira' });
    await expect(profile).toHaveAttribute('href', `/${getLocale()}/@mira`);
    await expect(portrait(profile)).toEqual(sender);

    window.history.back();
    await view.findByText(m.inbox_return_notice_restored());
    const returnedList = await view.findByRole('list', { name: m.inbox_heading() });
    const row = within(returnedList).getByRole('listitem');
    await expect(unread()).toHaveAttribute('aria-pressed', 'true');
    await expect(within(row).getByRole('link', watchLink)).toHaveAttribute('href', href);
    await expect(portrait(row)).toEqual(sender);
    await expect(within(row).getByRole('button', { name: m.inbox_notice_mark_seen() })).toHaveFocus();
  },
};

export const UnknownCommandRecovery: Story = {
  name: 'Unknown command then exact original recovery',
  render: () => <InboxVisit fixture="watch-recovery" />,
  play: async ({ canvasElement }) => {
    const view = within(canvasElement);
    const list = await view.findByRole('list', { name: m.inbox_heading() });
    const watch = await openWatchGroup(list);
    const row = watch.getByRole('button', { name: m.inbox_notice_mark_seen() }).closest('[data-notice-id]');
    if (!(row instanceof HTMLElement)) throw new Error('Missing watched notification');
    const id = row.dataset.noticeId!;
    const mention = list.querySelector('[data-kind="mention"]');
    await expect(mention).toHaveAttribute('data-unread', 'true');
    await userEvent.click(within(row).getByRole('button', { name: m.inbox_notice_mark_seen() }));
    await within(row).findByText(m.inbox_notice_seen_unknown());
    await expect(row).toHaveAttribute('data-unread', 'true');
    await expect(inboxTriageStory.writes).toHaveLength(1);
    const original = inboxTriageStory.writes[0]!;
    await expect(original.through).toBe(`/v1/accounts/${inboxStoryRecipient}/notifications/${id}:markSeen`);
    await expect(original.key).toBeTruthy();
    const summary = within(list).getByText('Reading together', { selector: 'summary bdi' });
    await userEvent.click(summary);
    await expect(row).not.toBeVisible();
    const find = view.getByRole('button', { name: m.rwnoticeseen_find() });
    find.focus();
    await userEvent.keyboard('{Enter}');
    await expect(row).toBeVisible();
    await expect(within(row).getByRole('button', { name: m.inbox_notice_seen_retry() })).toHaveFocus();
    await expect(inboxTriageStory.writes).toHaveLength(1);
    await userEvent.keyboard('{Enter}');
    await within(row).findByText(m.inbox_notice_marked_seen());
    await expect(row).toHaveAttribute('data-unread', 'false');
    await expect(mention).toHaveAttribute('data-unread', 'true');
    await expect(view.queryByRole('button', { name: m.rwnoticeseen_find() })).toBeNull();
    await expect(inboxTriageStory.writes).toHaveLength(2);
    await expect(inboxTriageStory.writes[1]).toEqual(original);
  },
};

export const ObservationRecovery: Story = {
  name: 'Validated receipt then failed page observation',
  render: () => <InboxStory fixture="observation-recovery" />,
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

export const OneItemAcknowledgement: Story = {
  name: 'One-item acknowledgement of recorded thread_watch',
  render: () => <InboxStory fixture="thread-watch" />,
  play: async ({ canvasElement }) => {
    const view = within(canvasElement);
    const list = await view.findByRole('list', { name: m.inbox_heading() });
    const watch = await openWatchGroup(list);
    await userEvent.click(watch.getByRole('button', { name: m.inbox_notice_mark_seen() }));
    await watch.findByText(m.inbox_notice_marked_seen());
    await expect(inboxTriageStory.writes).toHaveLength(1);
  },
};

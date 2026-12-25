import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, userEvent, waitFor, within } from 'storybook/test';
import { inboxNoticeStoryIds, inboxTriageStory, inboxStoryRecipient } from '../../../kernel/fake/notifications';
import { getLocale } from '../../../paraglide/runtime.js';
import { m } from '../../../paraglide/messages.js';
import { InboxVisit } from './inbox-visit';

const meta = {
  title: 'Account/Inbox/Inbox Update Triage',
  id: 'pages-account-inbox-update-triage',
  tags: ['interaction'],
  parameters: { layout: 'fullscreen' },
} satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;

async function markOne(canvasElement: HTMLElement) {
  const canvas = within(canvasElement);
  const list = await canvas.findByRole('list', { name: m.inbox_heading() });
  const [chosen, other] = Array.from(list.querySelectorAll<HTMLElement>('[data-notice-id][data-unread=true]')).filter(
    (row) => !row.closest('details:not([open])'),
  );
  if (!chosen || !other) throw new Error('Expected two visible unread notices');
  const id = chosen.dataset.noticeId!;
  await userEvent.click(within(chosen).getByRole('button', { name: m.inbox_notice_mark_seen() }));
  await within(chosen).findByText(m.inbox_notice_marked_seen());
  await expect(other).toHaveAttribute('data-unread', 'true');
  await expect(inboxTriageStory.writes).toHaveLength(1);
  await expect(inboxTriageStory.writes[0]?.through).toBe(
    `/v1/accounts/${inboxStoryRecipient}/notifications/${id}:markSeen`,
  );
  return id;
}

export const MixedWithPrevious: Story = {
  render: () => <InboxVisit fixture="large-inbox" />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const id = await markOne(canvasElement);
    const chosen = () => canvasElement.querySelector(`[data-notice-id="${id}"]`);
    await userEvent.click(canvas.getByRole('button', { name: m.inbox_next_page() }));
    await waitFor(() => expect(chosen()).toBeNull());
    await userEvent.click(await canvas.findByRole('button', { name: m.inbox_previous_page() }));
    await waitFor(() => expect(chosen()).toHaveAttribute('data-unread', 'false'));
    await expect(inboxTriageStory.writes).toHaveLength(1);
  },
};

export const Mixed: Story = {
  render: () => <InboxVisit fixture="mixed" />,
  play: async ({ canvasElement }) => {
    await markOne(canvasElement);
  },
};

export const Sparse: Story = {
  render: () => <InboxVisit fixture="sparse-unread" />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await canvas.findByText(m.inbox_selection_sparse());
    const next = canvas.getByRole('button', { name: m.inbox_next_page() });
    next.focus();
    await userEvent.keyboard('{Enter}');
    await canvas.findByRole('list', { name: m.inbox_heading() });
  },
};

export const ReportWithheld: Story = {
  render: () => <InboxVisit fixture="report-unavailable" />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const list = await canvas.findByRole('list', { name: m.inbox_heading() });
    const link = within(list).getByRole('link', { name: (name) => name.startsWith(m.inbox_notice_report_dismissed()) });
    await expect(link).toHaveAttribute(
      'href',
      `/${getLocale()}/moderation/reports/01a17a3b-0884-721b-91ef-d7ffd7bb58f3`,
    );
    await expect(list.querySelector('[data-actor-id]')).toBeNull();
  },
};

export const Unavailable: Story = {
  render: () => <InboxVisit fixture="unavailable-operation" />,
  play: async ({ canvasElement }) => {
    await within(canvasElement).findByText(m.inbox_unavailable());
  },
};

export const Uncertain: Story = {
  render: () => <InboxVisit fixture="triage-journey" />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(await canvas.findByRole('button', { name: m.inbox_next_page() }));
    const action = await canvas.findByRole('button', { name: m.inbox_notice_mark_seen() });
    const row = action.closest<HTMLElement>('[data-notice-id]')!;
    await expect(row).toHaveAttribute('data-notice-id', inboxNoticeStoryIds.reportOutcome);
    await userEvent.click(action);
    await within(row).findByText(m.inbox_notice_seen_unknown());
    await userEvent.click(within(row).getByRole('button', { name: m.inbox_notice_seen_retry() }));
    await within(row).findByText(m.inbox_notice_marked_seen());
    await expect(inboxTriageStory.writes).toHaveLength(2);
    await expect(inboxTriageStory.writes[0]?.key).toBeTruthy();
    await expect(inboxTriageStory.writes[1]).toEqual(inboxTriageStory.writes[0]);
  },
};

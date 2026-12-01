import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, within } from 'storybook/test';
import { inboxNoticeStoryIds } from '../../../kernel/fake/notifications';
import { m } from '../../../paraglide/messages.js';
import { PageStory } from '../../page';

const meta = {
  title: 'Account/Inbox/Notice Details',
  parameters: { layout: 'fullscreen' },
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

export const Reply: Story = {
  render: () => <PageStory visitor="Signed In" path={`/inbox/notice?noticeId=${inboxNoticeStoryIds.reply}`} />,
  play: async ({ canvasElement }) => {
    const view = within(canvasElement);
    await expect(await view.findByRole('heading', { level: 1, name: 'A useful update summary' })).toBeVisible();
    await expect(view.getByText('@momo')).toBeVisible();
    await expect(view.getByRole('link', { name: m.inbox_notice_open_destination() })).toHaveAttribute(
      'href',
      expect.stringContaining('#post-'),
    );
    await expect(view.getByRole('button', { name: m.inbox_notice_mark_seen() })).toBeEnabled();
  },
};

export const ReportOutcome: Story = {
  render: () => (
    <PageStory
      visitor="Signed In"
      path={`/inbox/notice?noticeId=${inboxNoticeStoryIds.reportOutcome}&selection=unread&cursor=inbox%2F2%2B`}
    />
  ),
  play: async ({ canvasElement }) => {
    const view = within(canvasElement);
    await expect(await view.findByRole('heading', { level: 1, name: m.inbox_notice_report_actioned() })).toBeVisible();
    await expect(view.getByText(m.inbox_notice_target_unavailable())).toBeVisible();
    await expect(view.getByRole('link', { name: m.inbox_notice_open_destination() })).toHaveAttribute(
      'href',
      expect.stringContaining('/moderation/reports/'),
    );
    const back = view.getByRole('link', { name: m.inbox_notice_back() });
    await expect(back).toHaveAttribute('href', expect.stringContaining('selection=unread&cursor=inbox%2F2%2B'));
    await expect(view.getByRole('button', { name: m.inbox_notice_mark_seen() })).toBeEnabled();
  },
};

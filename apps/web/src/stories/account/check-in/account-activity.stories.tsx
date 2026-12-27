import type { Meta, StoryObj } from '@storybook/react-vite';
import { prepareStoryServerRequests } from '../../../../.storybook/react-start';
import { PageStory } from '../../page';
import { prepareAccountActivity } from '../../../kernel/fake/account-activity';
import { expect, within, waitFor } from 'storybook/test';
import { m } from '../../../paraglide/messages.js';
import { checkInSubject, prepareCheckInFixture } from '../../../kernel/fake/check-in';
import { exampleAccountId } from '../../../kernel/fake/settings-account';
import { AccountHandoffPreview } from '../security/account-example';
import { accountHandoff } from '../settings/account-identity.interaction';

const meta = {
  title: 'Account/Check-in/Account activity',
  id: 'account-activity',
  ...(accountHandoff.beforeEach ? { beforeEach: accountHandoff.beforeEach } : {}),
  parameters: {
    layout: 'fullscreen',
    admitted: ['achievements', 'checkin_global_xp', 'checkin_realm_xp', 'contribution_progress'],
  },
} satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;

function prepareActivity() {
  const requests = prepareStoryServerRequests();
  const activity = prepareAccountActivity();
  const daily = prepareCheckInFixture('reconciled')();
  return () => {
    daily();
    activity();
    requests();
  };
}

function route(path: string) {
  return () => (
    <AccountHandoffPreview>
      <PageStory
        visitor="Signed In"
        credentialMode="session"
        accountId={exampleAccountId}
        prepareSessionOnEntry
        path={path}
        prepareFixture={prepareActivity}
      />
    </AccountHandoffPreview>
  );
}

export const Daily: Story = { render: route('/check-in') };
export const Settings: Story = { render: route('/settings#account') };
export const Inbox: Story = { render: route('/inbox?selection=all') };
export const InboxPages: Story = {
  name: 'Return from achievement proof to older unread notifications',
  render: route('/inbox?selection=all&fixture=sparse-unread'),
};
export const Earned: Story = { render: route('/achievements') };

// The claim is recorded, but its response fails. A new current read confirms the crossing and refreshes the open list.
export const RecordedAfterInterruption: Story = {
  render: route('/check-in'),
  play: async ({ canvas, userEvent }) => {
    const global = within(await canvas.findByRole('region', { name: m.checkin_global() }));
    await expect(await global.findByText(m.checkin_xp({ level: 1, xp: 75 }))).toBeVisible();
    await userEvent.click(global.getByRole('button', { name: m.checkin_history() }));
    await expect(await global.findAllByRole('listitem')).toHaveLength(3);
    await userEvent.click(global.getByRole('button', { name: m.checkin_action() }));
    const subject = await global.findByRole('combobox', { name: m.checkin_subject() });
    await waitFor(() => expect(subject).toBeEnabled());
    await userEvent.type(subject, '/subjects/' + checkInSubject);
    await userEvent.click(await within(subject.ownerDocument.body).findByRole('option', { name: /The Little Prince/ }));
    await userEvent.click(global.getByRole('button', { name: m.checkin_claim() }));
    await expect(await global.findByText(m.checkin_task_complete())).toBeVisible();
    await expect(global.getByText(m.checkin_xp({ level: 2, xp: 100 }))).toBeVisible();
    await expect(global.getByRole('progressbar')).toHaveAttribute('aria-valuemin', '100');
    await waitFor(() => expect(global.getAllByRole('listitem')).toHaveLength(4));
    await expect(global.queryByText(m.checkin_unavailable())).toBeNull();
    await expect(global.queryByRole('button', { name: m.checkin_claim() })).toBeNull();
  },
};

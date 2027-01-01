import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, userEvent, within } from 'storybook/test';
import { PageStory } from '../../page';
import { applicant, nominee, prepareAdmissions } from '../../support/realm-admissions';
import {
  interfaceRealmAddress,
  interfaceRealmId,
  interfaceRealmTitle,
} from '../../../kernel/fake/realm-home-interface';
import { realmSettingsOwnerId } from '../../../kernel/fake/realm-home-interface-settings';
import { m } from '../../../paraglide/messages.js';

const meta = {
  title: 'Realms/Membership/Requests and invitations',
  id: 'realms-admissions',
  parameters: { layout: 'fullscreen' },
} satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;
const byId = '/realms/' + interfaceRealmId;
const named = '/realms/by-address/' + interfaceRealmAddress;
const manager = prepareAdmissions('manager');
const owner = prepareAdmissions('owner');
const applicantVisit = prepareAdmissions('applicant');
const invitation = prepareAdmissions('invitee');
const guest = prepareAdmissions('guest');
const unlisted = prepareAdmissions('unlisted');

export const ListedIntroduction: Story = {
  render: () => <PageStory path={named} visitor="Signed Out" prepareFixture={guest} />,
  play: async ({ canvasElement }) => {
    const main = within(await within(canvasElement).findByRole('main'));
    await expect(await main.findByRole('heading', { name: interfaceRealmTitle })).toBeVisible();
    await expect(await main.findByRole('link', { name: m.account_sign_in() })).toBeVisible();
  },
};
export const RequestByAddress: Story = {
  render: () => (
    <PageStory
      path={named}
      visitor="Signed In"
      accountId={applicant}
      credentialMode="session"
      prepareFixture={applicantVisit}
    />
  ),
  play: async ({ canvasElement }) => {
    const view = within(canvasElement);
    await expect(await view.findByRole('button', { name: m.realm_entry_apply() })).toBeEnabled();
  },
};
export const PendingRequest: Story = {
  render: () => (
    <PageStory
      path={byId}
      visitor="Signed In"
      accountId={applicant}
      credentialMode="session"
      prepareFixture={unlisted}
    />
  ),
  play: async ({ canvasElement }) => {
    const view = within(canvasElement);
    await userEvent.type(
      await view.findByRole('textbox', { name: m.realm_entry_message() }),
      'I read the Korean and English editions.',
    );
    await userEvent.click(view.getByRole('button', { name: m.realm_entry_apply() }));
    await expect(await view.findByRole('button', { name: m.realm_claim_withdraw() })).toBeVisible();
  },
};
export const HiddenInvitation: Story = {
  render: () => (
    <PageStory
      path={byId}
      visitor="Signed In"
      accountId={applicant}
      credentialMode="session"
      prepareFixture={invitation}
    />
  ),
  play: async ({ canvasElement }) => {
    const view = within(canvasElement);
    await expect(await view.findByRole('button', { name: m.realm_entry_accept() })).toBeVisible();
    await expect(view.queryByText(/last Saturday/)).toBeNull();
  },
};
const managers = () => (
  <PageStory
    path={byId + '/manage?section=community'}
    visitor="Signed In"
    accountId={realmSettingsOwnerId}
    credentialMode="session"
    prepareFixture={manager}
  />
);
export const ReviewRequest: Story = {
  render: managers,
  play: async ({ canvasElement }) => {
    const view = within(canvasElement);
    await userEvent.click(await view.findByRole('link', { name: m.realm_members_heading() }));
    await userEvent.click(await view.findByText(m.realm_entry_queue()));
    await userEvent.click(await view.findByRole('button', { name: m.realm_entry_approve() }));
    const group = within(await view.findByRole('group', { name: m.realm_entry_approve() }));
    await expect(group.getByRole('button', { name: m.container_lifecycle_confirm() })).toHaveFocus();
  },
};
export const ApproveRequest: Story = {
  render: managers,
  play: async ({ canvasElement }) => {
    const view = within(canvasElement);
    await userEvent.click(await view.findByRole('link', { name: m.realm_members_heading() }));
    await userEvent.click(await view.findByText(m.realm_entry_queue()));
    const queue = within(await view.findByRole('region', { name: m.realm_entry_queue() }));
    await userEvent.click(await queue.findByRole('button', { name: m.realm_entry_approve() }));
    const group = within(await queue.findByRole('group', { name: m.realm_entry_approve() }));
    await userEvent.click(group.getByRole('button', { name: m.container_lifecycle_confirm() }));
    await expect(await queue.findByText(m.realm_entry_approved())).toBeVisible();
    await expect(await queue.findByText(m.realm_members_current(), {}, { timeout: 4000 })).toBeVisible();
    await expect(queue.queryByRole('button', { name: m.realm_members_check_status() })).toBeNull();
  },
};
function interruptedAdmission(outcome: 'withdrawn' | 'unknown' | 'applied'): Story {
  const personal = outcome === 'applied';
  return {
    loaders: [
      async () => {
        const interruption = { outcome, checks: 0, keys: [] as string[] };
        return { interruption, prepare: prepareAdmissions(personal ? 'unlisted' : 'manager', interruption) };
      },
    ],
    render: (_args, { loaded }) => (
      <PageStory
        path={personal ? byId : byId + '/manage?section=community'}
        visitor="Signed In"
        accountId={personal ? applicant : realmSettingsOwnerId}
        credentialMode="session"
        prepareFixture={loaded.prepare}
      />
    ),
    play: async ({ canvasElement, loaded: { interruption } }) => {
      const view = within(canvasElement);
      if (personal) {
        await userEvent.click(await view.findByRole('button', { name: m.realm_entry_apply() }));
        await expect(await view.findByRole('button', { name: m.realm_claim_withdraw() })).toBeVisible();
      } else {
        await userEvent.click(await view.findByRole('link', { name: m.realm_members_heading() }));
        await userEvent.click(await view.findByText(m.realm_entry_queue()));
        const queue = within(await view.findByRole('region', { name: m.realm_entry_queue() }));
        await userEvent.click(await queue.findByRole('button', { name: m.realm_entry_approve() }));
        await userEvent.click(await queue.findByRole('button', { name: m.container_lifecycle_confirm() }));
        if (outcome === 'withdrawn') {
          await expect(await queue.findByText(m.realm_entry_empty())).toBeVisible();
          await expect(queue.queryByText(m.realm_entry_approved())).toBeNull();
        } else {
          await userEvent.click(await queue.findByRole('button', { name: m.realm_membership_command_retry() }));
          await expect(await queue.findByText(m.realm_entry_approved())).toBeVisible();
          await expect(interruption.keys).toHaveLength(2);
          await expect(interruption.keys[1]).toBe(interruption.keys[0]);
          return;
        }
      }
      await expect(await view.findByText(m.realm_book_label_uncertain())).toBeVisible();
      await expect(view.queryByRole('button', { name: m.realm_membership_command_retry() })).toBeNull();
      await expect(interruption.checks).toBe(1);
      await expect(interruption.keys).toHaveLength(1);
    },
  };
}
export const WithdrawnDuringApproval = interruptedAdmission('withdrawn');
export const RetryPendingApproval = interruptedAdmission('unknown');
export const UnconfirmedApplication = interruptedAdmission('applied');

export const InviteAccount: Story = {
  render: managers,
  play: async ({ canvasElement }) => {
    const view = within(canvasElement);
    await userEvent.click(await view.findByRole('link', { name: m.realm_members_heading() }));
    await userEvent.type(await view.findByLabelText(m.realm_bans_inspect_account()), nominee);
    await userEvent.keyboard('{Enter}');
    await expect(await view.findByRole('button', { name: m.realm_entry_invite() })).toBeVisible();
    await expect(view.getByRole('button', { name: m.realm_members_add_member() })).toBeVisible();
  },
};

export const OwnerInvitation: Story = {
  render: () => (
    <PageStory
      path={named}
      visitor="Signed In"
      accountId={realmSettingsOwnerId}
      credentialMode="session"
      prepareFixture={owner}
    />
  ),
  play: async ({ canvasElement }) => {
    const view = within(canvasElement);
    await expect(await view.findByRole('button', { name: m.realm_entry_accept() })).toBeVisible();
    await expect(await view.findByRole('link', { name: m.rw_realm_manage() })).toBeVisible();
    await expect(view.queryByRole('button', { name: m.realm_join() })).toBeNull();
  },
};
export const ReopenInvitation: Story = {
  render: HiddenInvitation.render!,
  play: async ({ canvasElement }) => {
    const view = within(canvasElement);
    await userEvent.click(await view.findByRole('button', { name: m.realm_entry_accept() }));
    await expect(await view.findByText(m.realm_entry_processing())).toBeVisible();
    await expect(view.queryByRole('button', { name: m.realm_membership_retry() })).toBeNull();
    await expect(await view.findByRole('button', { name: m.realm_joined() }, { timeout: 4000 })).toBeVisible();
  },
};

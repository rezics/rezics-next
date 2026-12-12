import { openResourceDetails } from '../../support/resource-details';
import type { Meta, StoryObj } from '@storybook/react-vite';
import {
  checkPendingReceipt,
  RealmClaimStatusExample,
  RealmClaimStatusRefreshExample,
} from './realm-claim-status.stories';
import { expect, within } from 'storybook/test';
import { m } from '../../../paraglide/messages.js';

const meta = {
  title: 'Realms/Claims/Claim Status Workflow',
  id: 'patterns-community-realm-claim-status',
  component: RealmClaimStatusExample,
  parameters: { layout: 'padded' },
} satisfies Meta<typeof RealmClaimStatusExample>;
export default meta;
type Story = StoryObj<typeof meta>;
export const Pending: Story = {
  args: { scenario: 'pending' },
  play: ({ canvasElement }) => checkPendingReceipt(canvasElement),
};
export const Approved: Story = { args: { scenario: 'approved' } };
export const Unrelated: Story = { args: { scenario: 'unrelated' } };
export const Unavailable: Story = { args: { scenario: 'unavailable' } };
export const Reload: Story = {
  args: { scenario: 'reload', receiptRecovery: true },
  play: async ({ canvasElement }) => {
    const view = within(canvasElement);
    await expect(await view.findByRole('link', { name: m.realm_claim_status_open() })).toBeVisible();
    await expect(view.queryByRole('button', { name: m.realm_claim_request() })).toBeNull();
  },
};
export const ObsoleteEpisode: Story = { args: { scenario: 'obsolete' } };
export const SessionWithheld: Story = { args: { scenario: 'withheld' } };
export const ReferenceDetails = {
  args: { scenario: 'pending' },
  play: async ({ canvasElement }) => {
    const panel = await openResourceDetails(canvasElement, m.community_management_details_claim_summary());
    await expect(panel.getByText(m.rwclaimvisit_reference_help())).toBeVisible();
  },
} satisfies Story;
export const GermanPendingDetails: Story = {
  args: { scenario: 'pending' },
  globals: { locale: 'de' },
  play: ReferenceDetails.play,
};
export const GermanApprovedDetails: Story = {
  args: { scenario: 'approved' },
  globals: { locale: 'de' },
  play: ReferenceDetails.play,
};
export const RightToLeft: Story = {
  args: { scenario: 'obsolete' },
  globals: {},
  render: (args) => (
    <div dir="rtl">
      <RealmClaimStatusExample {...args} />
    </div>
  ),
  play: ReferenceDetails.play,
};
export const RefreshBusy: Story = {
  render: () => <RealmClaimStatusRefreshExample />,
  play: async ({ canvasElement }) => {
    const view = within(canvasElement);
    await expect(await view.findByRole('button', { name: m.realm_claim_status_checking() })).toBeDisabled();
    await expect(view.getByRole('link', { name: m.realm_claim_status_back() })).toBeVisible();
    await expect(canvasElement.querySelectorAll('time, details')).toHaveLength(0);
  },
};

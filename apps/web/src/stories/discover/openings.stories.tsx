import type { Meta, StoryObj } from '@storybook/react-vite';
import accounts from '../../kernel/recorded/accounts.json';
import { PageStory } from '../page';
import { bookedRoundId, openingExample, openingId, type Example } from './opening-fixture';

const board = '/openings?id=' + openingId;
function visit(scenario: Example, path = board) {
  const prepare = () => openingExample(scenario);
  return () => (
    <PageStory
      visitor="Signed In"
      credentialMode="session"
      accountId={accounts.accounts[0]!.id}
      path={path}
      prepareFixture={prepare}
    />
  );
}

const meta = {
  title: 'Discover/Openings',
  id: 'pages-discover-openings',
  parameters: { layout: 'fullscreen', admitted: ['openings'] },
  render: visit('host'),
} satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;

export const JointPlan: Story = { name: 'Compare two rooms on one shift' };
export const Directory: Story = { render: visit('directory', '/openings') };
export const BeforeDates: Story = { render: visit('undated') };
export const PrivateRequest: Story = { render: visit('undated', board + '&edit=request') };
export const CheckDates: Story = { render: visit('availability') };
export const FirmOffer: Story = { render: visit('offer') };
export const VoluntaryBid: Story = { render: visit('bid') };
export const LateSeat: Story = { render: visit('standby') };
export const RevokeAfterDeadline: Story = { render: visit('expired') };
export const Shortfall: Story = { render: visit('shortfall') };
export const FullList: Story = { render: visit('full') };
export const SparsePage: Story = { render: visit('sparse', '/openings') };
export const ExpiredPage: Story = { render: visit('stale', '/openings') };
export const BreakEven: Story = { render: visit('funded') };
export const Booking: Story = { render: visit('booked', board + '&view=history') };
export const PersonalReceipt: Story = { render: visit('personal', board + '&view=history&roundId=' + bookedRoundId) };
export const EditSupply: Story = { render: visit('host', '/openings?edit=create') };
export const RetryReply: Story = { render: visit('retry') };
export const NoListings: Story = { render: visit('empty', '/openings') };
export const Restricted: Story = { render: visit('denied') };

import type { Meta, StoryObj } from '@storybook/react-vite';
import { AppShell } from '../shell/shell';
import realm from '../kernel/recorded/realm.json';
import { PatternStory } from './page';
import { exampleAccountId, RealmBansExample } from './realm-bans/example';
import { banAndUnban } from './realm-bans/realm-bans.stories';
import { expect, within } from 'storybook/test';
import { m } from '../paraglide/messages.js';

const meta = {
  title: 'Realms/Moderation/Manage Realm Bans',
  id: 'pages-community-realm-bans',
  parameters: { layout: 'fullscreen' },
} satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;
export const ManagementJourney: Story = {
  render: () => (
    <PatternStory visitor="Signed In" path={`/realms/${realm.realm.realmId}/manage?section=bans`}>
      <AppShell>
        <div className="mx-auto max-w-3xl space-y-5">
          <h1 className="text-xl font-semibold">{realm.realm.title}</h1>
          <RealmBansExample scenario="empty" />
        </div>
      </AppShell>
    </PatternStory>
  ),
  play: async (context) => {
    await banAndUnban(context);
    const receipt = within(context.canvasElement).getByRole('status', { name: m.realm_bans_details_lifted_heading() });
    await expect(
      within(receipt).getByRole('heading', { level: 3, name: m.realm_bans_details_lifted_heading() }),
    ).toBeVisible();
    const account = within(receipt).getByText(exampleAccountId, { exact: true });
    await expect(account).toBeVisible();
    await expect(account.closest('details')).toBeNull();
    await expect(receipt.querySelector('dt')).toHaveTextContent(m.realm_bans_details_account());
  },
};

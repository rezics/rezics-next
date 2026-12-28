import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, userEvent, within } from 'storybook/test';
import { interfaceRealmId as realmId } from '../../../kernel/fake/realm-home-interface';
import { realmSettingsOwnerId } from '../../../kernel/fake/realm-home-interface-settings';
import { m } from '../../../paraglide/messages.js';
import { PageStory } from '../../page';
import { prepareRealmMemberRoster } from '../../support/realm-member-roster';

const meta = {
  title: 'Realms/Membership/Member roster',
  id: 'pages-community-member-roster',
  parameters: { layout: 'fullscreen' },
  render: () => (
    <PageStory
      visitor="Signed In"
      credentialMode="session"
      accountId={realmSettingsOwnerId}
      path={`/realms/${realmId}/manage?section=community`}
      prepareFixture={prepareRealmMemberRoster}
    />
  ),
} satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;
export const InspectMembers: Story = {
  play: async ({ canvasElement }) => {
    const view = within(canvasElement);
    await userEvent.click(await view.findByRole('link', { name: m.realm_members_heading() }));
    await expect(
      await view.findByRole('button', { name: m.realm_members_inspect_account({ account: 'mina-books' }) }),
    ).toBeVisible();
  },
};

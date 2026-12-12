import type { Meta, StoryObj } from '@storybook/react-vite';
import { AppShell } from '../../../shell/shell';
import realm from '../../../kernel/recorded/realm.json';
import {
  interfaceRealmAddress,
  interfaceRealmId,
  interfaceRealmTitle,
} from '../../../kernel/fake/realm-home-interface';
import { realmBanOperatorId } from '../../../kernel/fake/realm-home-interface-settings';
import { getLocale } from '../../../paraglide/runtime.js';
import { PageStory, PatternStory } from '../../page';
import { exampleAccountId, RealmBansExample } from './bans/example';
import { banAndUnban } from './bans/realm-bans-workflow.stories';
import { expect, userEvent, waitFor, within } from 'storybook/test';
import { m } from '../../../paraglide/messages.js';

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

const publicPath = `/realms/by-address/${interfaceRealmAddress}`;
const bansPath = `/realms/${interfaceRealmId}/manage?section=bans`;

export const OperatorReturn: Story = {
  render: () => (
    <PageStory visitor="Signed In" credentialMode="session" accountId={realmBanOperatorId} path={publicPath} />
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const view = within(await canvas.findByRole('main'));
    const entry = await view.findByRole('link', { name: m.realm_bans_heading() });
    await expect(entry).toHaveAttribute('href', expect.stringContaining(bansPath));
    await expect(view.queryByRole('link', { name: m.rw_realm_manage() })).toBeNull();
    await expect(view.queryByRole('link', { name: m.rw_realm_moderation() })).toBeNull();
    await userEvent.click(entry);

    const heading = await canvas.findByRole('heading', { level: 1, name: m.realm_bans_heading() });
    const main = heading.closest('main')!;
    const workspace = within(main);
    await expect(await workspace.findByText(m.realm_bans_empty())).toBeVisible();
    await expect(workspace.getAllByText(interfaceRealmTitle, { exact: true })[0]!).toBeVisible();
    const back = workspace.getByRole('link', { name: m.rw_realm_view() });
    await expect(back).toHaveAttribute('href', `/${getLocale()}${publicPath}`);

    const opener = workspace.getByText(m.realm_bans_ban(), { selector: 'summary' });
    await userEvent.click(opener);
    await expect(opener.closest('details')).toHaveAttribute('open');
    const handle = workspace.getByRole('textbox', { name: m.realm_bans_account() });
    await userEvent.type(handle, exampleAccountId);
    await userEvent.keyboard('{Enter}');
    await expect(await workspace.findByText(m.realm_bans_target_invalid())).toBeVisible();
    await expect(handle).toHaveAttribute('aria-invalid', 'true');
    await expect(handle).toHaveFocus();
    await expect(workspace.getByRole('button', { name: m.realm_bans_ban() })).toBeDisabled();
    await expect(main.scrollWidth).toBeLessThanOrEqual(main.clientWidth + 1);
    await userEvent.clear(handle);
    await expect(handle).not.toHaveAttribute('aria-invalid');
    await expect(workspace.queryByText(m.realm_bans_target_invalid())).toBeNull();
    await userEvent.click(back);
    await waitFor(() =>
      expect(within(canvas.getByRole('main')).getByRole('link', { name: m.realm_bans_heading() })).toHaveFocus(),
    );
  },
};

export const DirectWithoutGrant: Story = {
  render: () => <PageStory visitor="Signed In" credentialMode="session" path={bansPath} />,
  play: async ({ canvasElement }) => {
    const view = within(await within(canvasElement).findByRole('main'));
    await expect(await view.findByText(m.access_denied())).toBeVisible();
    await expect(view.queryByRole('region', { name: m.realm_bans_heading() })).toBeNull();
    await expect(view.queryByText(m.realm_bans_ban(), { selector: 'summary' })).toBeNull();
    await expect(view.queryByRole('button', { name: m.realm_bans_target_lookup(), hidden: true })).toBeNull();
    await expect(view.getByRole('link', { name: m.rw_realm_view() })).toBeVisible();
  },
};

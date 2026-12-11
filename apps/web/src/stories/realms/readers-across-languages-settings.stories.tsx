import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, within } from 'storybook/test';
import { interfaceRealmTitle, interfaceRealmAddress } from '../../kernel/fake/realm-home-interface';
import { realmSettingsOwnerId } from '../../kernel/fake/realm-home-interface-settings';
import { m } from '../../paraglide/messages.js';
import { PageStory, pageReady } from '../page';

const meta = {
  title: 'Realms/Realm - Readers Across Languages/Settings',
  id: 'realms-readers-across-languages-settings',
  parameters: { layout: 'fullscreen' },
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

const settingsPath = `/realms/by-address/${interfaceRealmAddress}?view=settings`;

export const Manager: Story = {
  name: 'Realm Settings',
  render: () => (
    <PageStory visitor="Signed In" accountId={realmSettingsOwnerId} credentialMode="session" path={settingsPath} />
  ),
  play: async (context) => {
    await pageReady(context);
    const view = within(within(context.canvasElement).getByRole('main'));
    const navigation = within(await view.findByRole('navigation', { name: m.realm_view_navigation() }));
    const settings = await navigation.findByRole('link', { name: m.realm_view_settings() });
    await expect(settings).toHaveAttribute('aria-current', 'page');
    await expect(settings).toHaveAttribute('href', expect.stringContaining(settingsPath));
    await expect(view.getByRole('heading', { name: m.realm_view_settings() })).toBeVisible();

    const appearance = within(await view.findByRole('region', { name: m.realm_appearance_heading() }));
    await expect(appearance.getByRole('heading', { name: m.realm_appearance_heading() })).toBeVisible();
    await expect(appearance.getByRole('button', { name: m.realm_appearance_select_rules() })).toBeEnabled();
    await expect(view.getByRole('button', { name: m.realm_reading_schedule_add() })).toBeEnabled();
    await expect(view.getByRole('link', { name: m.realm_members_heading() })).toBeVisible();
    await expect(view.getByText(m.realm_question_management_link(), { selector: 'a[href]' })).toBeVisible();
    await expect(await view.findByRole('link', { name: m.moderation_scope_realm_reports() })).toBeVisible();
    const bans = within(await view.findByRole('region', { name: m.realm_bans_heading() }));
    await expect(await bans.findByText(m.realm_bans_empty())).toBeVisible();
    await expect(await view.findByRole('heading', { name: m.container_lifecycle_realm() })).toBeVisible();
    await expect(await view.findByRole('link', { name: m.access_heading() })).toBeVisible();
  },
};

export const Member: Story = {
  name: 'Direct Settings link as a member',
  render: () => <PageStory visitor="Signed In" credentialMode="session" path={settingsPath} />,
  play: async (context) => {
    await pageReady(context);
    const view = within(within(context.canvasElement).getByRole('main'));
    await expect(await view.findByRole('heading', { name: interfaceRealmTitle })).toBeVisible();
    const membership = within(await view.findByRole('region', { name: m.realm_membership_label() }));
    await expect(await membership.findByText(m.realm_joined())).toBeVisible();
    const navigation = within(await view.findByRole('navigation', { name: m.realm_view_navigation() }));
    await expect(navigation.queryByRole('link', { name: m.realm_view_settings() })).toBeNull();
    await expect(view.queryByRole('heading', { name: m.realm_view_settings() })).toBeNull();
    await expect(view.queryByRole('heading', { name: m.realm_appearance_heading() })).toBeNull();
  },
};

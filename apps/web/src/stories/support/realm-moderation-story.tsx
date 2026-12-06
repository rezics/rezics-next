import { expect, userEvent, within } from 'storybook/test';
import { interfaceRealmId, interfaceThreadTitle } from '../../kernel/fake/realm-home-interface';
import { prepareRealmModerationFixture, realmSettingsOwnerId } from '../../kernel/fake/realm-home-interface-settings';
import { m } from '../../paraglide/messages.js';
import { PageStory, pageReady } from '../page';

export const realmModerationHome = {
  name: 'Home · moderator',
  parameters: { reportPreview: true },
  render: () => (
    <PageStory
      visitor="Signed In"
      credentialMode="session"
      accountId={realmSettingsOwnerId}
      path={`/realms/${interfaceRealmId}`}
      prepareFixture={prepareRealmModerationFixture}
    />
  ),
  play: async (context: { canvasElement: HTMLElement }) => {
    await pageReady(context);
    const view = within(within(context.canvasElement).getByRole('main'));
    const feed = within(await view.findByRole('region', { name: m.realm_board_recent() }));
    const row = within(feed.getByRole('link', { name: interfaceThreadTitle }).closest('li')!);
    await expect(view.getByRole('link', { name: m.realm_view_settings() })).toBeVisible();
    await expect(await view.findByRole('link', { name: m.moderation_scope_realm_reports() })).toBeVisible();
    const menu = await row.findByRole('button', { name: m.board_pin_controls({ title: interfaceThreadTitle }) });
    const portal = within(context.canvasElement.ownerDocument.body);
    await userEvent.click(menu);
    await userEvent.click(await portal.findByText(m.board_pin_pin(), { exact: true }));
    const confirmation = await row.findByText(m.board_pin_confirm_title_pin());
    await expect(confirmation).toBeVisible();
    await userEvent.click(row.getByRole('button', { name: m.board_pin_cancel() }));
    await expect(confirmation).not.toBeInTheDocument();
    await expect(menu).toHaveFocus();
    await userEvent.click(menu);
    await userEvent.click(await portal.findByText(m.board_pin_pin(), { exact: true }));
    await userEvent.click(await row.findByRole('button', { name: m.board_pin_confirm() }));
    await expect(await row.findByText(m.board_pin_badge(), { exact: true })).toBeVisible();
  },
};

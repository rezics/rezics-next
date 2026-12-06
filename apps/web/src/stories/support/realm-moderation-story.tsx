import { prepareStoryServerRequests } from '../../../.storybook/react-start';
import { expect, userEvent, waitFor, within } from 'storybook/test';
import { interfaceRealmId, interfaceThreadTitle } from '../../kernel/fake/realm-home-interface';
import { prepareRealmModerationFixture, realmSettingsOwnerId } from '../../kernel/fake/realm-home-interface-settings';
import { m } from '../../paraglide/messages.js';
import { PageStory, pageReady } from '../page';

function prepareFixture() {
  const releaseRequests = prepareStoryServerRequests();
  const releasePinState = prepareRealmModerationFixture();
  return () => {
    releasePinState();
    releaseRequests();
  };
}

export const realmModerationHome = {
  name: 'Home · moderator',
  parameters: { reportPreview: true },
  render: () => (
    <PageStory
      visitor="Signed In"
      credentialMode="session"
      accountId={realmSettingsOwnerId}
      path={`/realms/${interfaceRealmId}`}
      prepareFixture={prepareFixture}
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
    await userEvent.click(row.getByRole('button', { name: m.board_pin_confirm() }));
    await waitFor(() => {
      const currentFeed = within(within(context.canvasElement).getByRole('region', { name: m.realm_board_recent() }));
      const currentRow = within(currentFeed.getByRole('link', { name: interfaceThreadTitle }).closest('li')!);
      expect(currentRow.getByText(m.board_pin_badge(), { exact: true })).toBeVisible();
    });
  },
};

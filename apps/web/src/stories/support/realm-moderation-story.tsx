import { prepareStoryServerRequests } from '../../../.storybook/react-start';
import { expect, userEvent, waitFor, within } from 'storybook/test';
import { interfaceRealmId, interfaceThreadTitle } from '../../kernel/fake/realm-home-interface';
import { prepareRealmModerationFixture, realmSettingsOwnerId } from '../../kernel/fake/realm-home-interface-settings';
import { m } from '../../paraglide/messages.js';
import { PageStory, pageReady } from '../page';

function prepareFixture(changed = false) {
  const releaseRequests = prepareStoryServerRequests();
  const releasePinState = prepareRealmModerationFixture(changed);
  return () => {
    releasePinState();
    releaseRequests();
  };
}

const original = () => prepareFixture();
const changed = () => prepareFixture(true);

function ModerationHome({ concurrent = false }: { concurrent?: boolean }) {
  return (
    <PageStory
      visitor="Signed In"
      credentialMode="session"
      accountId={realmSettingsOwnerId}
      path={`/realms/${interfaceRealmId}`}
      prepareFixture={concurrent ? changed : original}
    />
  );
}

export const realmModerationHome = {
  name: 'Home · moderator',
  parameters: { reportPreview: true },
  render: () => <ModerationHome />,
  play: async (context: { canvasElement: HTMLElement }) => {
    await pageReady(context);
    const view = within(within(context.canvasElement).getByRole('main'));
    const feed = within(await view.findByRole('region', { name: m.realm_board_recent() }));
    const row = within(feed.getByRole('link', { name: interfaceThreadTitle }).closest('li')!);
    await expect(view.getByRole('link', { name: m.rw_realm_manage() })).toBeVisible();
    await expect(await view.findByRole('link', { name: m.rw_realm_moderation() })).toBeVisible();
    const menu = await row.findByRole('button', { name: m.board_pin_controls({ title: interfaceThreadTitle }) });
    const portal = within(context.canvasElement.ownerDocument.body);
    await userEvent.click(menu);
    await userEvent.click(await portal.findByText(m.board_pin_pin(), { exact: true }));
    const confirmation = await row.findByText(m.board_pin_confirm_title_pin());
    await expect(confirmation).toBeVisible();
    row.getByRole('button', { name: m.board_pin_confirm() }).focus();
    await userEvent.keyboard('{Enter}');
    await waitFor(() => {
      const currentFeed = within(within(context.canvasElement).getByRole('region', { name: m.realm_board_recent() }));
      const currentRow = within(currentFeed.getByRole('link', { name: interfaceThreadTitle }).closest('li')!);
      expect(currentRow.getByText(m.board_pin_badge(), { exact: true })).toBeVisible();
      expect(currentRow.queryByRole('button', { name: m.board_pin_refresh() })).toBeNull();
      expect(currentRow.getByRole('link', { name: interfaceThreadTitle })).toHaveFocus();
    });
  },
};

export const realmConcurrentPin = {
  ...realmModerationHome,
  name: 'Home · concurrent pin',
  render: () => <ModerationHome concurrent />,
};

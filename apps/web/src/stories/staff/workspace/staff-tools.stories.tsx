import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, userEvent, waitFor, within } from 'storybook/test';
import { PAGE_GLOBAL_CONTEXT } from '@rezics/composition';
import { m } from '../../../paraglide/messages.js';
import { localizeHref } from '../../../paraglide/runtime.js';
import { exposureGroupName } from '../../../platform/exposure/groups';
import { PageStory } from '../../page';

import { type Access, longGroup, prepareStaffFixture, staffViewer } from './fixture';

const meta = {
  title: 'Staff/Workspace/Overview',
  id: 'account-account-access-staff-tools',
  parameters: { layout: 'fullscreen' },
  args: { access: 'operator' },
  render: ({ access }) => (
    <PageStory
      visitor="Signed In"
      accountId={staffViewer}
      credentialMode="session"
      path={access === 'revoked' ? '/platform/exposure' : '/platform/staff'}
      prepareFixture={() => prepareStaffFixture(access)}
    />
  ),
} satisfies Meta<{ access: Access }>;
export default meta;
type Story = StoryObj<typeof meta>;

async function main(canvasElement: HTMLElement) {
  return within(await within(canvasElement).findByRole('main'));
}

export const Responsibilities: Story = { name: 'Operator overview' };

export const CommunityModerator: Story = { args: { access: 'moderator' } };

export const FindAccount: Story = {
  tags: ['interaction'],
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const overview = await main(canvasElement);
    const directory = within(await overview.findByRole('region', { name: m.staff_tools_title() }));
    await expect(directory.getByRole('link', { name: m.moderation_workbench_heading() })).toBeVisible();
    await expect(directory.getByRole('link', { name: m.staff_nav_permissions() })).toBeVisible();
    await expect(directory.getByRole('link', { name: m.staff_nav_audit() })).toBeVisible();
    await expect(overview.getByRole('link', { name: m.managed_title() })).toHaveAttribute(
      'href',
      localizeHref('/accounts'),
    );
    await expect(overview.queryByText(longGroup)).toBeNull();
    await userEvent.keyboard('{Control>}k{/Control}');
    await userEvent.click(
      await canvas.findByRole('button', { name: m.header_search_in_scope({ scope: m.staff_nav_account() }) }),
    );
    const input = await canvas.findByRole('searchbox', { name: m.staff_accounts_query() });
    await expect(input).toHaveFocus();
    await userEvent.keyboard('@mira_atlas{Enter}');
    const view = await main(canvasElement);
    await view.findByRole('region', { name: 'Mira Alvarez' });
    await userEvent.click(view.getByRole('link', { name: m.staff_tools_title() }));
    await view.findByRole('region', { name: m.staff_tools_title() });
  },
};

export const NoDuties: Story = {
  args: { access: 'denied' },
  tags: ['interaction'],
  play: async ({ canvasElement }) => {
    const view = await main(canvasElement);
    await view.findByText(m.staff_tools_empty());
    await expect(view.queryByText(m.staff_tools_unavailable())).toBeNull();
    await expect(view.queryByRole('button', { name: m.editorial_retry() })).toBeNull();
    await expect(view.queryByText(m.rw_staff_platform())).toBeNull();
  },
};

export const PartialAccess: Story = {
  args: { access: 'limited' },
  tags: ['interaction'],
  play: async ({ canvasElement }) => {
    const view = await main(canvasElement);
    await view.findByText(m.staff_tools_unavailable());
    await expect(view.getByRole('link', { name: m.av_review_title() })).toBeVisible();
    await expect(view.queryByRole('link', { name: m.exposure_title() })).toBeNull();
    await userEvent.click(view.getByRole('button', { name: m.editorial_retry() }));
    await userEvent.click(await view.findByRole('link', { name: m.exposure_title() }));
    await view.findByText(m.exposure_actions_unavailable());
    await expect(view.queryByRole('button', { name: closeLabel() })).toBeNull();
    const grants = view.getByRole('link', { name: m.exposure_grants_link() });
    await expect(grants).toHaveAttribute('href', localizeHref(`/access/${PAGE_GLOBAL_CONTEXT}`));
    await userEvent.click(grants);
    await view.findByRole('heading', { name: m.access_heading() });
    await expect(await view.findByText(m.access_denied())).toBeVisible();
    await expect(view.queryByRole('button', { name: m.access_add_grant() })).toBeNull();
  },
};

function closeLabel() {
  return m.exposure_action_group({ action: m.exposure_close(), group: exposureGroupName(longGroup) });
}

export const ReviewAndReturn: Story = {
  tags: ['interaction'],
  play: async ({ canvasElement }) => {
    const view = await main(canvasElement);
    await userEvent.click(await view.findByRole('link', { name: m.exposure_title() }));
    const close = await view.findByRole('button', { name: closeLabel() });
    await waitFor(() => expect(close).toBeEnabled());
    await userEvent.click(close);
    const review = await view.findByRole('region', { name: m.exposure_confirm_title() });
    await expect(review).toHaveFocus();
    await expect(within(review).getByText(m.exposure_close_effect({ group: longGroup }))).toBeVisible();
    await userEvent.keyboard('{Escape}');
    await expect(close).toHaveFocus();
    await userEvent.click(close);
    await userEvent.click(view.getByRole('button', { name: m.exposure_confirm() }));
    await view.findByText(m.exposure_changed());
    await expect(view.getByRole('region', { name: m.rw_staff_receipt() })).toHaveFocus();
    await expect(view.queryByRole('button', { name: m.exposure_confirm() })).toBeNull();
    await userEvent.click(view.getByRole('link', { name: m.staff_tools_title() }));
    await view.findByRole('link', { name: m.exposure_title() });
  },
};

export const RealmAvailability: Story = {
  name: 'Open the public Realm directory with separate authority for account grants',
  args: { access: 'realm-grantor' },
  tags: ['interaction'],
  play: async ({ canvasElement }) => {
    const view = await main(canvasElement);
    await userEvent.click(await view.findByRole('link', { name: m.exposure_title() }));
    const direct = within(await view.findByRole('list', { name: m.exposure_state_grant_only() }));
    await expect(direct.getByText(m.exposure_group_realm_book_labels())).toBeVisible();
    await expect(direct.getByText(m.exposure_group_realm_discussion_classification())).toBeVisible();
    await expect(direct.queryByRole('button')).toBeNull();
    await expect(view.getByRole('link', { name: m.exposure_grants_link() })).toHaveAttribute(
      'href',
      localizeHref(`/access/${PAGE_GLOBAL_CONTEXT}`),
    );
    const admin = view.getByRole('link', { name: m.exposure_admin_link() });
    await expect(admin).toHaveAttribute('href', 'https://auth.example.test/admin');
    await expect(admin).toHaveAttribute('referrerpolicy', 'no-referrer');
    const group = m.exposure_group_realm_discussion_directory();
    const name = m.exposure_action_group({ action: m.exposure_open(), group });
    const open = await view.findByRole('button', { name });
    await waitFor(() => expect(open).toBeEnabled());
    await userEvent.click(open);
    await userEvent.click(view.getByRole('button', { name: m.exposure_confirm() }));
    await view.findByText(m.exposure_changed());
    const current = within(view.getByRole('list', { name: m.exposure_state_open() }));
    await expect(current.getByText(group)).toBeVisible();
    const grants = within(view.getByRole('list', { name: m.exposure_state_grant_only() }));
    await expect(grants.queryByRole('button')).toBeNull();
  },
};

export const PermissionRemoved: Story = {
  args: { access: 'revoked' },
  tags: ['interaction'],
  play: async ({ canvasElement }) => {
    const view = await main(canvasElement);
    const close = await view.findByRole('button', { name: closeLabel() });
    await waitFor(() => expect(close).toBeEnabled());
    await userEvent.click(close);
    await view.findByRole('button', { name: m.exposure_confirm() });
    await userEvent.click(view.getByRole('button', { name: m.exposure_reload() }));
    await view.findByText(m.exposure_denied());
    await expect(view.queryByText(longGroup, { exact: false })).toBeNull();
    await expect(view.queryByRole('link', { name: m.exposure_grants_link() })).toBeNull();
    await expect(view.queryByRole('link', { name: m.exposure_admin_link() })).toBeNull();
    await expect(view.queryByRole('button', { name: m.exposure_confirm() })).toBeNull();
    await expect(view.getByText(m.exposure_unknown())).toBeVisible();
  },
};

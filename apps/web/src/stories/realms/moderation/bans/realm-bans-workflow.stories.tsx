import { shortenIdentifier } from '@rezics/ui/short-identifier';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, userEvent, waitFor, within } from 'storybook/test';
import { m } from '../../../../paraglide/messages.js';
import { localizeHref } from '../../../../paraglide/runtime.js';
import { PatternStory } from '../../../page';
import { exampleAccountId, fullBanReason, RealmBansExample } from './example';

const currentAccount = '01a1a000-0000-7000-8000-000000000082';

const meta = {
  title: 'Realms/Moderation/Realm Bans Workflow',
  id: 'patterns-community-realm-bans',
  component: RealmBansExample,
  excludeStories: ['submitBan', 'banAndUnban'],
  parameters: { layout: 'padded' },
  decorators: [
    (Story) => (
      <PatternStory>
        <div className="mx-auto max-w-3xl">
          <Story />
        </div>
      </PatternStory>
    ),
  ],
} satisfies Meta<typeof RealmBansExample>;
export default meta;
type Story = StoryObj<typeof meta>;

async function expectReference(scope: HTMLElement, accountId: string) {
  const view = within(scope);
  const reference = view.getByText(shortenIdentifier(accountId));
  await expect(reference).toBeVisible();
  await userEvent.click(reference);
  await expect(view.getByText(accountId)).toBeVisible();
  await userEvent.click(reference);
}

async function expectDisclosedAccount(scope: HTMLElement, accountId: string) {
  const field = [...scope.querySelectorAll('dt')].find(
    (label) => label.textContent === m.realm_bans_details_account(),
  )?.nextElementSibling;
  if (!(field instanceof HTMLElement)) throw new Error('Missing labeled account in the review.');
  const identity = within(field).getByText(accountId, { exact: true });
  await expect(identity).toBeVisible();
  // The authoring section can be open. The review must expose the key without a second disclosure.
  await expect(identity.closest('details')).toBe(scope.closest('details'));
  await expect(identity.closest('details:not([open]), [hidden], [aria-hidden="true"]')).toBeNull();
}

export async function submitBan({ canvasElement }: { canvasElement: HTMLElement }) {
  const canvas = within(canvasElement);
  const open = await canvas.findByText(m.realm_bans_ban(), { selector: 'summary' });
  await userEvent.click(open);
  await expect(open.closest('details')).toHaveAttribute('open');
  const account = canvas.getByRole('textbox', { name: m.realm_bans_account() });
  await expect(account).toBeVisible();
  const lookup = canvas.getByRole('button', { name: m.realm_bans_target_lookup() });
  await expect(lookup).toBeDisabled();
  await userEvent.type(account, '@river');
  await expect(account).toHaveValue('@river');
  await expect(lookup).toBeEnabled();
  await userEvent.click(lookup);
  await expect(await canvas.findByRole('heading', { name: 'River 林' })).toBeVisible();
  await expect(canvas.getByText('@river-current')).toBeVisible();
  await expect(
    canvas.getByText(m.realm_bans_target_moved({ former: 'river', current: 'river-current' })),
  ).toBeVisible();
  const ban = canvas.getByRole('button', { name: m.realm_bans_ban() });
  await expect(ban).toBeDisabled();
  await userEvent.click(canvas.getByRole('button', { name: m.realm_bans_target_select() }));
  const reason = canvas.getByRole('textbox', { name: m.realm_bans_reason() });
  await expect(reason).toHaveFocus();
  await userEvent.type(reason, 'Repeated disruption');
  await userEvent.click(ban);
  const confirmation = canvas.getByRole('group', { name: m.realm_bans_ban_confirm() });
  await expectDisclosedAccount(confirmation, exampleAccountId);
  const review = within(confirmation);
  await expect(review.getByRole('heading', { name: 'River 林' })).toBeVisible();
  await expect(review.getByText('@river-current')).toBeVisible();
  await expect(review.getByText('Repeated disruption')).toBeVisible();
  await expect(review.getByRole('button', { name: m.realm_bans_cancel() })).toBeVisible();
  await userEvent.click(review.getByRole('button', { name: m.realm_bans_confirm_ban() }));
  return canvas;
}

export async function banAndUnban(context: { canvasElement: HTMLElement }) {
  const canvas = await submitBan(context);
  const banned = await canvas.findByRole('status', { name: m.realm_bans_details_banned_heading() });
  await expect(
    within(banned).getByRole('heading', { level: 3, name: m.realm_bans_details_banned_heading() }),
  ).toBeVisible();
  await expectReference(banned, exampleAccountId);
  const details = within(banned).getByText(m.realm_bans_receipt_details(), { selector: 'summary' });
  await userEvent.click(details);
  await waitFor(() => expect(within(banned).getByText('Repeated disruption')).toBeVisible());
  await userEvent.click(details);
  await expect(within(banned).getByText(m.realm_bans_receipt_latest())).toBeVisible();
  await expect(within(banned).getByText(m.realm_bans_removal_pending())).toBeVisible();
  await expect(within(banned).queryByText(m.realm_bans_active())).toBeNull();

  const current = within(await canvas.findByRole('list', { name: m.realm_bans_current() }));
  const row = within(current.getByRole('listitem'));
  const heading = row.getByRole('heading', { level: 4 });
  const identity = within(heading);
  await expect(identity.getByRole('link', { name: 'River 林' })).toHaveAttribute(
    'href',
    localizeHref('/@river-current'),
  );
  await expectReference(heading, exampleAccountId);
  await expect(row.getByText('Repeated disruption')).toBeVisible();
  await expect(canvas.getByText(m.realm_bans_native_advice())).toBeVisible();
  await userEvent.click(row.getByRole('button', { name: m.realm_bans_unban() }));
  const confirmation = row.getByRole('group', { name: m.realm_bans_unban_confirm() });
  await expect(within(confirmation).getByRole('heading', { name: m.realm_bans_unban_confirm() })).toBeVisible();
  await expectDisclosedAccount(confirmation, exampleAccountId);
  await expect(within(confirmation).getByRole('link', { name: 'River 林' })).toHaveAttribute(
    'href',
    localizeHref('/@river-current'),
  );
  await userEvent.click(within(confirmation).getByRole('button', { name: m.realm_bans_confirm() }));

  await expect(await canvas.findByText(m.realm_bans_empty())).toBeVisible();
  await expect(canvas.queryByRole('button', { name: m.realm_bans_unban() })).toBeNull();
  const lifted = canvas.getByRole('status', { name: m.realm_bans_details_lifted_heading() });
  await expect(within(lifted).getByText(shortenIdentifier(exampleAccountId))).toBeVisible();
  await expect(
    within(lifted).getByRole('heading', { level: 3, name: m.realm_bans_details_lifted_heading() }),
  ).toBeVisible();
  await expect(within(lifted).getByText(m.realm_bans_receipt_latest())).toBeVisible();
  await expect(within(banned).getByText(m.realm_bans_receipt_previous())).toBeVisible();
  await expect(lifted.nextElementSibling).toBe(banned);
  await expect(within(banned).getByText(m.realm_bans_removal_pending())).toBeVisible();
}

export const Current: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(await canvas.findByRole('button', { name: m.realm_bans_next() })).toBeEnabled();
  },
};
export const FullReason: Story = {
  args: { scenario: 'current' },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText(fullBanReason, { exact: true })).toBeVisible();
    const timestamp = canvasElement.querySelector('time[datetime="2026-10-31T10:00:00Z"]');
    if (!timestamp) throw new Error('The current ban record should retain its original timestamp.');
    await expect(timestamp).toBeVisible();
    await expect(timestamp).toHaveTextContent('UTC');
    await expect(timestamp).toHaveTextContent('2026-10-31 10:00:00 UTC');
    const row = canvas.getByRole('list', { name: m.realm_bans_current() }).querySelector('li');
    if (!row) throw new Error('The supplied ban must have its own list row.');
    const accountHeading = within(row).getByRole('heading', { level: 4 });
    await expect(accountHeading).toHaveTextContent(m.realm_bans_details_account());
    await expect(within(accountHeading).getByText(shortenIdentifier(currentAccount))).toBeVisible();
  },
};

async function observeWrappingAndControls(context: Parameters<NonNullable<Story['play']>>[0]) {
  await FullReason.play?.(context);
  const canvas = within(context.canvasElement);
  const list = canvas.getByRole('list', { name: m.realm_bans_current() });
  await expect(list.scrollWidth).toBeLessThanOrEqual(list.clientWidth + 1);
  const unban = canvas.getByRole('button', { name: m.realm_bans_unban() });
  unban.focus();
  await expect(unban).toHaveFocus();
  await userEvent.keyboard('{Enter}');
  const confirmation = canvas.getByRole('group', { name: m.realm_bans_unban_confirm() });
  await expectDisclosedAccount(confirmation, currentAccount);
  const confirm = within(confirmation).getByRole('button', { name: m.realm_bans_confirm() });
  const cancel = within(confirmation).getByRole('button', { name: m.realm_bans_cancel() });
  await expect(confirm).not.toBe(cancel);
  for (const control of [unban, confirm, cancel]) {
    control.scrollIntoView({ block: 'center' });
    const bounds = control.getBoundingClientRect();
    const minimum = window.matchMedia('(pointer: coarse)').matches ? 44 : 36;
    await expect(parseFloat(getComputedStyle(control).minHeight)).toBeGreaterThanOrEqual(minimum);
    await expect(bounds.height).toBeGreaterThanOrEqual(minimum);
    const centerX = (bounds.left + bounds.right) / 2;
    for (const y of [bounds.top + 1, bounds.bottom - 1]) {
      await expect(control.contains(control.ownerDocument.elementFromPoint(centerX, y))).toBe(true);
    }
  }
  await userEvent.tab();
  await expect(confirm).toHaveFocus();
  await userEvent.tab();
  await expect(cancel).toHaveFocus();
  await expect(cancel.matches(':focus-visible')).toBe(true);
  const focusStyle = getComputedStyle(cancel);
  await expect(focusStyle.outlineStyle !== 'none' || focusStyle.boxShadow !== 'none').toBe(true);
  await expect(confirmation.scrollWidth).toBeLessThanOrEqual(confirmation.clientWidth + 1);
}

export const UnbanConfirmationKeyboardFocus: Story = {
  name: 'Unban confirmation keyboard focus',
  args: { scenario: 'current' },
  globals: {},
  play: observeWrappingAndControls,
};

export const FullReasonRtl: Story = {
  args: { scenario: 'current' },
  globals: {},
  render: (args) => (
    <div dir="rtl">
      <RealmBansExample {...args} />
    </div>
  ),
  play: observeWrappingAndControls,
};
export const BanAndUnban: Story = { args: { scenario: 'empty' }, play: banAndUnban };
export const RemovalPending: Story = {
  args: { scenario: 'empty' },
  play: async (context) => {
    const canvas = await submitBan(context);
    await canvas.findByText(m.realm_bans_removal_pending());
    await userEvent.click(canvas.getByRole('button', { name: m.realm_bans_refresh() }));
    await expect(await canvas.findByText(m.realm_bans_removal_pending())).toBeVisible();
  },
};
export const UnbanConfirmation: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(await canvas.findByRole('button', { name: m.realm_bans_unban() }));
    await expect(canvas.getByRole('group', { name: m.realm_bans_unban_confirm() })).toBeVisible();
    await userEvent.click(canvas.getByRole('button', { name: m.realm_bans_cancel() }));
    await expect(canvas.queryByRole('button', { name: m.realm_bans_confirm() })).toBeNull();
    await userEvent.click(canvas.getByRole('button', { name: m.realm_bans_unban() }));
  },
};
export const NextPage: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(await canvas.findByRole('button', { name: m.realm_bans_next() }));
    await expect(await canvas.findByText(shortenIdentifier('01a1a000-0000-7000-8000-000000000083'))).toBeVisible();
    await expect(canvas.queryByRole('button', { name: m.realm_bans_next() })).toBeNull();
  },
};
export const Empty: Story = {
  args: { scenario: 'empty' },
  play: async ({ canvasElement }) => {
    await expect(await within(canvasElement).findByText(m.realm_bans_empty())).toBeVisible();
  },
};
export const Loading: Story = {
  args: { scenario: 'loading' },
  play: async ({ canvasElement }) => {
    await expect(await within(canvasElement).findByText(m.realm_bans_loading())).toBeVisible();
  },
};
export const Unavailable: Story = {
  args: { scenario: 'unavailable' },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(await canvas.findByRole('button', { name: m.realm_bans_read_retry() }));
    await expect(await canvas.findByText(m.realm_bans_unavailable())).toBeVisible();
    await expect(canvas.queryByText(m.realm_bans_empty())).toBeNull();
  },
};
export const Forbidden: Story = {
  args: { scenario: 'forbidden' },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(await canvas.findByText(m.realm_bans_forbidden())).toBeVisible();
    await expect(canvas.queryByRole('button', { name: m.realm_bans_ban() })).toBeNull();
  },
};
export const Closed: Story = {
  args: { scenario: 'closed' },
  play: async ({ canvasElement }) => {
    await expect(await within(canvasElement).findByText(m.realm_bans_closed())).toBeVisible();
  },
};
export const InvalidCursor: Story = {
  args: { scenario: 'invalid-cursor' },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(await canvas.findByText(m.realm_bans_cursor_invalid())).toBeVisible();
    await userEvent.click(canvas.getByRole('button', { name: m.realm_bans_restart() }));
    await expect(await canvas.findByText(m.realm_bans_empty())).toBeVisible();
  },
};
export const RoleRemovalRequired: Story = {
  args: { scenario: 'role-required' },
  play: async (context) => {
    const canvas = await submitBan(context);
    await expect(await canvas.findByRole('alert')).toHaveTextContent(m.realm_bans_role_required());
    await expect(canvas.getByRole('textbox', { name: m.realm_bans_account() })).toHaveValue('@river');
  },
};
export const Revoked: Story = {
  args: { scenario: 'revoked' },
  play: async (context) => {
    const canvas = await submitBan(context);
    await expect(await canvas.findByRole('alert')).toHaveTextContent(m.realm_bans_forbidden());
    await expect(canvas.getAllByText(m.realm_bans_forbidden())).toHaveLength(1);
    await expect(context.canvasElement.querySelector('form, summary, [data-slot="realm-ban-outcome"]')).toBeNull();
    for (const text of ['River 林', exampleAccountId, 'Repeated disruption']) {
      await expect(context.canvasElement).not.toHaveTextContent(text);
    }
    await expect(canvas.queryByRole('button', { name: m.realm_bans_ban() })).toBeNull();
  },
};
export const AmbiguousRetry: Story = {
  args: { scenario: 'ambiguous' },
  play: async (context) => {
    const canvas = await submitBan(context);
    await expect(await canvas.findByRole('alert')).toHaveTextContent(m.realm_bans_write_unavailable());
    await userEvent.click(canvas.getByRole('button', { name: m.realm_bans_retry() }));
    await expect(await canvas.findByText(m.realm_bans_removal_pending())).toBeVisible();
  },
};
export const Saving: Story = {
  args: { scenario: 'saving' },
  play: async (context) => {
    const canvas = await submitBan(context);
    await expect(canvas.getByRole('button', { name: m.realm_bans_ban() })).toBeDisabled();
    await expect(canvas.getByRole('textbox', { name: m.realm_bans_account() })).toBeDisabled();
  },
};

export const SelectedMember: Story = { args: { scenario: 'member' } };

import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, waitFor, within } from 'storybook/test';
import { m } from '../../../paraglide/messages.js';
import { localizeHref } from '../../../paraglide/runtime.js';
import { PageStory } from '../../page';
import { backToStaff, rememberStaffVisit, prepareStaffFixture, staffViewer } from '../workspace/fixture';
import { archive, deletedId, employee } from './responses';

const meta = {
  title: 'Staff/Accounts/Account Search',
  parameters: { layout: 'fullscreen' },
  args: { query: `@${employee.handle}`, moderator: false },
  render: ({ query, moderator }, { canvasElement }) => (
    <PageStory
      onReady={rememberStaffVisit(canvasElement)}
      visitor="Signed In"
      accountId={staffViewer}
      credentialMode="session"
      path={query ? `/platform/staff?view=accounts&q=${encodeURIComponent(query)}` : '/platform/staff?view=accounts'}
      prepareFixture={() => prepareStaffFixture(moderator ? 'moderator' : 'operator')}
    />
  ),
} satisfies Meta<{ query: string; moderator: boolean }>;
export default meta;
type Story = StoryObj<typeof meta>;

export const ByHandle: Story = {
  tags: ['interaction'],
  play: async ({ canvasElement, userEvent }) => {
    const account = within(await within(canvasElement).findByRole('region', { name: employee.displayName }));
    // The public attribution is live while private sign-in is suspended.
    await expect(account.getByText(m.rwaccountstop_suspended())).toBeVisible();
    const access = { name: [m.lifecycle_title(), m.rwaccountstop_suspended()].join(' ') };
    const link = account.getByRole('link', access);
    await expect(link).toHaveAttribute('href', localizeHref(`/platform/accounts/${employee.id}`));
    await expect(account.getByRole('link', { name: m.staff_permissions_manage() })).toHaveAttribute(
      'href',
      localizeHref(`/platform/staff?view=permissions&q=${employee.id}`),
    );
    await expect(account.getByRole('link', { name: m.subject_posts() })).toBeVisible();
    await expect(account.queryByRole('link', { name: m.subject_reviews() })).toBeNull();
    await expect(account.queryByRole('link', { name: m.erasure_title() })).toBeNull();
    link.focus();
    await userEvent.keyboard('{Enter}');
    const canvas = within(canvasElement);
    await canvas.findByRole('heading', { name: m.lifecycle_title() });
    backToStaff(canvasElement);
    await waitFor(() => expect(canvas.getByRole('link', access)).toHaveFocus());
  },
};

export const ReinstateFromSearch: Story = {
  name: 'Reinstate an account and check the result',
  tags: ['interaction'],
  args: { query: '' },
  play: async ({ canvasElement, userEvent }) => {
    const canvas = within(canvasElement);
    const main = within(await canvas.findByRole('main'));
    await main.findByRole('heading', { name: m.staff_nav_accounts() });
    const input = await canvas.findByRole('searchbox', { name: m.staff_accounts_query() });
    await userEvent.type(input, `@${employee.handle}{Enter}`);
    const account = within(await main.findByRole('region', { name: employee.displayName }));
    await userEvent.click(
      account.getByRole('link', { name: [m.lifecycle_title(), m.rwaccountstop_suspended()].join(' ') }),
    );
    await userEvent.type(
      await canvas.findByLabelText(m.lifecycle_reason()),
      'Appeal accepted on 18 May. Identity confirmed.',
    );
    await userEvent.click(canvas.getByRole('button', { name: m.lifecycle_review() }));
    const review = within(canvas.getByRole('region', { name: m.lifecycle_confirmation() }));
    await expect(review.getByText(staffViewer)).toBeVisible();
    await expect(review.getByText(employee.id)).toBeVisible();
    await expect(review.getByText(m.lifecycle_reinstate_effect())).toBeVisible();
    await userEvent.click(review.getByRole('button', { name: m.lifecycle_reinstate() }));
    await expect(await canvas.findByText(m.lifecycle_recorded())).toBeVisible();
    const back = within(canvas.getByRole('main')).getByRole('link', { name: m.staff_nav_accounts() });
    await expect(back).toHaveAttribute('href', localizeHref(`/platform/staff?view=accounts&q=${employee.id}`));
    await userEvent.click(back);
    await userEvent.click(
      await within(canvasElement.ownerDocument.body).findByRole('button', { name: m.thread_authoring_leave() }),
    );
    const returned = within(await canvas.findByRole('region', { name: employee.displayName }));
    await expect(
      returned.getByRole('link', { name: [m.lifecycle_title(), m.rwaccountstop_active()].join(' ') }),
    ).toBeVisible();
  },
};

export const DeletedById: Story = {
  args: { query: deletedId },
  tags: ['interaction'],
  play: async ({ canvasElement }) => {
    const account = within(await within(canvasElement).findByRole('region', { name: m.access_deleted_account() }));
    await expect(account.getByRole('link', { name: m.erasure_title() })).toHaveAttribute(
      'href',
      localizeHref(`/platform/accounts/${deletedId}/erasure`),
    );
    await expect(account.queryByRole('link', { name: m.lifecycle_title() })).toBeNull();
    await expect(account.queryByRole('link', { name: m.staff_accounts_public() })).toBeNull();
  },
};

export const PartialResult: Story = { args: { query: archive.handle } };

export const ReturnWithoutAccountAccess: Story = { args: { moderator: true } };

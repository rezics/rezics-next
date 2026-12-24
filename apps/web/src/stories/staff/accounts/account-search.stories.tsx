import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, waitFor, within } from 'storybook/test';
import { m } from '../../../paraglide/messages.js';
import { localizeHref } from '../../../paraglide/runtime.js';
import { PageStory, type PageStoryContext } from '../../page';
import { prepareStaffFixture, staffViewer } from '../workspace/fixture';
import { archive, deletedId, employee } from './responses';

const visits = new WeakMap<HTMLElement, PageStoryContext>();

const meta = {
  title: 'Staff/Accounts/Account Search',
  parameters: { layout: 'fullscreen' },
  args: { query: `@${employee.handle}`, moderator: false },
  render: ({ query, moderator }, { canvasElement }) => (
    <PageStory
      onReady={(visit) => {
        visits.set(canvasElement, visit);
        return () => {
          if (visits.get(canvasElement) === visit) visits.delete(canvasElement);
        };
      }}
      visitor="Signed In"
      accountId={staffViewer}
      credentialMode="session"
      path={`/platform/staff?view=accounts&q=${encodeURIComponent(query)}`}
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
    const visit = visits.get(canvasElement);
    if (!visit) throw new Error('Missing staff workspace');
    visit.router.history.back();
    await waitFor(() => expect(canvas.getByRole('link', access)).toHaveFocus());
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

import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, userEvent, within } from 'storybook/test';
import { m } from '../../../paraglide/messages.js';
import { PageStory } from '../../page';
import { editor as employee } from '../accounts/responses';
import { prepareStaffFixture, staffViewer } from '../workspace/fixture';

const meta = {
  title: 'Staff/Platform/Staff Permissions',
  parameters: { layout: 'fullscreen' },
  args: { recipient: '' },
  render: ({ recipient }) => (
    <PageStory
      visitor="Signed In"
      accountId={staffViewer}
      credentialMode="session"
      path={`/platform/staff?view=permissions${recipient ? `&q=${recipient}` : ''}`}
      prepareFixture={() => prepareStaffFixture()}
    />
  ),
} satisfies Meta<{ recipient: string }>;
export default meta;
type Story = StoryObj<typeof meta>;

export const PlatformGrants: Story = {};

export const AssignAccountDuty: Story = {
  args: { recipient: employee.id },
  tags: ['!dev', 'interaction'],
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const page = within(await canvas.findByRole('main'));
    await userEvent.click(await page.findByText(m.staff_permissions_templates(), { selector: 'summary' }));
    const filter = await canvas.findByRole('searchbox', { name: m.rw_access_filter_grants() });
    await expect(filter).toHaveValue(`@${employee.handle}`);
    const duty = await page.findByRole('button', { name: m.staff_permissions_lifecycle() });
    // The fixture withholds the erasure gate while holding the read permission.
    await expect(page.queryByRole('button', { name: m.access_permission_account_read_erasure() })).toBeNull();
    await userEvent.click(duty);
    const editor = within(page.getByRole('form', { name: m.access_add_grant() }));
    await expect(editor.getByLabelText(m.staff_accounts_query())).toHaveValue(employee.id);
    await userEvent.click(editor.getByRole('button', { name: m.access_find_account() }));
    await editor.findByText(`${employee.displayName} (@${employee.handle})`);
    await userEvent.click(editor.getByRole('button', { name: m.access_review_title() }));
    const review = within(await editor.findByRole('region', { name: m.access_review_title() }));
    await expect(review.getByText(employee.id)).toBeVisible();
    await expect(review.getByText('account:suspend')).toBeVisible();
    await expect(review.getByText('account:reinstate')).toBeVisible();
    await expect(review.queryByText('access:grant')).toBeNull();
    await userEvent.click(review.getByRole('button', { name: m.access_review_confirm() }));
    await page.findByText(m.access_saved());
    const grants = within(await page.findByRole('region', { name: m.access_current_grants() }));
    await expect(await grants.findByText(m.access_permission_account_suspend())).toBeVisible();
    await expect(grants.getByText(m.access_permission_account_reinstate())).toBeVisible();
    await expect(grants.getAllByRole('button', { name: m.access_grant_actions() })).toHaveLength(3);
  },
};

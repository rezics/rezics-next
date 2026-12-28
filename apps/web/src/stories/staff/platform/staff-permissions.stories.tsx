import { chooseSelectValue, chooseSelectOptionByName } from '../../support/select-option';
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

export const PlatformGrants: Story = {
  play: async ({ canvasElement }) => {
    await within(canvasElement).findByText(m.staff_permissions_local(), { selector: 'summary' });
  },
};

export const ChooseResource: Story = {
  tags: ['interaction'],
  play: async ({ canvasElement }) => {
    const page = within(canvasElement);
    await userEvent.click(await page.findByText(m.staff_permissions_local(), { selector: 'summary' }));
    await userEvent.click(page.getByRole('button', { name: m.realm_picker_choose() }));
    const directory = within(canvasElement.ownerDocument.body);
    await chooseSelectOptionByName(await directory.findByLabelText(m.realms_heading()), /River Atlas/);
    await userEvent.click(await directory.findByRole('button', { name: m.home_realm_select() }));
    await expect(await page.findByRole('button', { name: m.access_heading() })).toBeEnabled();
    await chooseSelectValue(page.getByLabelText(m.staff_destination_mode()), 'reference');
    const input = page.getByLabelText(m.staff_permissions_reference());
    await userEvent.type(input, 'https://elsewhere.invalid/realms/0192f3a0-6c1e-7b2a-9d4e-000000000100');
    await expect(page.getByRole('button', { name: m.access_heading() })).toBeDisabled();
    await userEvent.clear(input);
    await userEvent.type(input, '/en/collections/0192f3a0-6c1e-7b2a-9d4e-000000000100');
    await expect(page.getByRole('button', { name: m.access_heading() })).toBeEnabled();
  },
};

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
    await expect(editor.getByLabelText(m.staff_accounts_query())).toHaveValue(`@${employee.handle}`);
    await userEvent.click(editor.getByRole('button', { name: m.access_find_account() }));
    await editor.findByText(`${employee.displayName} (@${employee.handle})`);
    await userEvent.click(editor.getByRole('button', { name: m.access_review_title() }));
    const review = within(await editor.findByRole('region', { name: m.access_review_title() }));
    await expect(review.getByText(employee.displayName)).toBeVisible();
    await expect(review.getByText(`@${employee.handle}`)).toBeVisible();
    await userEvent.click(review.getByText(m.access_identity_details()));
    await expect(review.getByText(employee.id)).toBeVisible();
    await expect(review.getByText('account:suspend, account:reinstate')).toBeVisible();
    await expect(review.getByText(m.access_permission_account_suspend())).toBeVisible();
    await expect(review.getByText(m.access_permission_account_reinstate())).toBeVisible();
    await userEvent.click(review.getByRole('button', { name: m.access_review_confirm() }));
    await page.findByText(m.access_saved());
    const grants = within(await page.findByRole('region', { name: m.access_current_grants() }));
    await expect(await grants.findByText(m.access_permission_account_suspend())).toBeVisible();
    await expect(grants.getByText(m.access_permission_account_reinstate())).toBeVisible();
    await expect(grants.getAllByRole('button', { name: m.access_grant_actions() })).toHaveLength(3);
  },
};

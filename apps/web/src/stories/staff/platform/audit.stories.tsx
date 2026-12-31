import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, userEvent, within } from 'storybook/test';
import { m } from '../../../paraglide/messages.js';
import { PageStory } from '../../page';
import { prepareStaffFixture, staffViewer } from '../workspace/fixture';

const meta = {
  title: 'Staff/Platform/Activity Log',
  parameters: { layout: 'fullscreen' },
  render: () => (
    <PageStory
      visitor="Signed In"
      accountId={staffViewer}
      credentialMode="session"
      path="/platform/staff?view=audit"
      prepareFixture={prepareStaffFixture}
    />
  ),
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

export const Activity: Story = {
  play: async ({ canvasElement }) => {
    await within(canvasElement).findByText(m.staff_audit_open(), { selector: 'li span' });
  },
};

export const NarrowHistory: Story = {
  tags: ['interaction'],
  play: async ({ canvasElement }) => {
    const page = within(canvasElement);
    await userEvent.click(
      await page.findByRole('button', { name: (name) => name.includes(m.library_window_number({ page: 2 })) }),
    );
    await page.findByText(m.staff_audit_suspend(), { selector: 'li span' });
    await userEvent.type(page.getByLabelText(m.staff_audit_target_filter()), 'collections');
    await userEvent.click(page.getByRole('button', { name: m.collection_filter_apply() }));
    await page.findByText(m.staff_audit_open(), { selector: 'li span' });
    await expect(page.queryByText(m.staff_audit_suspend(), { selector: 'li span' })).toBeNull();
    await expect(
      page.queryByRole('button', { name: (name) => name.includes(m.library_window_number({ page: 1 })) }),
    ).toBeNull();
  },
};

export const AccountHistory: Story = {
  tags: ['interaction'],
  play: async ({ canvasElement }) => {
    const page = within(canvasElement);
    await userEvent.type(await page.findByLabelText(m.staff_audit_target_filter()), '@mira_atlas');
    await userEvent.click(page.getByRole('button', { name: m.collection_filter_apply() }));
    const selected = await page.findByRole('group', { name: m.staff_audit_target_filter() });
    await expect(within(selected).getByText('Mira Alvarez')).toBeVisible();
    await page.findByText(m.staff_audit_suspend(), { selector: 'li span' });
    await expect(page.queryByText(m.staff_audit_open(), { selector: 'li span' })).toBeNull();
  },
};

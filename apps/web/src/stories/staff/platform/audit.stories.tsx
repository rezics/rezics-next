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

export const Activity: Story = {};

export const NarrowHistory: Story = {
  tags: ['interaction'],
  play: async ({ canvasElement }) => {
    const page = within(canvasElement);
    await userEvent.click(await page.findByRole('button', { name: m.av_next_page() }));
    await page.findByText(m.staff_audit_suspend(), { selector: 'li span' });
    await userEvent.type(page.getByLabelText(m.staff_audit_target_id()), 'collections');
    await userEvent.click(page.getByRole('button', { name: m.collection_filter_apply() }));
    await page.findByText(m.staff_audit_open(), { selector: 'li span' });
    await expect(page.queryByText(m.staff_audit_suspend(), { selector: 'li span' })).toBeNull();
    await expect(page.queryByRole('button', { name: m.av_previous_page() })).toBeNull();
  },
};

import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, userEvent, within } from 'storybook/test';
import { m } from '../../../paraglide/messages.js';
import { handoffNote } from './fixture';
import { PageStory } from '../../page';
import { prepareStaffFixture, staffViewer } from '../workspace/fixture';

const meta = {
  title: 'Staff/Moderation/My Tasks',
  parameters: { layout: 'fullscreen' },
  render: () => (
    <PageStory
      path="/platform/staff?view=tasks"
      visitor="Signed In"
      accountId={staffViewer}
      credentialMode="session"
      prepareFixture={() => prepareStaffFixture()}
    />
  ),
} satisfies Meta;
export default meta;

export const AssignmentsAndTransfers: StoryObj<typeof meta> = {};

export const AcceptHandoff: StoryObj<typeof meta> = {
  tags: ['!dev', 'interaction'],
  play: async ({ canvasElement }) => {
    const view = within(await within(canvasElement).findByRole('main'));
    await userEvent.click(await view.findByText(m.staff_triage_incoming()));
    await expect(await view.findByText(handoffNote)).toBeVisible();
    await userEvent.click(view.getByRole('button', { name: m.staff_triage_accept() }));
    await expect(await view.findByRole('button', { name: m.staff_triage_release() })).toBeEnabled();
    await userEvent.click(view.getByRole('button', { name: m.staff_triage_mark() }));
    await expect(await view.findByRole('button', { name: m.staff_triage_normal() })).toBeEnabled();
    const note = 'The original link has been removed. Checking the other two posts.';
    await userEvent.type(view.getByLabelText(m.staff_triage_note()), note);
    await userEvent.click(view.getByRole('button', { name: m.staff_triage_add_note() }));
    await expect(await view.findByText(note, { selector: 'li p' })).toBeVisible();
    await expect(view.getByLabelText(m.staff_triage_note())).toHaveValue('');
  },
};

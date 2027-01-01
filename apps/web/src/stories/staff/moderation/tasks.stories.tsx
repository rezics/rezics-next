import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, waitFor, within } from 'storybook/test';
import { m } from '../../../paraglide/messages.js';
import { handoffNote } from './fixture';
import { visitedPageName } from '../../support/visited-page-name';
import { PageStory } from '../../page';
import { backToStaff, rememberStaffVisit, prepareStaffFixture, staffViewer } from '../workspace/fixture';

const meta = {
  title: 'Staff/Moderation/My Tasks',
  parameters: { layout: 'fullscreen' },
  render: (_, { canvasElement, parameters }) => (
    <PageStory
      onReady={rememberStaffVisit(canvasElement)}
      path="/platform/staff?view=tasks"
      visitor="Signed In"
      accountId={staffViewer}
      credentialMode="session"
      prepareFixture={() => prepareStaffFixture('operator', { priorityChanged: parameters.priorityChanged === true })}
    />
  ),
} satisfies Meta;
export default meta;

export const AssignmentsAndTransfers: StoryObj<typeof meta> = {};

export const AcceptHandoff: StoryObj<typeof meta> = {
  tags: ['!dev', 'interaction'],
  play: async ({ canvasElement, userEvent }) => {
    const view = within(canvasElement);
    await userEvent.click(await view.findByRole('button', { name: visitedPageName(2) }));
    await waitFor(() => expect(view.getByText(m.staff_triage_urgent()).closest('a')).toHaveFocus());
    await userEvent.keyboard('{Enter}');
    await view.findByText(m.moderation_queue_submission());
    backToStaff(canvasElement);
    await waitFor(() => expect(view.getByText(m.staff_triage_urgent()).closest('a')).toHaveFocus());
    await userEvent.click(view.getByRole('button', { name: visitedPageName(1) }));
    const offer = await view.findByText(m.staff_triage_incoming());
    const href = offer.closest('a')!.getAttribute('href');
    await userEvent.click(offer);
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
    await userEvent.click(within(view.getByRole('main')).getByRole('link', { name: m.staff_triage_mine() }));
    await waitFor(() => expect(canvasElement.ownerDocument.activeElement?.getAttribute('href')).toBe(href));
  },
};

export const OfferHandoff: StoryObj<typeof meta> = {
  tags: ['interaction'],
  play: async ({ canvasElement, userEvent }) => {
    const view = within(canvasElement);
    await userEvent.click(await view.findByText(m.staff_triage_incoming()));
    await userEvent.click(await view.findByRole('button', { name: m.staff_triage_accept() }));
    const moderator = await view.findByRole('textbox', { name: m.staff_triage_recipient() });
    await userEvent.type(moderator, '@mira_atlas');
    const offer = view.getByRole('button', { name: m.staff_triage_offer() });
    await expect(offer).toBeDisabled();
    await userEvent.keyboard('{Enter}');
    await expect(await view.findByText('Mira Alvarez')).toBeVisible();
    await userEvent.click(offer);
    await expect(await view.findByRole('button', { name: m.staff_triage_cancel() })).toBeEnabled();
    await expect(view.getByText('@mira_atlas')).toBeVisible();
    await expect(view.queryByRole('textbox', { name: m.staff_triage_recipient() })).toBeNull();
  },
};

export const ChangedAssignment: StoryObj<typeof meta> = {
  tags: ['interaction'],
  parameters: { priorityChanged: true },
  play: async ({ canvasElement, userEvent }) => {
    const view = within(canvasElement);
    await userEvent.click(await view.findByText(m.staff_triage_incoming()));
    const field = await view.findByLabelText(m.staff_triage_note());
    const note = 'Check the linked post with the other moderator.';
    await userEvent.type(field, note);
    await userEvent.click(view.getByRole('button', { name: m.staff_triage_add_note() }));
    await expect(await view.findByText(m.staff_triage_conflict())).toBeVisible();
    await expect(view.getByRole('button', { name: m.staff_triage_normal() })).toBeEnabled();
    await expect(field).toHaveValue(note);
    await expect(view.queryByText(note, { selector: 'li p' })).toBeNull();
  },
};

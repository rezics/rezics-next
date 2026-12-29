import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, userEvent, waitFor, within } from 'storybook/test';
import { clearAttempt, readAttempt, saveAttempt } from '../../../account-verification/attempt';
import type { Operation } from '../../../account-verification/transport';
import { m } from '../../../paraglide/messages.js';
import { PageStory } from '../../page';
import { attempts, requestId, selectVerificationStory } from '../../account/verification/fixtures';

type ReviewFixture =
  | 'pending'
  | 'empty'
  | 'denied'
  | 'preparing'
  | 'unavailable'
  | 'loading'
  | 'saved-decision'
  | 'lost-response';
type ReviewArgs = { fixture: ReviewFixture };

const decisionScope = 'verification:story-viewer:review';
const savedDecision = {
  action: 'approve',
  targetId: requestId,
  reason: 'Confirmed the official domain challenge.',
  key: '0192f3a0-6c1e-7b2a-9d4e-000000000002',
} satisfies Operation;

function prepareReview(fixture: ReviewArgs['fixture']) {
  const release = selectVerificationStory(fixture === 'saved-decision' ? 'empty' : fixture);
  if (fixture === 'saved-decision') saveAttempt(sessionStorage, decisionScope, savedDecision);
  return () => {
    clearAttempt(sessionStorage, decisionScope);
    release();
  };
}

const meta = {
  title: 'Staff/Accounts/Verification Review',
  id: 'pages-account-verification-review',
  parameters: { layout: 'fullscreen' },
  args: { fixture: 'pending' },
  argTypes: {
    fixture: {
      control: {
        type: 'select',
        labels: { 'saved-decision': 'Saved decision', 'lost-response': 'Lose the first confirmation response' },
      },
      options: [
        'pending',
        'empty',
        'denied',
        'preparing',
        'unavailable',
        'loading',
        'saved-decision',
        'lost-response',
      ] satisfies ReviewFixture[],
      description: 'Reviewer queue response or decision recovery.',
    },
  },
  render: ({ fixture }) => (
    <PageStory
      key={fixture}
      visitor="Signed In"
      path="/review/account-verifications"
      prepareFixture={() => prepareReview(fixture)}
    />
  ),
} satisfies Meta<ReviewArgs>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Pending: Story = {};
export const Empty: Story = { args: { fixture: 'empty' } };
export const Denied: Story = {
  args: { fixture: 'denied' },
  play: async ({ canvasElement }) => {
    const view = within(canvasElement);
    await view.findByText(m.av_denied());
    await expect(view.queryByText(m.av_evidence())).toBeNull();
    await expect(view.queryByRole('textbox')).toBeNull();
  },
};
export const Preparing: Story = { args: { fixture: 'preparing' } };
export const Unavailable: Story = { args: { fixture: 'unavailable' } };
export const Loading: Story = { args: { fixture: 'loading' } };

export const ResumeDecision: Story = {
  args: { fixture: 'saved-decision' },
  play: async ({ canvasElement }) => {
    const view = within(canvasElement);
    await waitFor(() =>
      expect(view.getByRole('button', { name: m.av_resume({ action: m.av_approve() }) })).toBeEnabled(),
    );
    await expect(view.getByText(savedDecision.reason, { exact: false })).toBeVisible();
    await expect(attempts).toHaveLength(0);
  },
};

async function prepareDecision(view: ReturnType<typeof within>, reason: string) {
  const field = await view.findByRole('textbox', { name: m.av_reason() });
  await waitFor(() => expect(field).toBeEnabled());
  await userEvent.type(field, reason);
  await expect(field).toHaveValue(reason);
  const approve = view.getByRole('button', { name: m.av_approve() });
  await waitFor(() => expect(approve).toBeEnabled());
  await userEvent.click(approve);
  return view.findByRole('button', { name: m.av_confirm_button() });
}

export const ConfirmDecisionJourney: Story = {
  tags: ['interaction', '!dev'],
  play: async ({ canvasElement }) => {
    const view = within(canvasElement);
    await view.findByRole('heading', { name: m.av_review_title() });
    const evidence = await view.findByText(m.av_evidence());
    evidence.focus();
    await expect(evidence).toHaveFocus();
    await userEvent.click(evidence);
    await expect(evidence.closest('details')).toHaveAttribute('open');
    const confirm = await prepareDecision(
      view,
      'Checked the official domain challenge and confirmed authority through the publisher.',
    );
    await expect(confirm).toBeVisible();
    await expect(attempts).toHaveLength(0);
    await userEvent.click(confirm);
    await view.findByText(m.av_empty());
    await expect(view.getByText(m.av_approval_accepted())).toBeVisible();
    await expect(view.getByRole('link', { name: m.av_status_title() })).toBeVisible();
  },
};

export const ResumeDecisionJourney: Story = {
  tags: ['interaction', '!dev'],
  args: { fixture: 'lost-response' },
  play: async ({ canvasElement }) => {
    const view = within(canvasElement);
    await userEvent.click(await view.findByText(m.av_evidence()));
    const confirm = await prepareDecision(view, savedDecision.reason);
    await userEvent.click(confirm);
    await view.findByText(m.av_resume_help());
    await expect(view.queryByText(m.av_approval_accepted())).not.toBeInTheDocument();
    const saved = readAttempt(sessionStorage, decisionScope);
    await expect(saved).toEqual({
      ...savedDecision,
      key: expect.stringMatching(/^[\da-f-]{36}$/i),
    });
    await expect(attempts).toEqual([
      {
        key: JSON.stringify(saved?.key),
        path: `/v1/verification-requests/${requestId}:approve`,
        body: { reason: savedDecision.reason },
      },
    ]);
    const resume = view.getByRole('button', { name: m.av_resume({ action: m.av_approve() }) });
    await waitFor(() => expect(resume).toBeEnabled());
    await userEvent.click(resume);
    await waitFor(() => expect(readAttempt(sessionStorage, decisionScope)).toBeNull());
    await expect(attempts).toHaveLength(2);
    await expect(attempts[1]).toEqual(attempts[0]);
    await view.findByText(m.av_empty());
    await expect(view.queryByRole('button', { name: m.av_resume({ action: m.av_approve() }) })).toBeNull();
  },
};

export const VerificationStatusNavigation: Story = {
  tags: ['interaction', '!dev'],
  play: async ({ canvasElement }) => {
    const view = within(canvasElement);
    const before = canvasElement.ownerDocument.location.href;
    await userEvent.click(await view.findByRole('link', { name: m.av_status_title() }));
    await view.findByRole('heading', { name: m.agentclaim_title() });
    await view.findByText(m.av_pending());
    await expect(canvasElement.ownerDocument.location.href).toBe(before);
  },
};

export const Pagination: Story = {
  tags: ['interaction', '!dev'],
  play: async ({ canvasElement }) => {
    const view = within(canvasElement);
    await userEvent.click(await view.findByRole('button', { name: m.av_next_page() }));
    await view.findByText(m.av_empty());
    await userEvent.click(view.getByRole('button', { name: m.av_previous_page() }));
    await view.findByText(m.av_evidence());
    await userEvent.click(view.getByRole('button', { name: m.av_next_page() }));
    await view.findByText(m.av_empty());
    await userEvent.click(view.getByRole('button', { name: m.av_first_page() }));
    await view.findByText(m.av_evidence());
  },
};

import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn, userEvent, within } from 'storybook/test';
import { DecisionPageView, type DecisionAppealAction } from '../../../moderation/decision-page';
import { m } from '../../../paraglide/messages.js';
import { AppShell } from '../../../shell/shell';
import { prepareStoryServerRequests } from '../../../../.storybook/react-start';
import { PageStory, PatternStory } from '../../page';
import { reporterStatusViewports } from '../reports/fixtures';
import { decisionNow, openDecision, pendingDecision } from './fixtures';
import * as pattern from './recipient-decision-region.stories';

// Fixture-derived illustration, not native evidence: long reasons/references exercise wrapping while the target stays withheld.
const longId = (value: string) => `${value}-${value}-${value}`;
const longDecisionReason = Array.from(
  { length: 8 },
  (_, index) => `Decision reason paragraph ${index + 1}: ${openDecision.decision.statement}`,
).join('\n\n');
const longReferencePage = {
  ...pendingDecision,
  decision: {
    ...pendingDecision.decision,
    id: longId(pendingDecision.decision.id),
    targetId: longId(pendingDecision.decision.targetId),
    statement: longDecisionReason,
    appeal: {
      ...pendingDecision.decision.appeal!,
      id: longId(pendingDecision.decision.appeal!.id),
    },
  },
};

const meta = {
  title: 'Moderation/Decisions/Recipient Decision',
  tags: ['api-owner'],
  id: 'pages-community-moderation-decision',
  component: DecisionPageView,
  parameters: { layout: 'fullscreen', viewport: { options: reporterStatusViewports } },
  decorators: [
    (Story, context) =>
      context.parameters.routed ? (
        <Story />
      ) : (
        <PatternStory visitor="Signed In" path={`/moderation/decisions/${openDecision.decision.id}`}>
          <AppShell>
            <Story />
          </AppShell>
        </PatternStory>
      ),
  ],
  args: {
    page: openDecision,
    now: decisionNow,
    onAppeal: fn<DecisionAppealAction>(async () => ({ state: 'acknowledged', readback: { state: 'unavailable' } })),
    onRefresh: fn(async () => openDecision),
  },
} satisfies Meta<typeof DecisionPageView>;
export default meta;
type Story = StoryObj<typeof meta>;
export const Open: Story = {
  ...pattern.Open,
  play: async (context) => {
    const main = await within(context.canvasElement).findByRole('main');
    await expect(await within(main).findByRole('heading', { name: m.decision_heading(), level: 1 })).toBeVisible();
    await pattern.Open.play!(context);
  },
};
export const Pending: Story = { ...pattern.Pending };
export const Reversed: Story = { ...pattern.Reversed };
export const Upheld: Story = { ...pattern.Upheld };
export const Expired: Story = { ...pattern.Expired };
export const ContextUnavailable: Story = { ...pattern.ContextUnavailable };
export const AdviceUnavailable: Story = { ...pattern.AdviceUnavailable };
export const UnsupportedBoard: Story = { ...pattern.UnsupportedBoard };
export const ConcealedContext: Story = { ...pattern.ConcealedContext };
export const KeyboardSubmit: Story = { ...pattern.KeyboardSubmit, tags: ['interaction'] };
export const LostAcknowledgementRetry: Story = { ...pattern.LostAcknowledgementRetry, tags: ['interaction'] };
export const ReplacementDuringCommand: Story = { ...pattern.ReplacementDuringCommand, tags: ['interaction'] };
export const KeyboardContextReturn: Story = { ...pattern.KeyboardContextReturn, tags: ['interaction'] };
export const Loading: Story = { ...pattern.Loading };
export const ReadUnavailable: Story = { ...pattern.ReadUnavailable };
export const ReadClosed: Story = { ...pattern.ReadClosed };
export const PlatformClosed: Story = { ...pattern.PlatformClosed };
export const RefreshRecovery: Story = { ...pattern.RefreshRecovery, tags: ['interaction'] };

export const IllustrativeLongReferences: Story = {
  tags: ['interaction'],
  name: 'Illustrative long references (fixture-derived)',
  args: { page: longReferencePage },
  play: async ({ canvasElement }) => {
    const view = within(canvasElement);
    await expect(view.getByRole('heading', { level: 1, name: m.decision_heading() })).toBeVisible();
    await expect(view.getByText(m.decision_target_concealed())).toBeVisible();
    await expect(view.queryByRole('link', { name: /affected by this decision/i })).toBeNull();
    await expect(
      canvasElement.querySelector('section[aria-labelledby="decision-reasons"] blockquote')?.textContent,
    ).toBe(longDecisionReason);
    await expect(view.getByText(m.decision_appeal_pending())).toBeVisible();
    const header = canvasElement.querySelector('article[aria-labelledby="decision-heading"] > header')!;
    await expect(header.querySelector('time[datetime="2027-04-02T09:30:00.000Z"]')).toBeVisible();
    const reference = view.getByText(m.moderation_workbench_case_reference(), { exact: true });
    await userEvent.click(reference);
    await expect(view.getByText(longReferencePage.decision.id, { exact: true })).toBeVisible();
    await expect(view.getByText(longReferencePage.decision.appeal!.id, { exact: true })).toBeVisible();
    await expect(view.queryByText(longReferencePage.decision.targetId, { exact: true })).toBeNull();
    expect(canvasElement.innerHTML).not.toContain(longReferencePage.decision.targetId);
  },
};

export const PendingReceipt: Story = {
  tags: ['interaction'],
  parameters: { routed: true },
  render: () => (
    <PageStory
      path="/moderation/decisions/0192f3a0-6c1e-7b2a-9d4e-000000000011"
      visitor="Signed In"
      credentialMode="session"
      prepareFixture={prepareStoryServerRequests}
    />
  ),
  play: async ({ canvasElement }) => {
    const view = within(canvasElement);
    await expect(await view.findByText(m.decision_appeal_pending())).toBeVisible();
    await expect(view.getByText(m.decision_target_concealed())).toBeVisible();
    await expect(view.queryByRole('textbox')).toBeNull();
    await expect(view.queryByRole('button', { name: m.decision_appeal_submit() })).toBeNull();
    await expect(view.getByRole('link', { name: m.decision_back() })).toHaveAttribute(
      'href',
      expect.stringContaining('/inbox'),
    );
    await userEvent.click(view.getByText(m.moderation_workbench_case_reference()));
    await expect(view.getByText('0192f3a0-6c1e-7b2a-9d4e-000000000012', { exact: true })).toBeVisible();
    await expect(canvasElement.innerHTML).not.toContain('decision-post');
  },
};

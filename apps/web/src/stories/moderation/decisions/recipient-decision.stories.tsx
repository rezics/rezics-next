import type { Meta, StoryObj } from '@storybook/react-vite';
import { useRef, useState } from 'react';
import { expect, fn, userEvent, within, waitFor, type Mock } from 'storybook/test';
import { DecisionPageView, DecisionReadStatus, type DecisionAppealAction } from '../../../moderation/decision-page';
import type { DecisionPage } from '../../../moderation/decision-read';
import { m } from '../../../paraglide/messages.js';
import { localizeHref } from '../../../paraglide/runtime.js';
import { AppShell } from '../../../shell/shell';
import { prepareStoryServerRequests } from '../../../../.storybook/react-start';
import { PageStory, PatternStory } from '../../page';
import { reporterStatusViewports } from '../reports/fixtures';
import { Button } from '@rezics/ui/shadcn/button';
import {
  decisionNow,
  expiredDecision,
  openDecision,
  pendingDecision,
  resolvedDecision,
  unavailableAdviceDecision,
  unavailableContextDecision,
  unsupportedDecision,
  appealDraft,
  restoredVersion,
} from './fixtures';

const emptyCommand: DecisionAppealAction = async () => ({ state: 'failed' });

// Exercise wrapping with long reasons and references while the target stays withheld.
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

const fullDecisionReason = Array.from(
  { length: 10 },
  (_, index) =>
    `Reason detail ${index + 1}: the report was reviewed against the community rules and the material supplied with the original post. The decision records why the identified information had to be removed and what the author can appeal.`,
).join('\n\n');
const fullAppealReviewStatement = [
  'The independent reviewer checked the original decision, the context available at the time and the additional statement submitted with the appeal.',
  'The public event information was published by its organization for that purpose, and the review found no private contact details in the affected post.',
  'The reviewer therefore reversed the original takedown and retained the complete explanation with the resolution date.',
].join('\n\n');
const withFullReason = (page: DecisionPage): DecisionPage => ({
  ...page,
  decision: { ...page.decision, statement: fullDecisionReason },
});
const fullOpenDecision = withFullReason(openDecision);
const fullPendingDecision = withFullReason(pendingDecision);
const fullResolvedDecision = (outcome: 'reversed' | 'upheld') => {
  const page = resolvedDecision(outcome);
  return {
    ...page,
    decision: {
      ...page.decision,
      statement: fullDecisionReason,
      appeal: {
        ...page.decision.appeal!,
        statement: outcome === 'reversed' ? fullAppealReviewStatement : page.decision.appeal!.statement,
      },
    },
  } satisfies DecisionPage;
};

export const Open: Story = {
  args: { page: fullOpenDecision },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const main = await canvas.findByRole('main');
    await expect(await within(main).findByRole('heading', { name: m.decision_heading(), level: 1 })).toBeVisible();
    const article = await canvas.findByRole('article', { name: m.decision_heading() });
    const view = within(article);
    await expect(canvas.getAllByRole('heading', { level: 1 })).toHaveLength(1);
    const back = view.getByRole('link', { name: m.decision_back() });
    await expect(back).toHaveAttribute('href', localizeHref('/inbox'));
    await expect(view.getByRole('heading', { level: 2, name: m.decision_current_outcome() })).toBeVisible();
    await expect(view.getByRole('heading', { level: 2, name: m.decision_original_heading() })).toBeVisible();
    await expect(view.getByRole('heading', { level: 2, name: m.decision_current_target() })).toBeVisible();
    await expect(view.getByRole('heading', { level: 2, name: m.decision_appeal_heading() })).toBeVisible();
    await expect(view.getByRole('heading', { level: 3, name: m.decision_reasons_heading() })).toBeVisible();
    await expect(
      canvasElement.querySelector('#decision-reasons')?.parentElement?.querySelector('blockquote')?.textContent,
    ).toBe(fullDecisionReason);
    await expect(view.getByText(m.decision_target_concealed())).toBeVisible();
    const form = within(view.getByRole('form', { name: m.decision_appeal_heading() }));
    const statement = form.getByRole('textbox', { name: m.decision_appeal_prompt() });
    await expect(statement).toBeVisible();
    await expect(statement).toHaveAccessibleDescription(m.decision_appeal_count({ count: 0 }));
    await expect(form.getByRole('button', { name: m.decision_appeal_submit() })).toBeVisible();
    await expect(view.getAllByRole('link')).toHaveLength(1);
    await expect(article.innerHTML).not.toContain(fullOpenDecision.decision.targetId);
  },
};
export const Pending: Story = {
  args: { page: fullPendingDecision },
  play: async ({ canvasElement }) => {
    const view = within(canvasElement);
    await expect(view.getByText(m.decision_appeal_pending())).toBeVisible();
    await expect(canvasElement.querySelector('form')).toBeNull();
    await expect(view.queryByRole('textbox')).toBeNull();
  },
};
export const ReversedVersion: Story = {
  args: { page: restoredVersion, onRefresh: async () => restoredVersion },
};
export const Reversed: Story = {
  args: { page: fullResolvedDecision('reversed') },
  play: async ({ canvasElement }) => {
    const view = within(canvasElement);
    await expect(view.getByText(m.decision_appeal_reversed())).toBeVisible();
    await expect(
      canvasElement.querySelector('#decision-reasons')?.parentElement?.querySelector('blockquote')?.textContent,
    ).toBe(fullDecisionReason);
    await expect(
      canvasElement.querySelector('#decision-appeal')?.parentElement?.querySelector('blockquote')?.textContent,
    ).toBe(fullAppealReviewStatement);
    await expect(view.queryByRole('textbox')).toBeNull();
  },
};
export const Upheld: Story = {
  args: { page: fullResolvedDecision('upheld') },
  play: async ({ canvasElement }) => {
    const view = within(canvasElement);
    await expect(view.getByText(m.decision_appeal_upheld())).toBeVisible();
    await expect(
      canvasElement.querySelector('#decision-appeal')?.parentElement?.querySelector('blockquote')?.textContent,
    ).toBe(resolvedDecision('upheld').decision.appeal!.statement);
    await expect(canvasElement.querySelector('time[datetime="2026-10-30T10:15:00.000Z"]')).not.toBeNull();
    await expect(canvasElement.querySelector('form')).toBeNull();
  },
};
export const Expired: Story = { args: { page: expiredDecision } };
export const ContextUnavailable: Story = { args: { page: unavailableContextDecision } };
export const AdviceUnavailable: Story = { args: { page: unavailableAdviceDecision } };
export const UnsupportedBoard: Story = { args: { page: unsupportedDecision } };
export const ConcealedContext: Story = { args: { page: openDecision } };
export const Loading: Story = { render: () => <DecisionReadStatus state="loading" /> };
export const ReadUnavailable: Story = {
  render: () => <DecisionReadStatus state="unavailable" onRetry={fn()} />,
};
export const ReadClosed: Story = { render: () => <DecisionReadStatus state="closed" /> };
export const PlatformClosed: Story = { render: () => <DecisionReadStatus state="platform-closed" /> };
export const RefreshRecovery: Story = {
  tags: ['interaction'],
  args: {
    page: fullOpenDecision,
    onRefresh: fn(async () => fullOpenDecision),
  },
  play: async ({ canvasElement, args }) => {
    (args.onRefresh as Mock).mockRejectedValueOnce(new Error('Read unavailable'));
    const view = within(canvasElement);
    await userEvent.click(view.getByRole('button', { name: m.decision_refresh() }));
    await expect(await view.findByRole('alert')).toHaveTextContent(m.moderation_decision_read_unavailable());
    await expect(canvasElement.querySelector('#decision-reasons')).toBeNull();
    await userEvent.click(view.getByRole('button', { name: m.moderation_decision_read_retry() }));
    await view.findByRole('heading', { name: m.decision_original_heading() });
    await expect(canvasElement.querySelector('blockquote')?.textContent).toBe(fullDecisionReason);
    await expect(args.onRefresh).toHaveBeenCalledTimes(2);
    await expect(args.onAppeal).not.toHaveBeenCalled();
  },
};

// The actual presenter owns intent, command/readback separation and focus in these connected examples.
const pendingReadback = {
  state: 'available' as const,
  decision: pendingDecision.decision,
  nativeSourceFingerprint: openDecision.nativeSourceFingerprint,
};
export const KeyboardSubmit: Story = {
  tags: ['interaction'],
  args: { onAppeal: fn<DecisionAppealAction>(async () => ({ state: 'acknowledged', readback: pendingReadback })) },
  play: async ({ canvasElement, args }) => {
    const view = within(canvasElement);
    await userEvent.type(view.getByRole('textbox'), appealDraft);
    const submit = view.getByRole('button', { name: m.decision_appeal_submit() });
    submit.focus();
    await userEvent.keyboard('{Enter}');
    await expect(await view.findByText(m.decision_appeal_pending())).toHaveFocus();
    await expect(view.getByText(m.decision_appeal_acknowledged())).toBeVisible();
    await expect(args.onAppeal).toHaveBeenCalledTimes(1);
  },
};
export const ConfirmedBeforeReadback: Story = {
  tags: ['interaction'],
  args: {
    onAppeal: fn<DecisionAppealAction>(async () => ({
      state: 'acknowledged',
      receiptId: pendingDecision.decision.appeal!.id,
      readback: { ...pendingReadback, decision: openDecision.decision },
    })),
    onRefresh: fn(async () => ({ ...pendingDecision, nativeSourceFingerprint: openDecision.nativeSourceFingerprint })),
  },
  play: async ({ canvasElement, args }) => {
    const view = within(canvasElement);
    await userEvent.type(view.getByRole('textbox'), appealDraft);
    await userEvent.click(view.getByRole('button', { name: m.decision_appeal_submit() }));
    await expect(await view.findByText(m.decision_appeal_acknowledged())).toBeVisible();
    await expect(await view.findByText(m.decision_appeal_pending(), {}, { timeout: 5000 })).toBeVisible();
    await expect(args.onRefresh).toHaveBeenCalledTimes(1);
    await expect(args.onAppeal).toHaveBeenCalledTimes(1);
  },
};

export const LostAcknowledgementRetry: Story = {
  tags: ['interaction'],
  args: { onAppeal: fn<DecisionAppealAction>(async () => ({ state: 'acknowledged', readback: pendingReadback })) },
  play: async ({ canvasElement, args }) => {
    const send = args.onAppeal as Mock<DecisionAppealAction>;
    send.mockResolvedValueOnce({ state: 'failed' });
    const view = within(canvasElement);
    await userEvent.type(view.getByRole('textbox'), appealDraft);
    view.getByRole('button', { name: m.decision_appeal_submit() }).focus();
    await userEvent.keyboard('{Enter}');
    await expect(await view.findByText(m.decision_appeal_uncertain())).toBeVisible();
    await waitFor(() => expect(args.onRefresh).toHaveBeenCalledTimes(1));
    await expect(view.getByText(m.decision_appeal_uncertain())).toBeVisible();
    const retry = view.getByRole('button', { name: m.decision_retry_same() });
    await waitFor(() => expect(retry).toBeEnabled());
    retry.focus();
    await userEvent.keyboard('{Enter}');
    await expect(await view.findByText(m.decision_appeal_pending())).toHaveFocus();
    const calls = send.mock.calls;
    await expect(calls).toHaveLength(2);
    await expect(calls[1]![0]).toBe(calls[0]![0]);
  },
};
function ReplacedOperation() {
  const [page, setPage] = useState(openDecision);
  const finish = useRef<((result: Awaited<ReturnType<DecisionAppealAction>>) => void) | null>(null);
  const send = useRef<DecisionAppealAction>(
    () =>
      new Promise((resolve) => {
        finish.current = resolve;
      }),
  ).current;
  const refresh = useRef(async () => openDecision).current;
  return (
    <>
      <Button
        type="button"
        variant="outline"
        size="sm"
        onClick={() => {
          setPage({ ...openDecision, nativeSourceFingerprint: 'replacement-native-source' });
          queueMicrotask(() => finish.current?.({ state: 'acknowledged', readback: pendingReadback }));
        }}
      >
        Replace native source
      </Button>
      <DecisionPageView page={page} now={decisionNow} onAppeal={send} onRefresh={refresh} />
    </>
  );
}
export const ReplacementDuringCommand: Story = {
  tags: ['interaction'],
  render: () => <ReplacedOperation />,
  play: async ({ canvasElement }) => {
    const view = within(canvasElement);
    await userEvent.type(view.getByRole('textbox'), appealDraft);
    await userEvent.click(view.getByRole('button', { name: m.decision_appeal_submit() }));
    await userEvent.click(view.getByRole('button', { name: 'Replace native source' }));
    await waitFor(() => expect(view.getByRole('textbox')).toHaveValue(''));
    await expect(view.queryByText(m.decision_appeal_acknowledged())).toBeNull();
  },
};
function ContextReturn() {
  const [away, setAway] = useState(false);
  const page = useRef(resolvedDecision('reversed')).current;
  const focusReturn = useRef(false);
  const refresh = useRef(async () => page).current;
  return away ? (
    <article className="space-y-4">
      <h1>Current context after reversal</h1>
      <Button
        type="button"
        variant="outline"
        size="sm"
        onClick={() => {
          focusReturn.current = true;
          setAway(false);
        }}
      >
        {m.decision_heading()}
      </Button>
    </article>
  ) : (
    <div
      ref={(node) => {
        if (node && focusReturn.current) {
          focusReturn.current = false;
          node.querySelector<HTMLAnchorElement>('a[href*="/threads/"]')?.focus();
        }
      }}
      onClickCapture={(event) => {
        if ((event.target as Element).closest('a[href*="/threads/"]')) {
          event.preventDefault();
          setAway(true);
        }
      }}
    >
      <DecisionPageView page={page} now={decisionNow} onAppeal={emptyCommand} onRefresh={refresh} />
    </div>
  );
}
export const KeyboardContextReturn: Story = {
  tags: ['interaction'],
  render: () => <ContextReturn />,
  play: async ({ canvasElement }) => {
    const view = within(canvasElement);
    const target = view.getByRole('link', { name: 'Current context after reversal' });
    await expect(target).toHaveAttribute('href', expect.stringContaining('/threads/original-thread/'));
    target.focus();
    await userEvent.keyboard('{Enter}');
    await expect(view.getByRole('heading', { level: 1, name: 'Current context after reversal' })).toBeVisible();
    view.getByRole('button', { name: m.decision_heading() }).focus();
    await userEvent.keyboard('{Enter}');
    await expect(view.getByRole('link', { name: 'Current context after reversal' })).toHaveFocus();
  },
};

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

import { useState, type ComponentProps } from 'react';
import { shortenIdentifier } from '@rezics/ui/short-identifier';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn, userEvent, within } from 'storybook/test';
import { WorkbenchCaseDetail } from '../../../moderation/workbench-case';
import { workbenchCaseHref, workbenchCaseQueueHref } from '../../../moderation/workbench-case/read-model';
import type { ReportQueueAction } from '../../../moderation/reports-view-action';
import type { Report, ResolvedReportTarget } from '../../../moderation/reports-read';
import { m } from '../../../paraglide/messages.js';
import { getLocale, localizeHref } from '../../../paraglide/runtime.js';
import { AppShell } from '../../../shell/shell';
import { exactRevisionHref } from '../../../threads/exact-revision-href';
import { prepareReportReads } from '../../moderation/reports/fixtures';
import { ruleRef, rulesPath, rulesRevision } from '../../moderation/reports/rule';
import { PageStory, PatternStory } from '../../page';
import { queueViewports } from './fixtures';

const report: Report = {
  id: '0192f3a0-6c1e-7b2a-9d4e-000000000201',
  target: { kind: 'post', id: '0192f3a0-6c1e-7b2a-9d4e-000000000202' },
  revisionId: '0192f3a0-6c1e-7b2a-9d4e-000000000203',
  reason: 'spam',
  evidence:
    'This post links to an unrelated shop. I saw the same invitation on three other reading group threads this morning.',
  createdAt: '2026-10-01T09:30:00.000Z',
  outcome: null,
  resolvedAt: null,
};

const current: ResolvedReportTarget = {
  key: `post:${report.target.id}`,
  kind: 'post',
  value: {
    post: {
      id: report.target.id,
      availability: 'available',
      revisionId: '0192f3a0-6c1e-7b2a-9d4e-000000000206',
      body: 'I removed the shop link. Can we still meet by the station at six?',
    },
  },
};

const revision = {
  post: {
    id: report.target.id,
    revisionId: report.revisionId,
    availability: 'available',
    body: 'Join our reading group and order a new phone at half price today!',
  },
};

const placeId = '0192f3a0-6c1e-7b2a-9d4e-000000000204';
const currentDestination = {
  placeId,
  threadId: '0192f3a0-6c1e-7b2a-9d4e-000000000205',
};
const caseSearch = { boardId: placeId, status: 'pending', targetKind: 'post', order: 'oldest', cursor: 'old' } as const;
const queueHref = workbenchCaseQueueHref(caseSearch);

const meta = {
  title: 'Staff/Moderation/Case Inspection',
  id: 'pages-moderation-case-inspection',
  component: WorkbenchCaseDetail,
  parameters: { layout: 'fullscreen', viewport: { options: queueViewports } },
  decorators: [
    (Story, context) =>
      context.parameters.routed ? (
        <Story />
      ) : (
        <PatternStory visitor="Signed In" path={workbenchCaseHref(report.id, caseSearch)}>
          <AppShell>
            <Story />
          </AppShell>
        </PatternStory>
      ),
  ],
  render: (args) => <WorkbenchCaseDetail {...args} queueHref={localizeHref(args.queueHref)} />,
  args: {
    report,
    boardId: placeId,
    target: current,
    revision: revision.post,
    currentState: 'available',
    destination: currentDestination,
    actionAdvice: { dismiss: true, takeDown: false },
    queueHref,
    isCurrent: () => true,
    register: () => () => {},
    onAction: fn<ReportQueueAction>(async () => ({ ok: true })),
  },
} satisfies Meta<typeof WorkbenchCaseDetail>;
export default meta;
type Story = StoryObj<typeof meta>;

export const ReportedAndCurrent: Story = {
  tags: ['interaction'],
  play: async ({ canvasElement, args }) => {
    const main = await within(canvasElement).findByRole('main');
    const canvas = within(main);
    await expect(await canvas.findByRole('heading', { level: 1 })).toHaveTextContent(m.moderation_queue_submission());
    await expect(canvas.getByRole('heading', { name: m.moderation_reported_revision_label() })).toBeVisible();
    await expect(canvas.getByText('Join our reading group and order a new phone at half price today!')).toBeVisible();
    await expect(canvas.getByText('I removed the shop link. Can we still meet by the station at six?')).toBeVisible();
    await expect(canvas.getByText(report.evidence!)).toBeVisible();
    await expect(canvas.getByRole('navigation', { name: m.moderation_current_destination() })).toBeVisible();
    const thread = canvas.getByRole('link', { name: m.moderation_signals_open() });
    const address = new URL(thread.getAttribute('href')!, window.location.origin);
    await expect(address.pathname).toBe(localizeHref(`/threads/${currentDestination.threadId}`));
    await expect(address.searchParams.get('post')).toBe(report.target.id);
    await expect(address.hash).toBe(`#post-${report.target.id}`);
    thread.focus();
    await expect(thread).toHaveFocus();
    const back = canvas.getByRole('link', { name: m.moderation_workbench_history_return() });
    await expect(back).toHaveAttribute('href', localizeHref(queueHref));
    const review = within(await canvas.findByRole('form', { name: m.moderation_queue_review() }));
    await expect(review.getByText(m.moderation_queue_dismiss_hint())).toBeVisible();
    await expect(review.getByText(shortenIdentifier(report.target.id), { exact: true })).toBeVisible();
    await expect(review.queryByText(shortenIdentifier(report.id))).toBeNull();
    await expect(review.queryByRole('button', { name: m.moderation_take_down() })).toBeNull();
    await expect(review.queryByRole('textbox')).toBeNull();
    await expect(review.getByRole('button', { name: m.moderation_dismiss() })).toBeEnabled();
    await expect(args.onAction).not.toHaveBeenCalled();
  },
};

function VersionOutcome(args: ComponentProps<typeof WorkbenchCaseDetail>) {
  const [closed, setClosed] = useState(false);
  return (
    <WorkbenchCaseDetail
      {...args}
      queueHref={localizeHref(args.queueHref)}
      {...(closed
        ? {
            report: { ...args.report, outcome: 'actioned' as const, resolvedAt: '2026-10-02T11:15:00.000Z' },
            reportedRevisionState: 'withheld' as const,
            revision: null,
            actionAdvice: { dismiss: false, takeDown: false },
          }
        : {})}
      observe={async () => {
        setClosed(true);
        return 'actioned';
      }}
    />
  );
}

export const VersionRestrictionRetry: Story = {
  tags: ['interaction'],
  render: (args) => <VersionOutcome {...args} />,
  args: {
    actionAdvice: { dismiss: true, takeDown: true, restrictRevision: true },
    reportedRevisionState: 'available',
  },
  beforeEach: ({ args }) => {
    let original: Parameters<ReportQueueAction>[0] | undefined;
    args.onAction = fn<ReportQueueAction>(async (input) => {
      if (!original) {
        original = input;
        return { ok: false, state: 'uncertain' };
      }
      return JSON.stringify(input) === JSON.stringify(original) ? { ok: true } : { ok: false, state: 'conflict' };
    });
  },
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    await userEvent.click(await canvas.findByRole('radio', { name: m.modversion_public() }));
    const reason = 'The earlier post exposed a private address.';
    await userEvent.type(canvas.getByRole('textbox', { name: m.moderation_reason_label() }), reason);
    await userEvent.click(canvas.getByRole('button', { name: m.modversion_apply() }));
    const retry = await canvas.findByRole('button', { name: m.moderation_queue_retry_action() });
    await expect(canvas.queryByText(m.moderation_actioned())).toBeNull();
    await userEvent.click(retry);
    await expect(await canvas.findByText(m.moderation_actioned())).toBeVisible();
    await expect(canvas.getByText(reason)).toBeVisible();
    await expect(canvas.queryByText(m.moderation_queue_projection_pending())).toBeNull();
    await expect(args.onAction).toHaveBeenCalledTimes(2);
  },
};

export const CurrentTargetWithheld: Story = {
  args: {
    target: { ...current, value: null },
    currentState: 'withheld',
    destination: null,
    actionAdvice: { dismiss: false, takeDown: false },
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText(m.moderation_target_withheld())).toBeVisible();
    await expect(
      canvas.queryByText('I removed the shop link. Can we still meet by the station at six?'),
    ).not.toBeInTheDocument();
    await expect(canvas.queryByRole('form', { name: m.moderation_queue_review() })).toBeNull();
    await expect(canvas.getByText('Join our reading group and order a new phone at half price today!')).toBeVisible();
    await expect(
      canvas.queryByRole('navigation', { name: m.moderation_current_destination() }),
    ).not.toBeInTheDocument();
  },
};

export const ResolvedCase: Story = {
  tags: ['interaction'],
  args: {
    report: { ...report, outcome: 'dismissed', resolvedAt: '2026-10-02T11:15:00.000Z' },
    target: { ...current, value: null },
    currentState: 'withheld',
    destination: null,
    actionAdvice: { dismiss: false, takeDown: false },
  },
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText(m.moderation_dismissed(), { exact: true })).toBeVisible();
    await expect(canvas.getByText('Join our reading group and order a new phone at half price today!')).toBeVisible();
    await expect(canvas.getByText(report.evidence!)).toBeVisible();
    await expect(canvas.getByText(m.moderation_target_withheld())).toBeVisible();
    await expect(canvas.queryByRole('form', { name: m.moderation_queue_review() })).not.toBeInTheDocument();
    await userEvent.click(canvas.getByText(m.moderation_queue_details_reference(), { exact: true }));
    await expect(
      within(canvasElement.querySelector<HTMLElement>('article[aria-labelledby] details')!).getByText(report.id, {
        exact: true,
      }),
    ).toBeVisible();
    await expect(args.onAction).not.toHaveBeenCalled();
  },
};

const prepareCase = prepareReportReads((url) => {
  if (url.pathname === rulesPath) return rulesRevision;
  if (url.pathname !== `/v1/reports/${report.id}` || url.searchParams.has('view')) return;
  return {
    report: { ...report, reason: 'realm_rule', ruleRef },
    inspection: {
      reportedRevision: { state: 'available', value: revision.post, destination: null },
      currentTarget: {
        state: 'available',
        value: {
          id: report.target.id,
          revisionId: '0192f3a0-6c1e-7b2a-9d4e-000000000206',
          availability: 'available',
          body: 'I removed the shop link. Can we still meet by the station at six?',
        },
        destination: currentDestination,
      },
      viewer: { canDismiss: true, canTakeDown: true, canRestrictRevision: true },
    },
  };
});

export const CitedRule: Story = {
  parameters: { routed: true },
  render: () => (
    <PageStory
      visitor="Signed In"
      credentialMode="session"
      path={workbenchCaseHref(report.id, caseSearch)}
      prepareFixture={prepareCase}
    />
  ),
};

export const CurrentRevisionReview: Story = {
  tags: ['interaction'],
  parameters: { routed: true },
  render: () => (
    <PageStory
      visitor="Signed In"
      credentialMode="session"
      path={workbenchCaseHref(report.id, { ...caseSearch, cursor: 'page-two' })}
      prepareFixture={prepareCase}
    />
  ),
  play: async ({ canvasElement }) => {
    const view = within(canvasElement);
    await expect(await view.findByText(report.evidence!)).toBeVisible();
    const back = view.getByRole('link', { name: m.moderation_workbench_history_return() });
    const url = new URL(back.getAttribute('href')!, window.location.origin);
    await expect(url.searchParams.get('cursor')).toBe('page-two');
    await expect(url.searchParams.get('place')).toBe(placeId);
    await expect(view.getByRole('link', { name: m.moderation_rule_open() })).toHaveAttribute(
      'href',
      exactRevisionHref(ruleRef, getLocale()),
    );
    const original = view.getByRole('link', { name: m.revision_history_open_exact() });
    await expect(original).toHaveAttribute(
      'href',
      exactRevisionHref({ postId: report.target.id, revisionId: report.revisionId! }, getLocale()),
    );
    await expect(original).toHaveAttribute('target', '_blank');
    const form = within(await view.findByRole('form', { name: m.moderation_queue_review() }));
    await expect(form.getByRole('button', { name: m.modversion_choose() })).toBeDisabled();
    await userEvent.click(form.getByRole('radio', { name: m.modversion_whole() }));
    await expect(form.getByText(shortenIdentifier('0192f3a0-6c1e-7b2a-9d4e-000000000206'))).toBeVisible();
    await expect(form.queryByText(shortenIdentifier(report.revisionId!))).toBeNull();
    await expect(form.getByRole('textbox')).toBeRequired();
    await expect(form.getByRole('button', { name: m.modversion_whole() })).toBeEnabled();
    await userEvent.click(form.getByRole('radio', { name: m.modversion_public() }));
    await expect(form.getByText(shortenIdentifier(report.revisionId!))).toBeVisible();
    await expect(form.queryByText(shortenIdentifier('0192f3a0-6c1e-7b2a-9d4e-000000000206'))).toBeNull();
  },
};

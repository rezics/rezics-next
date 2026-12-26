import type { ReporterStatus } from '../../../moderation/reporter-status-model';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { createMemoryHistory, createRootRoute, createRouter, RouterProvider } from '@tanstack/react-router';
import { useState } from 'react';
import { AppShell } from '../../../shell/shell';
import { ReporterStatusPage } from '../../../moderation/reporter-status-view';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, userEvent, within } from 'storybook/test';
import { m } from '../../../paraglide/messages.js';
import { localizeHref } from '../../../paraglide/runtime.js';
import { PageStory, PatternStory } from '../../page';
import { prepareReportReads, reporterStatusViewports, submittedReport } from './fixtures';
import { ruleRef, rulesPath, rulesRevision } from './rule';

// Fixture-derived long references exercise the page presenter without claiming a native report receipt.
const longId = (value: string) => `${value}-${value}-${value}`;
const longEvidence = Array.from(
  { length: 8 },
  (_, index) =>
    `Evidence paragraph ${index + 1}: ${submittedReport.evidence} The full explanation remains available to the reporter.`,
).join('\n\n');
const longReferenceReport = {
  ...submittedReport,
  id: longId(submittedReport.id),
  target: { ...submittedReport.target, id: longId(submittedReport.target.id) },
  revisionId: longId(submittedReport.revisionId!),
  evidence: longEvidence,
  targetAvailability: 'unavailable' as const,
};

const meta = {
  title: 'Moderation/Reports/Report Receipt',
  id: 'pages-reporter-status',
  parameters: { layout: 'fullscreen', viewport: { options: reporterStatusViewports } },
} satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;
const receiptId = '01a17a3b-0884-721b-91ef-d7ffd7bb58f3';
function prepareReceipt(targetAvailability: 'available' | 'unavailable', rule?: 'readable' | 'unavailable') {
  return prepareReportReads((url) => {
    if (url.pathname === rulesPath && rule === 'readable') return rulesRevision;
    if (url.pathname !== `/v1/reports/${receiptId}` || url.searchParams.get('view') !== 'reporter') return;
    return {
      report: {
        ...submittedReport,
        ...(rule ? { reason: 'realm_rule', ruleRef } : {}),
        id: receiptId,
        evidence: 'Repeated advertising in this discussion.',
        createdAt: '2026-10-27T08:00:00.000Z',
        outcome: 'dismissed',
        resolvedAt: '2026-10-28T08:00:00.000Z',
        targetAvailability,
      },
    };
  });
}

export const CitedRule: Story = {
  render: () => (
    <PageStory
      visitor="Signed In"
      credentialMode="session"
      accountId={submittedReport.reporterId}
      path={`/moderation/reports/${receiptId}`}
      prepareFixture={prepareReceipt('unavailable', 'readable')}
    />
  ),
};

export const UnavailableRule: Story = {
  render: () => (
    <PageStory
      visitor="Signed In"
      credentialMode="session"
      accountId={submittedReport.reporterId}
      path={`/moderation/reports/${receiptId}`}
      prepareFixture={prepareReceipt('available', 'unavailable')}
    />
  ),
};

export const SubmittedReport: Story = {
  name: 'Reviewed report · dismissed, post unavailable',
  render: () => (
    <PageStory
      visitor="Signed In"
      accountId={submittedReport.reporterId}
      credentialMode="session"
      path={`/moderation/reports/${receiptId}`}
      prepareFixture={prepareReceipt('unavailable')}
    />
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await canvas.findByText('Repeated advertising in this discussion.');
    await canvas.findByRole('heading', { level: 1, name: m.reporter_status_heading() });
    await expect(canvas.getAllByRole('main')).toHaveLength(1);
    const page = within(canvas.getByRole('main'));
    await expect(page.getAllByText(m.moderation_dismissed(), { exact: true })).toHaveLength(1);
    await expect(page.getByText(m.moderation_dismissed(), { exact: true })).toBeVisible();
    await expect(page.getByText(m.reporter_status_dismissed_explanation())).toBeVisible();
    await expect(page.getByText(m.report_spam(), { exact: true })).toBeVisible();
    await expect(page.getByText('Repeated advertising in this discussion.')).toBeVisible();
    await expect(page.getByRole('heading', { level: 2, name: m.reporter_status_timeline() })).toBeVisible();
    await expect(page.getByRole('heading', { level: 2, name: m.reporter_status_submission() })).toBeVisible();
    await expect(page.getByRole('heading', { level: 2, name: m.reporter_status_target() })).toBeVisible();
    await expect(page.getByText(m.moderation_target_unavailable())).toBeVisible();
    await expect(page.getByText(m.reporter_status_submitted(), { exact: true })).toBeVisible();
    await expect(page.getByText(m.reporter_status_reviewed(), { exact: true })).toBeVisible();
    const timeline = page.getByRole('list', { name: m.reporter_status_timeline() });
    await expect(timeline.querySelectorAll('li')).toHaveLength(2);
    await expect(timeline.querySelectorAll('time')).toHaveLength(2);
    await expect(timeline.querySelector('time[datetime="2026-10-27T08:00:00.000Z"]')).not.toBeNull();
    await expect(timeline.querySelector('time[datetime="2026-10-28T08:00:00.000Z"]')).not.toBeNull();
    await expect(timeline.textContent).toContain('UTC');
    await expect(page.queryByText(m.reporter_status_pending(), { exact: true })).toBeNull();
    await expect(page.queryByRole('alert')).toBeNull();
    const back = page.getByRole('link', { name: m.reporter_history_heading() });
    await expect(back).toHaveAttribute('href', localizeHref(`/moderation/reports?reportId=${receiptId}`));
    await expect(page.getAllByRole('link')).toHaveLength(1);
  },
};

export const CurrentTarget: Story = {
  tags: ['interaction'],
  render: () => (
    <PageStory
      visitor="Signed In"
      credentialMode="session"
      accountId={submittedReport.reporterId}
      path={`/moderation/reports/${receiptId}`}
      prepareFixture={prepareReceipt('available')}
    />
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const page = within(await canvas.findByRole('main'));
    await expect(await page.findByText(m.reporter_status_available())).toBeVisible();
    await expect(page.getByText(m.reporter_status_post(), { exact: true })).toBeVisible();
    await expect(page.queryByRole('link', { name: m.reporter_status_post() })).toBeNull();
    await userEvent.click(page.getByText(m.reporter_status_reference(), { exact: true }));
    await expect(within(canvasElement.querySelector('details')!).getByText(receiptId)).toBeVisible();
  },
};

function ReceiptPreview({ report }: { report: ReporterStatus }) {
  return (
    <PatternStory visitor="Signed In" path={`/moderation/reports/${receiptId}`}>
      <AppShell>
        <ReporterStatusPage report={report} />
      </AppShell>
    </PatternStory>
  );
}
export const IllustrativeLongReferences: Story = {
  tags: ['interaction'],
  name: 'Illustrative long references (fixture-derived)',
  render: () => <ReceiptPreview report={longReferenceReport} />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole('heading', { level: 1, name: m.reporter_status_heading() })).toBeVisible();
    await expect(
      canvas.getByText((_, node) => node?.tagName === 'P' && node.textContent === longEvidence).textContent,
    ).toBe(longEvidence);
    await expect(canvas.getByText(m.moderation_target_unavailable())).toBeVisible();
    await expect(canvas.queryByRole('link', { name: m.reporter_status_post() })).toBeNull();
    await userEvent.click(canvas.getByText(m.reporter_status_reference(), { exact: true }));
    const references = within(canvasElement.querySelector('details')!);
    await expect(references.getByText(longReferenceReport.id)).toBeVisible();
    await expect(references.getByText(longReferenceReport.target.id)).toBeVisible();
    await expect(references.getByText(longReferenceReport.revisionId!)).toBeVisible();
  },
};

export const PendingReview: Story = {
  name: 'Illustrative pending review without extra evidence',
  render: () => <ReceiptPreview report={{ ...submittedReport, outcome: null, resolvedAt: null, evidence: null }} />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getAllByText(m.reporter_status_pending(), { exact: true })).toHaveLength(1);
    await expect(canvas.getByText(m.report_spam())).toBeVisible();
    await expect(canvas.getByText(m.reporter_status_evidence_empty())).toBeVisible();
  },
};

/** Explicit page-state fixtures complement the actual routed SubmittedReport story above. */
function ReadStatePage({ state = 'unavailable' }: { state?: 'loading' | 'unavailable' | 'concealed' | 'closed' }) {
  const [cache] = useState(() => new QueryClient());
  const [router] = useState(() => {
    const route = createRootRoute({
      component: () => (
        <AppShell>
          {state === 'unavailable' ? (
            <ReporterStatusPage
              onRetry={async () => {
                throw new Error('Report status unavailable');
              }}
            />
          ) : (
            <ReporterStatusPage state={state} />
          )}
        </AppShell>
      ),
    });
    return createRouter({
      routeTree: route,
      history: createMemoryHistory({ initialEntries: ['/moderation/reports/private'] }),
    });
  });
  return (
    <QueryClientProvider client={cache}>
      <RouterProvider router={router} />
    </QueryClientProvider>
  );
}
export const ReadUnavailable: Story = { render: () => <ReadStatePage /> };
export const SessionRetired: Story = { render: () => <ReadStatePage state="concealed" /> };
export const LoadingStatus: Story = { render: () => <ReadStatePage state="loading" /> };
export const ClosedStatus: Story = { render: () => <ReadStatePage state="closed" /> };

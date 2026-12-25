import type { Meta, StoryObj } from '@storybook/react-vite';
import type { ReactNode } from 'react';
import { expect, userEvent, waitFor, within } from 'storybook/test';
import type {
  ReporterHistoryEntry,
  ReporterHistoryPage as HistoryPage,
} from '../../../moderation/reporter-history/model';
import { ReporterHistoryPage } from '../../../moderation/reporter-history/view';
import { postFiling, prepareReportReads, reporterStatusViewports, submittedReport } from './fixtures';
import { m } from '../../../paraglide/messages.js';
import { localizeHref } from '../../../paraglide/runtime.js';
import { PageStory, PatternStory } from '../../page';

const meta = {
  title: 'Moderation/Reports/Reporter History',
  id: 'pages-moderation-reporter-history',
  parameters: { layout: 'fullscreen', viewport: { options: reporterStatusViewports } },
} satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;

const reportId = '11111111-1111-8111-8111-123411111111';
const targetId = '22222222-2222-7222-8222-234522222222';
const discussion = 'Where should the night train stop after the bridge closes?';
const row: ReporterHistoryEntry = {
  id: reportId,
  target: { kind: 'thread', id: targetId },
  revisionId: null,
  reason: 'spam',
  evidence: 'Repeated advertising in this discussion.',
  createdAt: '2026-10-27T08:00:00.000Z',
  outcome: null,
  resolvedAt: null,
  targetSummary: { state: 'available', label: discussion, href: `/v1/threads/${targetId}` },
  viewer: { ownsReport: true },
  actions: {
    open: { method: 'GET', href: `/v1/reports/${reportId}` },
    follow: { method: 'GET', href: `/v1/reports/${reportId}` },
    target: { method: 'GET', href: `/v1/threads/${targetId}` },
  },
};

function page(
  state: 'ready' | 'preparing',
  entries: ReporterHistoryEntry[],
  selectedReportId: string | null = null,
  nextCursor: string | null = null,
): HistoryPage {
  return {
    state,
    entries,
    selectedReportId,
    nextCursor,
    retry: { cursor: 'opaque/history-cursor' },
    viewer: { kind: 'reporter' },
  };
}

function loaded(value: HistoryPage) {
  return { state: 'loaded' as const, page: value, nativeSourceFingerprint: 'story-native-source' };
}

function Frame({ children }: { children: ReactNode }) {
  return <PatternStory>{children}</PatternStory>;
}

export const Loading: Story = {
  render: () => (
    <Frame>
      <ReporterHistoryPage result={{ state: 'loading' }} query={{}} />
    </Frame>
  ),
};

function suppliedRow(id: string, changes: Partial<ReporterHistoryEntry>): ReporterHistoryEntry {
  return {
    ...row,
    id,
    actions: {
      ...row.actions,
      open: { method: 'GET', href: `/v1/reports/${id}` },
      follow: { method: 'GET', href: `/v1/reports/${id}` },
    },
    ...changes,
  };
}

const resolved = suppliedRow('33333333-3333-8333-8333-345633333333', {
  reason: 'inappropriate',
  outcome: 'actioned',
  resolvedAt: '2026-10-28T08:00:00.000Z',
});
const withheld = suppliedRow('44444444-4444-8444-8444-456744444444', {
  target: { kind: 'realm', id: '55555555-5555-8555-8555-567855555555' },
  targetSummary: { state: 'unavailable' },
  reason: 'native_policy_reason',
  outcome: 'dismissed',
  resolvedAt: '2026-10-29T08:00:00.000Z',
  actions: {
    open: { method: 'GET', href: '/v1/reports/44444444-4444-8444-8444-456744444444' },
    follow: { method: 'GET', href: '/v1/reports/44444444-4444-8444-8444-456744444444' },
    target: null,
  },
});

export const PendingResolvedAndWithheld: Story = {
  name: 'Illustrative pending, resolved and selected withheld target',
  render: () => (
    <Frame>
      <ReporterHistoryPage
        result={loaded(
          page(
            'ready',
            [
              {
                ...row,
                targetSummary: {
                  state: 'available',
                  label:
                    'A long discussion title about shared reading, repeated advertisements and the original submission context',
                  href: `/v1/threads/${targetId}`,
                },
              },
              resolved,
              withheld,
            ],
            withheld.id,
            'next-frontier',
          ),
        )}
        query={{ cursor: 'opaque/history-cursor', reportId: withheld.id }}
      />
    </Frame>
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getAllByText(m.reporter_history_actions_hint())).toHaveLength(1);
    await expect(canvas.getAllByText(m.reporter_status_pending(), { exact: true })).toHaveLength(1);
    await expect(canvas.getAllByText(m.moderation_actioned(), { exact: true })).toHaveLength(1);
    await expect(canvas.getAllByText(m.moderation_dismissed(), { exact: true })).toHaveLength(1);
    await expect(canvas.getByText(m.reporter_history_item_unavailable())).toBeVisible();
    await expect(canvasElement.innerHTML).not.toContain(withheld.target.id);
    const status = canvas.getByRole('link', { name: m.reporter_status_view() });
    const href = new URL(status.getAttribute('href')!, 'https://site.test');
    await expect(href.searchParams.get('historyCursor')).toBe('opaque/history-cursor');
    await expect(href.searchParams.get('historyReportId')).toBe(withheld.id);
  },
};

export const Preparing: Story = {
  name: 'Preparing private history',
  render: () => (
    <Frame>
      <ReporterHistoryPage result={loaded(page('preparing', []))} query={{ cursor: 'opaque/history-cursor' }} />
    </Frame>
  ),
};

export const CompleteEmpty: Story = {
  name: 'Complete empty history',
  render: () => (
    <Frame>
      <ReporterHistoryPage result={loaded(page('ready', []))} query={{}} />
    </Frame>
  ),
};

export const SparseContinuation: Story = {
  name: 'Sparse page with continuation',
  render: () => (
    <Frame>
      <ReporterHistoryPage result={loaded(page('ready', [row], null, 'next-frontier'))} query={{}} />
    </Frame>
  ),
};

export const Denied: Story = {
  name: 'Denied history',
  render: () => (
    <Frame>
      <ReporterHistoryPage result={{ state: 'denied' }} query={{}} />
    </Frame>
  ),
};

export const FailedContinuation: Story = {
  name: 'Failed continuation with exact retry',
  render: () => (
    <Frame>
      <ReporterHistoryPage result={{ state: 'unavailable' }} query={{ cursor: 'opaque/history-cursor' }} />
    </Frame>
  ),
};

export const SelectedUnavailable: Story = {
  name: 'Selected report unavailable',
  render: () => (
    <Frame>
      <ReporterHistoryPage
        result={loaded(page('ready', [], null))}
        query={{ cursor: 'opaque/history-cursor', reportId }}
      />
    </Frame>
  ),
};

export const ExpiredRestart: Story = {
  name: 'Expired history with explicit restart',
  render: () => (
    <Frame>
      <ReporterHistoryPage result={{ state: 'expired' }} query={{ cursor: 'expired-cursor', reportId }} />
    </Frame>
  ),
};

const reviewed = {
  ...row,
  outcome: 'dismissed',
  resolvedAt: '2026-10-28T08:00:00.000Z',
} satisfies ReporterHistoryEntry;
const prepareHistory = prepareReportReads((url) => {
  if (url.pathname === '/v1/reports/me') {
    const selection = url.searchParams.get('reportId');
    return { ...page('ready', [reviewed], selection), retry: { cursor: url.searchParams.get('cursor') } };
  }
  if (url.pathname === `/v1/reports/${reportId}` && url.searchParams.get('view') === 'reporter') {
    return {
      report: {
        id: row.id,
        target: row.target,
        revisionId: row.revisionId,
        reason: row.reason,
        evidence: row.evidence,
        reporterId: submittedReport.reporterId,
        createdAt: row.createdAt,
        outcome: reviewed.outcome,
        resolvedAt: reviewed.resolvedAt,
        targetAvailability: 'available',
      },
    };
  }
});

export const KeyboardHistory: Story = {
  tags: ['interaction'],
  name: 'Select a report, check its latest outcome and return',
  render: () => (
    <PageStory
      visitor="Signed In"
      accountId={submittedReport.reporterId}
      credentialMode="session"
      path="/moderation/reports?cursor=phone-cursor"
      prepareFixture={prepareHistory}
    />
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const report = within(await canvas.findByRole('group', { name: discussion }));
    await expect(report.queryByRole('link', { name: m.reporter_status_view() })).toBeNull();
    const select = report.getByRole('button', { name: m.reporter_history_select() });
    await expect(select).toHaveAttribute('data-report-id', reportId);
    select.focus();
    await userEvent.keyboard('{Enter}');
    const status = await canvas.findByRole('link', { name: m.reporter_status_view() });
    const href = new URL(status.getAttribute('href')!, 'https://site.test');
    await expect(status).toBeVisible();
    await expect(href.pathname).toBe(localizeHref(`/moderation/reports/${reportId}`));
    await expect(href.searchParams.get('historyCursor')).toBeNull();
    await expect(href.searchParams.get('historyReportId')).toBe(reportId);
    await waitFor(() => expect(status).toHaveFocus());
    await expect(status).toHaveAttribute('data-report-id', reportId);
    await userEvent.keyboard('{Enter}');
    await canvas.findByText(m.reporter_status_dismissed_explanation());
    await waitFor(() =>
      expect(canvas.getByRole('heading', { level: 1, name: m.reporter_status_heading() })).toHaveFocus(),
    );
    await expect(canvas.getAllByText(m.moderation_dismissed(), { exact: true })).toHaveLength(1);
    const back = canvas.getByRole('link', { name: m.reporter_history_return() });
    const returnHref = new URL(back.getAttribute('href')!, 'https://site.test');
    await expect(returnHref.pathname).toBe(localizeHref('/moderation/reports'));
    await expect(returnHref.searchParams.get('reportId')).toBe(reportId);
    back.focus();
    await userEvent.keyboard('{Enter}');
    const returnedReport = within(await canvas.findByRole('group', { name: discussion }));
    const returnedSelection = returnedReport.getByRole('link', { name: m.reporter_status_view() });
    await waitFor(() => expect(returnedSelection).toHaveFocus());
    await expect(returnedSelection).toHaveAttribute('data-report-id', reportId);
  },
};

const similar = ['0192f3a0-6c1e-7b2a-9d4e-0f5163d482b9', postFiling.reportId].map((id, index) =>
  suppliedRow(id, {
    target: { kind: 'post', id: index ? postFiling.targetId : targetId },
    revisionId: index ? postFiling.revisionId : submittedReport.revisionId,
    reason: 'off_topic',
    evidence: null,
    targetSummary: { state: 'unavailable' },
    outcome: 'actioned',
    resolvedAt: '2026-10-28T08:00:00.000Z',
    actions: {
      open: { method: 'GET', href: `/v1/reports/${id}` },
      follow: { method: 'GET', href: `/v1/reports/${id}` },
      target: null,
    },
  }),
);

const prepareSimilar = prepareReportReads((url) => {
  if (url.pathname === '/v1/reports/me') {
    return { ...page('ready', similar, url.searchParams.get('reportId')), retry: { cursor: null } };
  }
  const entry = similar.find(({ id }) => url.pathname === `/v1/reports/${id}`);
  if (!entry || url.searchParams.get('view') !== 'reporter') return;
  const { id, target, revisionId, reason, evidence, createdAt, outcome, resolvedAt } = entry;
  return {
    report: {
      id,
      target,
      revisionId,
      reason,
      evidence,
      createdAt,
      outcome,
      resolvedAt,
      reporterId: submittedReport.reporterId,
      targetAvailability: 'unavailable',
    },
  };
});

export const SimilarReports: Story = {
  name: 'Match a receipt after two posts become unavailable',
  render: () => (
    <PageStory
      visitor="Signed In"
      accountId={submittedReport.reporterId}
      credentialMode="session"
      path="/moderation/reports"
      prepareFixture={prepareSimilar}
    />
  ),
};

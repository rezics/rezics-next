import { AppShell } from '../../../shell/shell';
import type { Meta, StoryObj } from '@storybook/react-vite';
import type { ReactNode } from 'react';
import { expect, userEvent, waitFor, within } from 'storybook/test';
import type {
  ReporterHistoryEntry,
  ReporterHistoryPage as HistoryPage,
} from '../../../moderation/reporter-history/model';
import { ReporterHistoryPage } from '../../../moderation/reporter-history/view';
import {
  postFiling,
  prepareAccountReports,
  prepareReportReads,
  reporterStatusViewports,
  submittedReport,
} from './fixtures';
import { ruleRef, rulesPath, rulesRevision } from './rule';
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
  return (
    <PatternStory visitor="Signed In" path="/moderation/reports">
      <AppShell>{children}</AppShell>
    </PatternStory>
  );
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
                reason: 'realm_rule',
                ruleRef,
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
    await expect(canvas.getAllByText(m.reporter_status_pending(), { exact: true })).toHaveLength(1);
    await expect(canvas.getAllByText(m.moderation_actioned(), { exact: true })).toHaveLength(1);
    await expect(canvas.getAllByText(m.moderation_dismissed(), { exact: true })).toHaveLength(1);
    await expect(canvas.getByText(m.reporter_history_item_unavailable())).toBeVisible();
    await expect(canvasElement.innerHTML).not.toContain(withheld.target.id);
    const status = canvas.getAllByRole('link', { name: m.reporter_status_view() })[2]!;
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
  target: { kind: 'post', id: postFiling.targetId },
  revisionId: postFiling.revisionId,
  reason: 'realm_rule',
  ruleRef,
  targetSummary: { state: 'available', label: discussion, href: `/v1/posts/${postFiling.targetId}` },
  actions: { ...row.actions, target: { method: 'GET', href: `/v1/posts/${postFiling.targetId}` } },
  outcome: 'dismissed',
  resolvedAt: '2026-10-28T08:00:00.000Z',
} satisfies ReporterHistoryEntry;
const pending = suppliedRow('0192f3a0-6c1e-7b2a-9d4e-0f5163d482b9', {
  createdAt: '2026-10-30T16:18:00.000Z',
  reason: 'inappropriate',
  evidence: 'A reply included the private address of a passenger.',
});
const older: ReporterHistoryEntry = {
  ...withheld,
  reason: 'spam',
  createdAt: '2026-10-25T08:00:00.000Z',
  evidence: 'An advertisement appeared in every new discussion.',
};
const historyRows = [pending, reviewed];
function prepareHistory() {
  let postUnavailable = false;
  return prepareReportReads((url) => {
    if (url.pathname === rulesPath) return rulesRevision;
    if (url.pathname === '/v1/reports/me') {
      const cursor = url.searchParams.get('cursor');
      const selection = url.searchParams.get('reportId');
      const entries: ReporterHistoryEntry[] = cursor
        ? [older]
        : postUnavailable
          ? [
              pending,
              {
                ...reviewed,
                targetSummary: { state: 'unavailable' },
                actions: { ...reviewed.actions, target: null },
              },
            ]
          : historyRows;
      return {
        ...page(
          'ready',
          entries,
          entries.find((entry) => entry.id === selection)?.id ?? null,
          cursor ? null : 'phone-cursor',
        ),
        retry: { cursor },
      };
    }
    const entry = [...historyRows, older].find(({ id }) => url.pathname === `/v1/reports/${id}`);
    if (!entry || url.searchParams.get('view') !== 'reporter') return;
    if (entry === reviewed) postUnavailable = true;
    const { id, target, revisionId, reason, evidence, createdAt, outcome, resolvedAt } = entry;
    return {
      report: {
        id,
        target,
        revisionId,
        reason,
        ...(entry.ruleRef ? { ruleRef: entry.ruleRef } : {}),
        evidence,
        createdAt,
        outcome,
        resolvedAt,
        reporterId: submittedReport.reporterId,
        targetAvailability: id === pending.id ? 'available' : 'unavailable',
      },
    };
  })();
}

export const MyReports: Story = {
  name: 'My reports',
  render: () => (
    <PageStory
      visitor="Signed In"
      accountId={submittedReport.reporterId}
      credentialMode="session"
      path="/moderation/reports"
      prepareFixture={prepareHistory}
    />
  ),
};

export const SameMinuteReports: Story = {
  name: 'Two spam reports in the same minute',
  render: () => (
    <PageStory
      visitor="Signed In"
      accountId={submittedReport.reporterId}
      credentialMode="session"
      path="/moderation/reports"
      prepareFixture={prepareAccountReports}
    />
  ),
};

export const KeyboardHistory: Story = {
  ...MyReports,
  tags: ['interaction'],
  name: 'Read a decision from an older page and return',
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(
      await canvas.findByRole('button', {
        name: [m.search_window_next(), m.library_window_number({ page: 2 }), m.reporter_history_heading()].join(' · '),
      }),
    );
    await canvas.findByText(m.reporter_history_item_unavailable());
    const status = canvas.getByRole('link', { name: m.reporter_status_view() });
    status.focus();
    await userEvent.keyboard('{Enter}');
    await canvas.findByText(m.reporter_status_dismissed_explanation());
    await waitFor(() =>
      expect(canvas.getByRole('heading', { level: 1, name: m.reporter_status_heading() })).toHaveFocus(),
    );
    const back = canvas.getByRole('link', { name: m.reporter_history_return() });
    const href = new URL(back.getAttribute('href')!, 'https://site.test');
    await expect(href.searchParams.get('cursor')).toBe('phone-cursor');
    await expect(href.searchParams.has('reportId')).toBe(false);
    back.focus();
    await userEvent.keyboard('{Enter}');
    const returned = await canvas.findByRole('link', { name: m.reporter_status_view() });
    await waitFor(() => expect(returned).toHaveFocus());
    await expect(returned).toHaveAttribute('data-report-id', older.id);
    await expect(
      canvas.getByRole('button', {
        name: [m.search_window_previous(), m.library_window_number({ page: 1 }), m.reporter_history_heading()].join(
          ' · ',
        ),
      }),
    ).toBeVisible();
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

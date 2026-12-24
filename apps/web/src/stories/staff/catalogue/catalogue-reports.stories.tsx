import { useState } from 'react';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn, userEvent, within } from 'storybook/test';
import type { CatalogueReport } from '../../../moderation/catalogue-reports-read';
import type { CatalogueReportsPageState } from '../../../moderation/catalogue-reports-journey';
import { CatalogueReportsView, type CatalogueReportsViewProps } from '../../../moderation/catalogue-reports-page';
import { AppShell } from '../../../shell/shell';
import { PatternStory } from '../../page';
import { queueViewports } from '../moderation/fixtures';
import { m } from '../../../paraglide/messages.js';
import { localizeHref } from '../../../paraglide/runtime.js';
import { workbenchQueueHref, workbenchSearch } from '../../../moderation/workbench-queue/scope';

const subjectId = '0192f3a0-6c1e-7b2a-9d4e-000000000301';
const otherSubjectId = '0192f3a0-6c1e-7b2a-9d4e-000000000302';
const reports: CatalogueReport[] = [
  {
    id: '0192f3a0-6c1e-7b2a-9d4e-000000000401',
    target: { kind: 'subject', id: subjectId },
    revisionId: null,
    reason: 'other',
    evidence: 'The catalogue entry exposes a personal address.',
    createdAt: '2026-10-28T10:00:00.000Z',
    outcome: null,
    resolvedAt: null,
  },
  {
    id: '0192f3a0-6c1e-7b2a-9d4e-000000000402',
    target: { kind: 'subject', id: otherSubjectId },
    revisionId: null,
    reason: 'spam',
    evidence: 'Repeated promotional content.',
    createdAt: '2026-10-27T09:30:00.000Z',
    outcome: 'actioned',
    resolvedAt: '2026-10-28T09:00:00.000Z',
  },
];
const loaded: Extract<CatalogueReportsPageState, { state: 'loaded' }> = {
  state: 'loaded',
  reports,
  next: 'native-catalogue-cursor-next',
  selectedId: reports[0]!.id,
  subject: {
    state: 'loaded',
    subject: {
      id: subjectId,
      label: 'Night Train — illustrated edition',
      description: 'The first illustrated printing of the railway stories, with a foreword by the translator.',
      type: 'schema:Book',
    },
  },
  reason: '',
  action: { state: 'idle' },
};

function LoadedStory({ args }: { args: CatalogueReportsViewProps }) {
  const [page, setPage] = useState<CatalogueReportsPageState>(loaded);
  return (
    <CatalogueReportsView
      {...args}
      page={page}
      onSelect={(selectedId) => {
        args.onSelect(selectedId);
        const report = reports.find((item) => item.id === selectedId)!;
        setPage((previous) =>
          previous.state !== 'loaded'
            ? previous
            : {
                ...previous,
                selectedId,
                reason: '',
                subject:
                  report.target.id === subjectId
                    ? loaded.subject
                    : {
                        state: 'loaded',
                        subject: {
                          id: report.target.id,
                          label: 'The bridges of the north coast',
                          description: null,
                          type: 'schema:Book',
                        },
                      },
                action: { state: 'idle' },
              },
        );
      }}
      onReason={(reason) => {
        args.onReason(reason);
        setPage((previous) =>
          previous.state === 'loaded' ? { ...previous, reason, action: { state: 'idle' } } : previous,
        );
      }}
      onAct={(action, reportId) => {
        args.onAct(action, reportId);
        const report = page.state === 'loaded' ? page.reports.find((item) => item.id === reportId) : null;
        if (!report || page.state !== 'loaded') return;
        if (action !== 'dismiss' && !page.reason.trim()) {
          setPage({ ...page, action: { state: 'invalid' } });
          return;
        }
        setPage((previous) =>
          previous.state !== 'loaded'
            ? previous
            : action === 'dismiss'
              ? {
                  ...previous,
                  reports: previous.reports.map((item) =>
                    item.id === report.id ? { ...item, outcome: 'dismissed' } : item,
                  ),
                  action: {
                    state: 'confirmed',
                    result: { kind: 'dismissed', reportId: report.id, outcome: 'dismissed' },
                  },
                }
              : {
                  ...previous,
                  subject: { state: 'changed', visibility: action === 'hide' ? 'hidden' : 'visible' },
                  action: {
                    state: 'confirmed',
                    result: {
                      kind: 'visibility',
                      subjectId: report.target.id,
                      visibility: action === 'hide' ? 'hidden' : 'visible',
                    },
                  },
                },
        );
      }}
    />
  );
}

const meta = {
  title: 'Staff/Catalogue/Catalogue Reports',
  id: 'pages-moderation-catalogue-reports',
  component: CatalogueReportsView,
  parameters: { layout: 'fullscreen', viewport: { options: queueViewports } },
  decorators: [
    (Story) => (
      <PatternStory visitor="Signed In" path="/moderation/catalogue">
        <AppShell>
          <Story />
        </AppShell>
      </PatternStory>
    ),
  ],
  args: {
    page: loaded,
    onSelect: fn(),
    onReason: fn(),
    onAct: fn(),
    onRetryAction: fn(),
    onRetryPage: fn(),
    onRetrySubject: fn(),
    onRefresh: fn(),
    onNext: fn(),
    onRestart: fn(),
  },
} satisfies Meta<typeof CatalogueReportsView>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Loaded: Story = {
  tags: ['interaction'],
  render: (args) => <LoadedStory args={args} />,
  play: async ({ canvasElement, args }) => {
    const main = await within(canvasElement).findByRole('main');
    const view = within(main);
    const list = within(await view.findByRole('navigation', { name: m.moderation_reports_tab() }));
    await expect(view.getByRole('link', { name: m.moderation_workbench_catalogue() })).toHaveAttribute(
      'href',
      localizeHref(workbenchQueueHref(workbenchSearch({ scope: 'catalogue' }))),
    );
    const selection = list.getByRole('button', { name: new RegExp(otherSubjectId), pressed: false });
    selection.focus();
    await userEvent.keyboard('{Enter}');
    const submission = within(view.getByRole('article', { name: m.moderation_queue_submission() }));
    await expect(submission.getByRole('heading', { name: m.report_spam() })).toHaveFocus();
    await expect(selection).toHaveAttribute('aria-pressed', 'true');
    await expect(submission.getByText('Repeated promotional content.')).toBeVisible();
    await expect(submission.getByText('The bridges of the north coast')).toBeVisible();
    await expect(submission.queryByRole('textbox')).toBeNull();
    await userEvent.click(view.getByRole('button', { name: m.rw_casework_back_to_list() }));
    await expect(selection).toHaveFocus();
    await userEvent.click(list.getByRole('button', { name: new RegExp(subjectId), pressed: false }));
    await expect(submission.getByText(reports[0]!.evidence!)).toBeVisible();
    await expect(submission.getByRole('button', { name: m.moderation_dismiss() })).toBeEnabled();
    await expect(submission.getByRole('link', { name: 'Night Train — illustrated edition' })).toBeVisible();
    await expect(args.onSelect).toHaveBeenCalledWith(reports[1]!.id);
    await expect(args.onSelect).toHaveBeenCalledWith(reports[0]!.id);
  },
};

export const Empty: Story = {
  args: {
    page: {
      state: 'loaded',
      reports: [],
      next: null,
      selectedId: null,
      subject: { state: 'idle' },
      reason: '',
      action: { state: 'idle' },
    },
  },
};

export const Denied: Story = {
  args: { page: { state: 'denied', reports: [], next: null } },
};

export const Retry: Story = {
  tags: ['interaction'],
  args: { page: { state: 'error', reports: [], next: null } },
  play: async ({ canvasElement, args }) => {
    const view = within(canvasElement);
    await userEvent.click(view.getByRole('button', { name: m.moderation_queue_retry() }));
    await expect(args.onRetryPage).toHaveBeenCalledTimes(1);
  },
};

export const UncertainVisibility: Story = {
  tags: ['interaction'],
  args: {
    page: {
      ...loaded,
      selectedId: reports[1]!.id,
      subject: { state: 'unavailable' },
      command: {
        report: reports[0]!,
        input: {
          action: 'hide',
          subjectId,
          reportId: reports[0]!.id,
          idempotencyKey: 'story-retry',
          reason: 'The street address belongs to a private home.',
        },
      },
      action: { state: 'uncertain' },
    },
    onSelectKind: fn(),
  },
  play: async ({ canvasElement, args }) => {
    const view = within(canvasElement);
    const command = within(view.getByRole('region', { name: m.catalogue_reports_hide_subject() }));
    await expect(command.getByText(reports[0]!.id, { exact: true })).toBeVisible();
    await expect(command.getByText('The street address belongs to a private home.')).toBeVisible();
    await expect(view.getByRole('button', { name: m.threads_next_page() })).toBeDisabled();
    await expect(view.getByRole('button', { name: m.catalogue_reports_account_reports() })).toBeDisabled();
    await expect(view.queryByRole('textbox')).toBeNull();
    await userEvent.click(command.getByRole('button', { name: m.moderation_queue_retry_action() }));
    await expect(args.onRetryAction).toHaveBeenCalledOnce();
    await expect(args.onAct).not.toHaveBeenCalled();
  },
};

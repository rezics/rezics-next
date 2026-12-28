import { YEARLY_COMPLETION_GOAL_METRIC, type YearlyGoalMetric } from '@rezics/progress';
import { exampleBookPortraitReader } from '../../../../library/activity/statistics/reading-insights/book-story';
import { AppShell } from '../../../../shell/shell';
import { PatternStory } from '../../../page';
import { getLocale } from '../../../../paraglide/runtime.js';
import { openResourceDetails } from '../../../support/resource-details';
import { useEffect, useMemo, useState } from 'react';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, userEvent, waitFor, within } from 'storybook/test';
import { createKernelClient } from '@rezics/client';
import { Button } from '@rezics/ui/shadcn/button';
import { createYearlyGoalVisit } from '../../../../library/activity/statistics/yearly-goal-current';
import { readYearlyGoal, writeYearlyGoal } from '../../../../library/activity/statistics/yearly-goal-native';
import { YearlyGoalPage, type YearlyGoalSnapshot } from '../../../../library/activity/statistics/yearly-goal-page';
import { m } from '../../../../paraglide/messages.js';

const meta = {
  title: 'Library/Progress/Yearly Completion Goal',
  id: 'pages-library-yearly-completion-goal',
  component: YearlyGoalPage,
  parameters: { layout: 'fullscreen' },
  decorators: [
    (Story, { args }) => (
      <PatternStory
        visitor={args.sessionState === 'signed-in' ? 'Signed In' : 'Signed Out'}
        path={`/library/goals?year=2026${args.metric ? `&metric=${args.metric}` : ''}`}
      >
        <AppShell>
          <Story />
        </AppShell>
      </PatternStory>
    ),
  ],
  args: { year: 2026, sessionState: 'signed-in', viewerSubject: 'storybook-owner' },
} satisfies Meta<typeof YearlyGoalPage>;
export default meta;
type Story = StoryObj<typeof meta>;

function snapshot(year: number, target: YearlyGoalSnapshot['target'], unavailable: boolean): YearlyGoalSnapshot {
  const bucket = (count = '0') => ({
    completedOccurrences: count,
    distinctCompletedSubjects: count === '0' ? '0' : '1',
    repeatOccurrences: count === '0' ? '0' : '1',
    completedOccurrencesWithUnknownProfile: '0',
    finishPrecision: { year: '0', month: '0', day: count },
  });
  return {
    year,
    metric: 'completed_consumption_occurrences',
    viewer: {
      state: 'owner',
      actions: {
        editTarget: { allowed: true },
        clearTarget: target.state === 'set' ? { allowed: true } : { allowed: false, reason: 'no_target' },
        navigateYear: { allowed: true },
      },
    },
    target,
    progress: unavailable
      ? { state: 'unavailable', reason: 'summary_unavailable' }
      : {
          state: 'available',
          summary: {
            ...bucket('2'),
            year,
            scope: 'retained_native_sessions',
            calendar: 'gregorian',
            dateSource: 'explicitly_reported_journal_finish',
            months: Array.from({ length: 12 }, (_, index) => ({
              ...bucket(index === 1 ? '2' : '0'),
              month: index + 1,
            })),
            monthUnallocated: bucket(),
            coverage: {
              nativeSessions: 'complete',
              initializedSessions: '3',
              retainedSessions: '3',
              completedOccurrencesWithMissingFinish: '0',
              completedOccurrencesWithUnsupportedFinish: '0',
              otherHistory: 'unavailable',
              unitMeaning: 'not_evaluated',
            },
            currentness: { state: 'snapshot', revision: 'summary-generation' },
          },
        },
  };
}

type Scenario = {
  metric?: YearlyGoalMetric;
  progressUnavailable?: boolean;
  firstWrite?: 'stale' | 'uncertain';
  readbackFails?: boolean;
  target?: number;
};

/** Contract-shaped HTTP responses enter the installed generated client, including command receipt replay. */
function receiver(scenario: Scenario = {}) {
  const metric = scenario.metric ?? YEARLY_COMPLETION_GOAL_METRIC;
  let active = true;
  let target: YearlyGoalSnapshot['target'] =
    scenario.target === undefined
      ? { state: 'none', revision: null }
      : { state: 'set', target: scenario.target, revision: '3' };
  let first = true;
  let failReadback = false;
  const receipts = new Map<
    string,
    { body: string; value: { year: number; metric: string; target: number | null; revision: string } }
  >();
  const client = createKernelClient('https://yearly-goal.story', {
    fetch: (async (input, init) => {
      const request = new Request(input, init);
      if (request.method === 'GET') {
        if (failReadback) {
          failReadback = false;
          throw new TypeError('Readback unavailable');
        }
        const query = new URL(request.url).searchParams;
        if ((query.get('metric') ?? YEARLY_COMPLETION_GOAL_METRIC) !== metric)
          return Response.json({ code: 'invalid_request' }, { status: 400 });
        const result = snapshot(Number(query.get('year')), target, !!scenario.progressUnavailable);
        return Response.json(
          metric === YEARLY_COMPLETION_GOAL_METRIC
            ? result
            : {
                ...result,
                metric,
                progress: { state: 'reading_report' },
              },
        );
      }
      const body = await request.text();
      const command = JSON.parse(body);
      if (command.metric !== metric) return Response.json({ code: 'invalid_request' }, { status: 400 });
      const key = request.headers.get('idempotency-key')!;
      const receipt = receipts.get(key);
      if (receipt)
        return receipt.body === body
          ? Response.json(receipt.value)
          : Response.json({ code: 'idempotency_conflict', effect_status: 'not_applied' }, { status: 422 });
      if (first && scenario.firstWrite === 'stale') {
        first = false;
        target = { state: 'set', target: 4, revision: '8' };
        return Response.json({ code: 'conflict', effect_status: 'not_applied' }, { status: 409 });
      }
      const revision = target.state === 'unavailable' ? null : target.revision;
      if (command.expectedRevision !== revision)
        return Response.json({ code: 'conflict', effect_status: 'not_applied' }, { status: 409 });
      const next = revision === null ? '1' : (BigInt(revision) + 1n).toString();
      target =
        command.target === null
          ? { state: 'none', revision: next }
          : { state: 'set', target: command.target, revision: next };
      const value = { year: command.year, metric: command.metric, target: command.target, revision: next };
      receipts.set(key, { body, value });
      failReadback = !!scenario.readbackFails;
      if (first && scenario.firstWrite === 'uncertain') {
        first = false;
        throw new TypeError('Response lost after commit');
      }
      first = false;
      return Response.json(value);
    }) as typeof fetch,
  });
  const visit = createYearlyGoalVisit({
    year: 2026,
    metric,
    viewer: 'storybook-owner',
    csrfToken: 'storybook-csrf',
    current: () => active,
    read: ({ year, metric }, signal) => readYearlyGoal(client, 'Bearer story-owner', year, signal, metric),
    sender: {
      prepare: async () => ({ state: 'ready', credential: 'sealed-story-credential' }),
      write: ({ command }, signal) => writeYearlyGoal(client, 'Bearer story-owner', command, signal),
    },
  });
  return {
    api: visit.api,
    retire: () => {
      active = false;
      visit.retire();
    },
  };
}

function NativePage({ scenario }: { scenario: Scenario }) {
  const native = useMemo(() => receiver(scenario), [scenario]);
  useEffect(() => () => native.retire(), [native]);
  return (
    <YearlyGoalPage
      year={2026}
      metric={scenario.metric}
      reader={exampleBookPortraitReader}
      sessionState="signed-in"
      viewerSubject="storybook-owner"
      api={native.api}
    />
  );
}
const available: Scenario = {};
const unavailableProgress: Scenario = { progressUnavailable: true, target: 18 };
const uncertain: Scenario = { firstWrite: 'uncertain' };
const stale: Scenario = { firstWrite: 'stale' };
const failedReadback: Scenario = { readbackFails: true };

const pages: Scenario = { metric: 'pages', target: 12500 };
const listening: Scenario = { metric: 'seconds', target: 91800 };

export const PageGoal: Story = {
  args: { metric: 'pages' },
  render: () => <NativePage scenario={pages} />,
};
export const ListeningTime: Story = {
  args: { metric: 'seconds' },
  render: () => <NativePage scenario={listening} />,
};
export const Unavailable: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(within(canvasElement).getByRole('main'));
    await expect(canvas.getByRole('status')).toHaveTextContent(m.library_yearly_goal_unavailable());
    await expect(canvas.queryByRole('progressbar')).toBeNull();
    const activity = within(canvas.getByRole('navigation', { name: m.library_workspace_activity() }));
    const history = await activity.findByRole('link', { name: m.library_activity_history() });
    const destination = new URL((history as HTMLAnchorElement).href);
    await expect(destination.searchParams.get('year')).toBe('2026');
    await expect(destination.searchParams.get('returnTo')).toBe(`/${getLocale()}/library/goals?year=2026`);
    await expect(canvas.getByRole('link', { name: m.library_insights_title() })).toHaveAttribute(
      'href',
      `/${getLocale()}/library/insights?year=2026`,
    );
  },
};
export const SignedOut: Story = {
  args: { sessionState: 'signed-out' },
  play: async ({ canvasElement }) => {
    const canvas = within(within(canvasElement).getByRole('main'));
    await expect(canvas.getByText(m.library_yearly_goal_signed_out())).toBeInTheDocument();
    await expect(canvas.getByRole('link', { name: m.account_sign_in() })).toHaveAttribute(
      'href',
      expect.stringContaining(encodeURIComponent('/library/goals?year=2026')),
    );
  },
};
export const CheckingAccount: Story = { args: { sessionState: 'unknown' } };
export const AccountUnavailable: Story = { args: { sessionState: 'unavailable' } };

export const InstalledReceiver: Story = {
  render: () => <NativePage scenario={available} />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(await canvas.findByText(m.library_yearly_goal_target_none())).toBeInTheDocument();
    await expect(canvasElement.querySelectorAll('a[href*="month="]')).toHaveLength(13);
    await expect(canvas.getByRole('button', { name: m.library_yearly_goal_edit() })).toBeEnabled();
    await userEvent.click(canvas.getByText(m.rw_progress_about_counts(), { selector: 'summary' }));
    await expect(canvas.getByText(m.library_yearly_goal_coverage())).toBeVisible();
  },
};
export const TargetEditAndClear: Story = {
  render: () => <NativePage scenario={available} />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(await canvas.findByRole('button', { name: m.library_yearly_goal_edit() }));
    const input = canvas.getByRole('textbox', { name: m.library_yearly_goal_target() });
    await expect(input).toHaveFocus();
    await userEvent.type(input, '0');
    await userEvent.tab();
    await expect(canvas.getByRole('button', { name: m.library_yearly_goal_save() })).toHaveFocus();
    await userEvent.keyboard('{Enter}');
    await expect(input).toHaveFocus();
    await expect(input).toHaveAttribute('aria-invalid', 'true');
    await userEvent.clear(input);
    await userEvent.type(input, '12');
    await userEvent.keyboard('{Enter}');
    await waitFor(() =>
      expect(canvasElement.querySelector('[aria-labelledby="yearly-goal-target"] p[tabindex="-1"]')).toHaveFocus(),
    );
    const revision1 = await openResourceDetails(canvasElement, m.library_insights_exact_details());
    await expect(revision1.getByText(m.library_yearly_goal_target_revision({ revision: '1' }))).toBeVisible();
    await userEvent.keyboard('{Escape}');
    await expect(canvas.getByText(m.rw_progress_goal_tally({ completed: '2', target: 12 }))).toBeVisible();
    const february = canvasElement.querySelector<HTMLAnchorElement>('a[href*="month=2&"]')!;
    await expect(new URL(february.href).searchParams.get('returnTo')).toMatch(/\/library\/goals\?year=2026$/);
    await userEvent.click(canvas.getByRole('button', { name: m.library_yearly_goal_clear() }));
    const confirm = canvas.getByRole('button', { name: m.library_yearly_goal_clear() });
    await expect(confirm).toHaveFocus();
    await userEvent.tab();
    await expect(canvas.getByRole('button', { name: m.library_yearly_goal_cancel() })).toHaveFocus();
    await userEvent.keyboard('{Enter}');
    await expect(canvas.getByRole('button', { name: m.library_yearly_goal_clear() })).toHaveFocus();
    await userEvent.click(canvas.getByRole('button', { name: m.library_yearly_goal_clear() }));
    await userEvent.keyboard('{Enter}');
    await expect(await canvas.findByText(m.library_yearly_goal_target_none())).toHaveFocus();
    const revision2 = await openResourceDetails(canvasElement, m.library_insights_exact_details());
    await expect(revision2.getByText(m.library_yearly_goal_target_revision({ revision: '2' }))).toBeVisible();
    await userEvent.keyboard('{Escape}');
  },
};
export const ProgressUnavailableTargetEditable: Story = {
  render: () => <NativePage scenario={unavailableProgress} />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(await canvas.findByText(m.library_diary_year_unavailable())).toBeInTheDocument();
    await expect(canvas.getByText('18')).toBeInTheDocument();
    await expect(canvasElement.querySelector('[data-slot="progress-row"]')).toBeNull();
    await userEvent.click(canvas.getByRole('button', { name: m.library_yearly_goal_edit() }));
    await expect(canvas.getByRole('textbox', { name: m.library_yearly_goal_target() })).toHaveValue('18');
  },
};
export const UncertainDelivery: Story = {
  render: () => <NativePage scenario={uncertain} />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(await canvas.findByRole('button', { name: m.library_yearly_goal_edit() }));
    await userEvent.type(canvas.getByRole('textbox', { name: m.library_yearly_goal_target() }), '8');
    await userEvent.click(canvas.getByRole('button', { name: m.library_yearly_goal_save() }));
    await expect(await canvas.findByText(m.library_yearly_goal_uncertain())).toBeInTheDocument();
    const retry = canvas.getByRole('button', { name: m.library_yearly_goal_retry_exact() });
    await expect(retry).toHaveFocus();
    await userEvent.keyboard('{Enter}');
    await waitFor(() =>
      expect(canvasElement.querySelector('[aria-labelledby="yearly-goal-target"] p[tabindex="-1"]')).toHaveFocus(),
    );
    const revision1 = await openResourceDetails(canvasElement, m.library_insights_exact_details());
    await expect(revision1.getByText(m.library_yearly_goal_target_revision({ revision: '1' }))).toBeVisible();
    await userEvent.keyboard('{Escape}');
  },
};
export const StaleRevisionReview: Story = {
  render: () => <NativePage scenario={stale} />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(await canvas.findByRole('button', { name: m.library_yearly_goal_edit() }));
    await userEvent.type(canvas.getByRole('textbox', { name: m.library_yearly_goal_target() }), '7');
    await userEvent.click(canvas.getByRole('button', { name: m.library_yearly_goal_save() }));
    const refresh = await canvas.findByRole('button', { name: m.library_yearly_goal_refresh() });
    await expect(refresh).toHaveFocus();
    await userEvent.keyboard('{Enter}');
    await expect(canvas.getByRole('textbox', { name: m.library_yearly_goal_target() })).toHaveValue('7');
    await expect(canvas.getByRole('textbox', { name: m.library_yearly_goal_target() })).toHaveFocus();
    await expect(await canvas.findByText(m.library_yearly_goal_review())).toBeInTheDocument();
    await userEvent.keyboard('{Enter}');
    await waitFor(() =>
      expect(canvasElement.querySelector('[aria-labelledby="yearly-goal-target"] p[tabindex="-1"]')).toHaveFocus(),
    );
    const revision9 = await openResourceDetails(canvasElement, m.library_insights_exact_details());
    await expect(revision9.getByText(m.library_yearly_goal_target_revision({ revision: '9' }))).toBeVisible();
    await userEvent.keyboard('{Escape}');
  },
};
export const AcknowledgedWithReadbackFailure: Story = {
  render: () => <NativePage scenario={failedReadback} />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(await canvas.findByRole('button', { name: m.library_yearly_goal_edit() }));
    await userEvent.type(canvas.getByRole('textbox', { name: m.library_yearly_goal_target() }), '8');
    await userEvent.click(canvas.getByRole('button', { name: m.library_yearly_goal_save() }));
    await expect(await canvas.findByText(m.library_yearly_goal_saved())).toBeInTheDocument();
    await expect(canvas.queryByText(m.library_yearly_goal_uncertain())).toBeNull();
    await expect(await canvas.findByText(m.library_yearly_goal_refresh_failed())).toBeVisible();
    await expect(canvas.getByRole('button', { name: m.library_yearly_goal_refresh() })).toHaveFocus();
  },
};

function ReplacedReader() {
  const [owner, setOwner] = useState('owner-a');
  const native = useMemo(() => receiver({ target: owner === 'owner-a' ? 11 : 18 }), [owner]);
  useEffect(() => () => native.retire(), [native]);
  return (
    <>
      <Button
        type="button"
        variant="outline"
        onClick={() => {
          native.retire();
          setOwner('owner-b');
        }}
      >
        Replace current reader
      </Button>
      <YearlyGoalPage year={2026} sessionState="signed-in" viewerSubject={owner} api={native.api} />
    </>
  );
}
export const ReaderReplacement: Story = {
  render: () => <ReplacedReader />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(await canvas.findByRole('button', { name: m.library_yearly_goal_edit() }));
    const input = canvas.getByRole('textbox', { name: m.library_yearly_goal_target() });
    await userEvent.clear(input);
    await userEvent.type(input, '99');
    await userEvent.click(canvas.getByRole('button', { name: 'Replace current reader' }));
    await expect(await canvas.findByText('18')).toBeInTheDocument();
    await expect(canvas.queryByRole('textbox', { name: m.library_yearly_goal_target() })).toBeNull();
    await expect(canvas.queryByText('11')).toBeNull();
  },
};

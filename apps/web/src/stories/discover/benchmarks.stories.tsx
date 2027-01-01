import { pageNavigationLabels } from '@rezics/ui/page-navigation';
import { getLocale } from '../../paraglide/runtime.js';
import { chooseSelectOptionByName } from '../support/select-option';
import accounts from '../../kernel/recorded/accounts.json';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, userEvent, waitFor, within } from 'storybook/test';
import { m } from '../../paraglide/messages.js';
import { PageStory, pageReady } from '../page';
import {
  mixedScale,
  prepareBenchmarks,
  timetable,
  kestrel,
  comparison,
  reportComparison,
  releaseComparison,
  translationComparison,
  reportForm,
  versionForm,
} from './benchmark-fixture';

const submission = () => prepareBenchmarks('submission');
const extended = () => prepareBenchmarks('extended');
const prepare = () => prepareBenchmarks();
const recover = () => prepareBenchmarks('retry');
const meta = {
  title: 'Discover/Benchmarks',
  id: 'pages-discover-benchmarks',
  parameters: { layout: 'fullscreen' },
  render: () => <PageStory visitor="Signed Out" path="/benchmarks" prepareFixture={prepare} />,
} satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;

export const Versions: Story = { name: 'Browse benchmark versions' };
export const Rankings: Story = {
  name: 'Compare model rankings',
  render: () => <PageStory visitor="Signed Out" path={'/benchmarks?id=' + timetable} prepareFixture={prepare} />,
};
export const Release: Story = {
  name: 'Inspect a model release',
  render: () => <PageStory visitor="Signed Out" path={'/benchmarks?releaseId=' + kestrel} prepareFixture={prepare} />,
};
export const WeightedVersions: Story = {
  name: 'Weight two benchmark versions',
  render: () => <PageStory visitor="Signed Out" path={'/benchmarks?compare=' + comparison} prepareFixture={prepare} />,
};

// The same release has three distinct conditions. The first run on the page is an unrelated declaration.
export const MeasuredAnswers: Story = {
  name: 'Compare answers to the same question',
  render: () => <PageStory visitor="Signed Out" path="/discover" prepareFixture={prepare} />,
  play: async ({ canvasElement }) => {
    await pageReady({ canvasElement });
    const canvas = within(canvasElement);
    const page = within(canvas.getByRole('main'));
    await userEvent.click(await page.findByRole('link', { name: m.discover_benchmarks() }));
    await userEvent.click(await page.findByRole('link', { name: 'Timetable extraction · 2.0' }));
    await chooseSelectOptionByName(
      await page.findByRole('combobox', { name: m.candidate_source() }),
      m.benchmark_platform(),
    );
    const [first, second] = page.getAllByRole('button', { name: m.board_compare_action() });
    await userEvent.click(first!);
    await userEvent.click(second!);
    await chooseSelectOptionByName(
      await page.findByRole('combobox', { name: m.benchmark_evidence_task() }),
      m.benchmark_task({ n: '2' }),
    );
    const answer = { name: 'A · ' + m.benchmark_output() };
    await chooseSelectOptionByName(page.getByRole('combobox', answer), /^#2 ·/);
    const method = page.getByText(m.benchmark_method(), { exact: false }).closest('summary')!;
    await userEvent.click(method);
    await userEvent.click(await page.findByRole('link', { name: m.benchmark_versions() }));
    await page.findByRole('link', { name: 'Timetable extraction · 1.0' });
    canvasElement.ownerDocument.defaultView!.history.back();
    await waitFor(() => expect(page.getByRole('combobox', answer)).toHaveTextContent(/^#2 ·/));
    await expect(page.getByRole('combobox', { name: m.benchmark_evidence_task() })).toHaveTextContent(
      m.benchmark_task({ n: '2' }),
    );
    const answers = page.getAllByRole('article');
    await expect(answers).toHaveLength(2);
    await expect(within(answers[0]!).getByText('05:40')).toBeVisible();
    await expect(within(answers[1]!).getByText('23:45')).toBeVisible();
    answers[0]!.scrollIntoView({ block: 'center' });
  },
};

export const RetryEvidence: Story = {
  name: 'Read external evidence after a retry',
  render: () => <PageStory visitor="Signed Out" path={'/benchmarks?id=' + timetable} prepareFixture={recover} />,
  play: async ({ canvasElement }) => {
    await pageReady({ canvasElement });
    const page = within(within(canvasElement).getByRole('main'));
    await chooseSelectOptionByName(
      await page.findByRole('combobox', { name: m.candidate_source() }),
      m.benchmark_external(),
    );
    await userEvent.click(page.getByRole('button', { name: m.authored_evidence() }));
    await expect(await page.findByText(m.benchmark_no_evidence())).toBeVisible();
    await userEvent.click(
      page.getByRole('button', { name: (name: string) => name.includes(m.library_window_number({ page: 2 })) }),
    );
    await userEvent.click(await page.findByRole('button', { name: m.knowledge_retry() }));
    const answer = await page.findByRole('article');
    await expect(within(answer).getByRole('link', { name: /example\.org/ })).toBeVisible();
    answer.scrollIntoView({ block: 'center' });
  },
};

// The measured runs end before the external report starts.
export const SplitEvidence: Story = {
  ...Rankings,
  play: async ({ canvasElement }) => {
    await pageReady({ canvasElement });
    const page = within(within(canvasElement).getByRole('main'));
    const buttons = await page.findAllByRole('button', { name: m.board_compare_action() });
    await userEvent.click(buttons[0]!);
    await userEvent.click(buttons[2]!);
    await expect(await page.findByText(m.benchmark_no_evidence())).toBeVisible();
    await userEvent.click(
      page.getByRole('button', { name: (name: string) => name.includes(m.library_window_number({ page: 2 })) }),
    );
    await chooseSelectOptionByName(
      await page.findByRole('combobox', { name: m.benchmark_tasks() }),
      m.benchmark_task({ n: '3' }),
    );
    const answers = page.getAllByRole('article');
    await expect(within(answers[0]!).getByText('08:45')).toBeVisible();
    await expect(within(answers[1]!).getByText('08:30')).toBeVisible();
    await expect(within(answers[1]!).getByRole('link', { name: /example\.org\/model-report/ })).toBeVisible();
    answers[0]!.scrollIntoView({ block: 'center' });
  },
};

const staleEvidence = () => prepareBenchmarks('staleEvidence');
export const RestartEvidence: Story = {
  name: 'Restart a comparison when its other page expires',
  tags: ['!dev', 'interaction'],
  render: () => <PageStory visitor="Signed Out" path={'/benchmarks?id=' + timetable} prepareFixture={staleEvidence} />,
  play: async (context) => {
    await SplitEvidence.play!(context);
    const page = within(within(context.canvasElement).getByRole('main'));
    await userEvent.click(
      page.getByRole('button', { name: (name) => name.includes(m.library_window_number({ page: 1 })) }),
    );
    await expect(await page.findByText(m.benchmark_restarted())).toBeVisible();
    const next = { name: (name: string) => name.includes(m.library_window_number({ page: 2 })) };
    await waitFor(() => expect(page.getByRole('button', next)).toBeEnabled());
    await userEvent.click(page.getByRole('button', next));
    await chooseSelectOptionByName(
      await page.findByRole('combobox', { name: m.benchmark_tasks() }),
      m.benchmark_task({ n: '3' }),
    );
    const answers = page.getAllByRole('article');
    await expect(within(answers[0]!).getByText('08:45')).toBeVisible();
    await expect(within(answers[1]!).getByText('08:30')).toBeVisible();
  },
};

export const LongRankings: Story = {
  render: () => <PageStory visitor="Signed Out" path={'/benchmarks?id=' + timetable} prepareFixture={extended} />,
};

export const LongIndex: Story = {
  render: () => <PageStory visitor="Signed Out" path={'/benchmarks?compare=' + comparison} prepareFixture={extended} />,
};

export const VersionBelowIndex: Story = {
  ...LongIndex,
  name: 'Return to a version below a long comparison',
  play: async ({ canvasElement }) => {
    await pageReady({ canvasElement });
    const page = within(within(canvasElement).getByRole('main'));
    const pages = () => within(page.getAllByRole('navigation', { name: m.benchmark_index() })[0]!);
    await page.findAllByRole('navigation', { name: m.benchmark_index() });
    await userEvent.click(pages().getByRole('button', { name: pageNavigationLabels(getLocale()).jump }));
    const editor = await within(canvasElement.ownerDocument.body).findByRole('textbox', {
      name: pageNavigationLabels(getLocale()).jump,
    });
    await userEvent.type(editor, '5{Enter}');
    await waitFor(() =>
      expect(pages().getByRole('status', { name: m.library_window_number({ page: 5 }) })).toHaveFocus(),
    );
    await userEvent.click(page.getByRole('button', { name: m.benchmark_versions() }));
    const version = { name: 'Timetable extraction · 1.0' };
    await userEvent.click(page.getByRole('link', version));
    await page.findByRole('tab', { name: m.benchmark_rankings() });
    const view = canvasElement.ownerDocument.defaultView!;
    view.history.back();
    // The version can receive focus while the results above it are still loading.
    await waitFor(() => {
      expect(pages().getByRole('status', { name: m.library_window_number({ page: 5 }) })).toBeVisible();
      const link = page.getByRole('link', version);
      expect(link).toHaveFocus();
      const { top, bottom } = link.getBoundingClientRect();
      expect(top).toBeGreaterThanOrEqual(0);
      expect(bottom).toBeLessThanOrEqual(view.innerHeight);
    });
  },
};

export const PublishVersion: Story = {
  name: 'Leave a public arena for a private exact match',
  tags: ['interaction'],
  render: () => (
    <PageStory
      visitor="Signed In"
      credentialMode="session"
      accountId={accounts.accounts[0]!.id}
      path="/benchmarks?publish=1"
      prepareFixture={submission}
    />
  ),
  play: async ({ canvasElement }) => {
    await pageReady({ canvasElement });
    const page = within(within(canvasElement).getByRole('main'));
    const method = await page.findByRole('combobox', { name: m.benchmark_method() });
    const data = () => new FormData(method.closest('form')!);
    await chooseSelectOptionByName(method, m.benchmark_arena());
    await chooseSelectOptionByName(
      page.getByRole('combobox', { name: m.benchmark_output_type() }),
      m.benchmark_image(),
    );
    await expect(data().get('visibility')).toBe('public');
    await expect(data().get('outputType')).toBe('image');
    await chooseSelectOptionByName(method, m.benchmark_exact());
    await expect(data().get('visibility')).toBe('private');
    await expect(data().get('outputType')).toBe('text');
  },
};

// The sign-in destination carries the immutable task and requested action only.
export const ResumeTask: Story = {
  render: () => (
    <PageStory
      visitor="Signed In"
      credentialMode="session"
      accountId={accounts.accounts[0]!.id}
      path={'/benchmarks?id=' + timetable + '#task-3-submit'}
      prepareFixture={submission}
    />
  ),
};

// A different task and provider already have the first answer in this version.
export const SubmittedAnswer: Story = {
  ...ResumeTask,
  play: async ({ canvasElement }) => {
    await pageReady({ canvasElement });
    const page = within(within(canvasElement).getByRole('main'));
    await userEvent.type(await page.findByRole('combobox', { name: m.conversation_release() }), 'Kestrel');
    await userEvent.click(await within(canvasElement.ownerDocument.body).findByRole('option', { name: /Kestrel 3.2/ }));
    await userEvent.type(page.getByLabelText(m.benchmark_provider()), 'Station East');
    await userEvent.type(page.getByLabelText(m.benchmark_output()), '08:45');
    await userEvent.type(page.getByLabelText(m.benchmark_source()), 'https://example.org/december-trains');
    await userEvent.click(page.getByRole('button', { name: m.benchmark_submit() }));
    const answer = await page.findByRole('article');
    await expect(page.getByRole('combobox', { name: m.benchmark_evidence_task() })).toHaveTextContent(
      m.benchmark_task({ n: '3' }),
    );
    await expect(within(answer).getByText('08:45')).toBeVisible();
    await expect(within(answer).getByRole('link', { name: /example\.org\/december-trains/ })).toBeVisible();
    answer.scrollIntoView({ block: 'center' });
  },
};

const limits = () => prepareBenchmarks('limits');
export const SeparateScales: Story = {
  name: 'Replace an incompatible reported metric',
  render: () => <PageStory visitor="Signed Out" path={'/benchmarks?compare=' + mixedScale} prepareFixture={limits} />,
};

const contributions = () => prepareBenchmarks('reports');
const sameReleaseNames = () => prepareBenchmarks('sameReleaseNames');
const samePublisher = () => prepareBenchmarks('samePublisher');
const repeatedEvidence = () => prepareBenchmarks('repeatedEvidence');
const retryReport = () => prepareBenchmarks('reportRetry');
const expiredReports = () => prepareBenchmarks('expiredReports');
const sparseReports = () => prepareBenchmarks('sparseReports');
const accountVisit = (prepareFixture: typeof contributions, path = '/benchmarks?view=reports') => (
  <PageStory
    visitor="Signed In"
    credentialMode="session"
    accountId={accounts.accounts[0]!.id}
    path={path}
    prepareFixture={prepareFixture}
  />
);
const sponsored = () => prepareBenchmarks('usage');
export const SponsoredUsage: Story = {
  name: 'Review sponsored calls by day',
  render: () => accountVisit(sponsored, '/benchmarks?id=' + timetable + '#task-1-run'),
  play: async ({ canvasElement }) => {
    await pageReady({ canvasElement });
    const page = within(within(canvasElement).getByRole('main'));
    await userEvent.click(await page.findByText(m.benchmark_usage_title()));
    const usage = await within(canvasElement.ownerDocument.body).findByRole('dialog', {
      name: m.benchmark_usage_title(),
    });
    await within(usage).findByRole('button', { name: m.benchmark_usage_older() });
  },
};

const withdrawals = () => prepareBenchmarks('withdrawals');
const blindWithdrawal = () => prepareBenchmarks('blindWithdrawal');
const retryVersion = () => prepareBenchmarks('versionRetry');

export const Withdrawals: Story = {
  name: 'Review a version, run or answer before withdrawing',
  render: () => accountVisit(withdrawals, '/benchmarks?id=' + timetable),
};
export const BlindWithdrawal: Story = {
  name: 'Review a blind pair before retracting',
  render: () => accountVisit(blindWithdrawal, '/benchmarks?id=' + timetable),
};
export const RetryVersion: Story = {
  name: 'Recover an uncertain version publication',
  render: () => accountVisit(retryVersion, versionForm),
};

const decision = () => prepareBenchmarks('decision');
export const DecisionSheet: Story = {
  name: 'Choose releases across requirements',
  render: () => <PageStory visitor="Signed Out" path="/benchmarks?view=reports" prepareFixture={decision} />,
};
const sheets = () => prepareBenchmarks('sheets');
export const SavedSheets: Story = {
  name: 'Keep comparisons with matching release names',
  render: () => <PageStory visitor="Signed Out" path="/benchmarks?view=reports" prepareFixture={sheets} />,
};
const updatedSheets = () => prepareBenchmarks('updatedSheets');
export const UpdatedSheets: Story = {
  name: 'Review saved sheets after reports change',
  render: () => <PageStory visitor="Signed Out" path="/benchmarks?view=reports" prepareFixture={updatedSheets} />,
};
export const Reports: Story = {
  name: 'Find a reported score',
  render: () => accountVisit(contributions),
};
export const MySubmissions: Story = {
  name: 'Withdraw an unavailable report by receipt',
  render: () => accountVisit(contributions, '/benchmarks?view=reports&mine=1'),
};
export const ExpiredReports: Story = {
  name: 'Restart a report list after its page expires',
  tags: ['interaction'],
  render: () => accountVisit(expiredReports),
  play: async ({ canvasElement }) => {
    await pageReady({ canvasElement });
    const page = within(within(canvasElement).getByRole('main'));
    await userEvent.click(
      await page.findByRole('button', { name: (name) => name.includes(m.library_window_number({ page: 2 })) }),
    );
    await expect(await page.findByText(m.benchmark_restarted())).toBeVisible();
  },
};
export const SparseReports: Story = {
  name: 'Continue past a page with no visible reports',
  tags: ['interaction'],
  render: () => <PageStory visitor="Signed Out" path="/benchmarks?view=reports" prepareFixture={sparseReports} />,
  play: async ({ canvasElement }) => {
    await pageReady({ canvasElement });
    const page = within(within(canvasElement).getByRole('main'));
    await userEvent.click(
      await page.findByRole('button', { name: (name) => name.includes(m.library_window_number({ page: 2 })) }),
    );
    await expect(await page.findByText('Service disruption notices')).toBeVisible();
  },
};
export const ComparedReports: Story = {
  name: 'Compare results across publications',
  render: () => <PageStory visitor="Signed Out" path={reportComparison('comparable')} prepareFixture={prepare} />,
};
const translation = () => prepareBenchmarks('translation');
export const TranslationReleases: Story = {
  name: 'Check a release choice when two sources disagree',
  render: () => <PageStory visitor="Signed Out" path={translationComparison} prepareFixture={translation} />,
};
export const SameReleaseNames: Story = {
  name: 'Trace a zero score when releases share a name',
  render: () => (
    <PageStory visitor="Signed Out" path={reportComparison('comparable')} prepareFixture={sameReleaseNames} />
  ),
};
export const SamePublisher: Story = {
  name: 'Compare close scores from the same publisher',
  render: () => <PageStory visitor="Signed Out" path={reportComparison('comparable')} prepareFixture={samePublisher} />,
};
export const ComparedReleases: Story = {
  name: 'Compare two single-release reports',
  render: () => <PageStory visitor="Signed Out" path={releaseComparison} prepareFixture={prepare} />,
};
export const RepeatedEvidence: Story = {
  name: 'Inspect repeated and conflicting evidence',
  render: () => (
    <PageStory visitor="Signed Out" path={reportComparison('conflict')} prepareFixture={repeatedEvidence} />
  ),
};
export const MissingConditions: Story = {
  name: 'Compare a paper with a declaration in other units',
  render: () => <PageStory visitor="Signed Out" path={reportComparison('unknown')} prepareFixture={prepare} />,
};
export const RetryReport: Story = {
  name: 'Recover an uncertain report submission',
  render: () => accountVisit(retryReport, reportForm),
};

export const ReportVisibilityDraft: Story = {
  name: 'Keep a report after editing only its visibility',
  tags: ['!dev', 'interaction'],
  render: RetryReport.render,
  play: async ({ canvasElement }) => {
    await pageReady({ canvasElement });
    const page = within(within(canvasElement).getByRole('main'));
    const visibility = await page.findByRole('combobox', { name: m.collection_review_visibility() });
    await chooseSelectOptionByName(visibility, m.library_visibility_public());
    await userEvent.click(page.getByRole('link', { name: '← ' + m.benchmark_reports() }));
    const screen = within(canvasElement.ownerDocument.body);
    const prompt = await screen.findByRole('alertdialog', { name: m.benchmark_leave_title() });
    await userEvent.click(within(prompt).getByRole('button', { name: m.thread_authoring_stay() }));
    await waitFor(() => expect(prompt).not.toBeInTheDocument());
    await expect(visibility).toHaveTextContent(m.library_visibility_public());
    await expect(new FormData(visibility.closest('form')!).get('visibility')).toBe('public');
  },
};

import { shortenIdentifier } from '@rezics/ui/short-identifier';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn, userEvent, waitFor, within } from 'storybook/test';
import { AppShell } from '../../../shell/shell';
import { visitedPageName } from '../../support/visited-page-name';
import { PatternStory } from '../../page';
import { restoredVersion } from '../../moderation/decisions/fixtures';
import { queueViewports } from './fixtures';
import { openModerationTasks } from './workspace';
import { m } from '../../../paraglide/messages.js';
import { workbenchSearch } from '../../../moderation/workbench-queue/scope';
import type { Appeal } from '../../../moderation/appeals-read';
import { WorkbenchPreparing, WorkbenchView, type WorkbenchViewProps } from '../../../moderation/workbench-queue/view';

const placeId = '0192f3a0-6c1e-7b2a-9d4e-000000000100';
const search = workbenchSearch({ place: placeId, queue: 'reports' });
const emptyPage = {
  state: 'ready' as const,
  search,
  realms: [],
  realmsNext: null,
  boards: [],
  boardsNext: null,
  cases: [],
  next: null,
};

const meta = {
  title: 'Staff/Moderation/Workbench',
  id: 'pages-moderation-workbench-queue',
  component: WorkbenchView,
  parameters: { layout: 'fullscreen', viewport: { options: queueViewports } },
  decorators: [
    (Story) => (
      <PatternStory visitor="Signed In" path="/moderation/workbench">
        <AppShell>
          <Story />
        </AppShell>
      </PatternStory>
    ),
  ],
  args: {
    page: emptyPage,
    onSearch: fn(),
    onRetry: fn(),
  },
} satisfies Meta<typeof WorkbenchView>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Preparation: Story = {
  render: () => <WorkbenchPreparing />,
};

export const Empty: Story = {};

export const Denied: Story = {
  args: { page: { ...emptyPage, state: 'denied' } },
};

export const Unavailable: Story = {
  tags: ['interaction'],
  args: { page: { ...emptyPage, state: 'unavailable' } },
  play: async ({ canvasElement, args }) => {
    const view = within(canvasElement);
    await userEvent.click(view.getByRole('button', { name: m.moderation_queue_retry() }));
    await expect(args.onRetry).toHaveBeenCalledTimes(1);
  },
};

export const Recovery: Story = {
  tags: ['interaction'],
  args: { page: { ...emptyPage, state: 'stale' } },
  play: async ({ canvasElement, args }: { canvasElement: HTMLElement; args: WorkbenchViewProps }) => {
    const view = within(canvasElement);
    await userEvent.click(view.getByRole('button', { name: m.moderation_queue_restart() }));
    await expect(args.onSearch).toHaveBeenCalled();
  },
};

const laterWindowSearch = workbenchSearch({
  place: placeId,
  queue: 'reports',
  targetKind: 'post',
  order: 'newest',
  cursor: 'native-window-cursor',
});

export const LaterWindowCaseReturn: Story = {
  args: {
    page: {
      ...emptyPage,
      search: laterWindowSearch,
      boards: [{ id: placeId, title: 'Community help and discussion' }],
      cases: [
        {
          kind: 'report',
          id: '0192f3a0-6c1e-7b2a-9d4e-000000000901',
          createdAt: '2026-11-01T10:00:00.000Z',
          outcome: null,
          reason: 'other',
          evidence: 'Repeated private messages were posted after the author asked for them to stop.',
          statement: null,
          decisionId: null,
          target: { kind: 'post', id: 'post-later-window' },
        },
        {
          kind: 'report',
          id: '0192f3a0-6c1e-7b2a-9d4e-000000000902',
          createdAt: '2026-11-01T09:12:00.000Z',
          outcome: null,
          reason: 'spam',
          evidence: 'The same shop link appears in three replies to the reading list.',
          statement: null,
          decisionId: null,
          target: { kind: 'post', id: 'post-reading-list' },
        },
      ],
      next: 'native-next-window-cursor',
    },
    queueWindow: { previous: true, refresh: true, first: true },
    onWindowMove: fn(),
    onRefresh: fn(async () => {}),
    onOpenCase: fn(),
  },
  play: async ({ canvasElement }) => {
    const view = within(canvasElement);
    await expect(view.getByText('Community help and discussion')).toBeVisible();
    const row = within(canvasElement.querySelector<HTMLElement>('[data-workbench-frame] li')!);
    await expect(
      row.getByText('Repeated private messages were posted after the author asked for them to stop.'),
    ).toBeVisible();
    const link = row.getByRole('link', {
      name: m.moderation_workbench_open_case({ id: '0192f3a0-6c1e-7b2a-9d4e-000000000901' }),
    });
    await expect(link).toHaveTextContent(m.moderation_case_open());
    const destination = new URL(link.getAttribute('href')!, window.location.origin);
    await expect(destination.searchParams.get('cursor')).toBe('native-window-cursor');
    await expect(destination.searchParams.get('boardId')).toBe(placeId);
    await expect(destination.searchParams.get('targetKind')).toBe('post');
    link.focus();
    await expect(link).toHaveFocus();
  },
};

// Selected native inspection is supplied independently of the pending queue window.
const selectedAppeal: Appeal = {
  id: restoredVersion.decision.appeal.id,
  decisionId: restoredVersion.decision.id,
  appellantId: 'private-fixture-appellant',
  appellantIdentity: {
    state: 'available',
    kind: 'actor',
    displayName: 'River Chen',
    handle: 'river',
    automated: false,
  },
  createdAt: '2026-10-18T08:30:00.000Z',
  statement:
    'The contact details are the organization’s public event enquiry address. Please review the original context.',
  decision: {
    statement: restoredVersion.decision.statement,
    target: { kind: 'post', id: restoredVersion.decision.targetId },
    revisionId: restoredVersion.decision.revisionId,
    postRestriction: restoredVersion.decision.postRestriction,
  },
  targetContext: { state: 'concealed' },
  resolution: null,
  canResolve: true,
};

export const ReviewAppeals: Story = {
  args: {
    page: {
      ...emptyPage,
      search: workbenchSearch({ place: placeId, tab: 'appeals', publicationKind: 'review' }),
      next: 'review-appeals-continuation',
      boards: [{ id: placeId, title: 'Readers across languages' }],
      cases: [
        {
          id: selectedAppeal.id,
          kind: 'appeal',
          target: selectedAppeal.decision.target!,
          decisionId: selectedAppeal.decisionId,
          statement: selectedAppeal.statement,
          reason: null,
          evidence: null,
          outcome: null,
          createdAt: selectedAppeal.createdAt,
        },
      ],
    },
    onRefresh: fn(async () => {}),
  },
  play: async ({ canvasElement, args }) => {
    const view = within(canvasElement);
    await expect(view.getByRole('heading', { name: m.moderation_workbench_queue_appeals(), level: 1 })).toBeVisible();
    await expect(view.getByRole('button', { name: m.realm_board_purpose_reviews() })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    await userEvent.click(view.getByRole('button', { name: m.moderation_queue_refresh() }));
    await expect(args.onRefresh).toHaveBeenCalledTimes(1);
    await userEvent.click(view.getByRole('button', { name: visitedPageName(2) }));
    await expect(args.onSearch).toHaveBeenCalledWith({ ...args.page.search, cursor: args.page.next });
    const tasks = await openModerationTasks(canvasElement);
    await expect(tasks.getByRole('link', { name: m.moderation_signals_title() })).toHaveAttribute(
      'href',
      expect.stringContaining(`/moderation/publication-signals/${placeId}?publicationKind=review`),
    );
    if (window.matchMedia('(max-width: 767px)').matches) await userEvent.keyboard('{Escape}');
  },
};

const inspectedPage = {
  ...emptyPage,
  boards: [{ id: placeId, title: 'Community help and discussion' }],
  search: workbenchSearch({
    place: placeId,
    queue: 'appeals',
    case: selectedAppeal.id,
    cursor: 'native-appeal-window',
  }),
  appeals: [],
  selectedAppeal,
  nativeSession: 'private-illustrative-appeal-session',
};

export const SelectedAppeal: Story = {
  args: {
    page: inspectedPage,
    isCurrent: () => true,
  },
  play: async ({ canvasElement }) => {
    const view = within(canvasElement);
    await expect(view.getByText('River Chen · @river')).toBeVisible();
    const statement = view.getByRole('region', { name: m.moderation_appeal_reason_label() });
    await expect(within(statement).getByText(selectedAppeal.statement)).toBeVisible();
    const decision = view.getByRole('region', { name: m.moderation_appeal_decision_label() });
    await expect(within(decision).getByText(selectedAppeal.decision.statement)).toBeVisible();
    const target = view.getByRole('region', { name: m.moderation_current_target_label() });
    await expect(within(target).getByText(m.moderation_appeal_context_concealed())).toBeVisible();
    await expect(view.getByText(shortenIdentifier(selectedAppeal.decision.target!.id), { exact: true })).toBeVisible();
    await expect(view.getByRole('button', { name: m.moderation_appeal_uphold_action() })).toBeVisible();
    await expect(view.getByRole('button', { name: m.moderation_appeal_reverse_action() })).toBeVisible();
    const back = view.getByRole('link', { name: m.moderation_workbench_history_return() });
    const destination = new URL(back.getAttribute('href')!, window.location.origin);
    await expect(destination.searchParams.get('cursor')).toBe('native-appeal-window');
    await expect(destination.searchParams.has('case')).toBe(false);
    await expect(canvasElement.innerHTML).not.toContain(selectedAppeal.appellantId);
    await expect(canvasElement.innerHTML).not.toContain('private-illustrative-appeal-session');
    const draft = view.getByRole('textbox', { name: m.moderation_statement_label() });
    await waitFor(() => expect(draft).toBeEnabled());
    const reason = 'The address belongs to the public event office.';
    await userEvent.type(draft, reason);
    const tasks = await openModerationTasks(canvasElement);
    await expect(tasks.getByRole('link', { name: m.moderation_workbench_history() })).toHaveAttribute(
      'href',
      expect.stringContaining(`case=${selectedAppeal.id}`),
    );
    if (window.matchMedia('(max-width: 767px)').matches) await userEvent.keyboard('{Escape}');
    else await userEvent.click(view.getByRole('button', { name: m.shell_collapse_navigation() }));
    await waitFor(() =>
      expect(canvasElement.ownerDocument.querySelector('[data-shell-context-navigation]')).toBeNull(),
    );
    await expect(view.getByRole('textbox', { name: m.moderation_statement_label() })).toHaveValue(reason);
    if (!window.matchMedia('(max-width: 767px)').matches)
      await userEvent.click(view.getByRole('button', { name: m.shell_expand_navigation() }));
  },
};

export const IndependentlyResolvedAppeal: Story = {
  args: {
    page: {
      ...inspectedPage,
      selectedAppeal: {
        ...selectedAppeal,
        canResolve: false,
        resolution: {
          outcome: 'reversed',
          statement: 'The address is the public event contact.',
          resolvedAt: '2026-10-19T10:30:00.000Z',
        },
      },
    },
    appealConflict: {
      previousAttempt: { outcome: 'uphold', statement: 'The address may belong to a private individual.' },
    },
  },
  play: async ({ canvasElement }) => {
    const view = within(canvasElement);
    await expect(view.getByText(m.moderation_appeal_intent_conflict_recovery())).toBeVisible();
    await expect(view.getByText('The address may belong to a private individual.')).toBeVisible();
    await expect(view.getByText('The address is the public event contact.')).toBeVisible();
    await expect(view.queryByRole('textbox', { name: m.moderation_statement_label() })).toBeNull();
  },
};

const communityReportId = '0192f3a0-6c1e-7b2a-9d4e-000000000921';

export const RealmReports: Story = {
  args: {
    page: {
      ...emptyPage,
      search: workbenchSearch({ scope: 'realm', container: 'selected-realm', cursor: 'realm-report-window' }),
      cases: [
        {
          kind: 'report',
          id: communityReportId,
          createdAt: '2026-11-01T10:00:00.000Z',
          outcome: null,
          reason: 'spam',
          evidence: 'The Realm introduction links to unrelated advertisements.',
          statement: null,
          decisionId: null,
          target: { kind: 'realm', id: 'selected-realm' },
        },
      ],
    },
    queueWindow: { previous: true, refresh: true, first: true },
    onWindowMove: fn(),
  },
  play: async ({ canvasElement }) => {
    const view = within(canvasElement);
    await expect(view.getByText(m.moderation_scope_realm_reports())).toBeVisible();
    await expect(view.getByText('The Realm introduction links to unrelated advertisements.')).toBeVisible();
    await expect(view.getByRole('heading', { name: m.moderation_workbench_queue_reports(), level: 1 })).toBeVisible();
    const link = view.getByRole('link', { name: m.moderation_workbench_open_case({ id: communityReportId }) });
    const href = new URL(link.getAttribute('href')!, window.location.origin);
    await expect(href.searchParams.get('scope')).toBe('realm');
    await expect(href.searchParams.get('container')).toBe('selected-realm');
    await expect(href.searchParams.get('cursor')).toBe('realm-report-window');
    const tasks = await openModerationTasks(canvasElement);
    await expect(tasks.getByRole('link', { name: m.moderation_workbench_queue_resolved() })).toBeVisible();
    await expect(tasks.queryByRole('link', { name: m.moderation_workbench_queue_appeals() })).toBeNull();
    await expect(tasks.queryByRole('link', { name: m.moderation_signals_title() })).toBeNull();
    if (window.matchMedia('(max-width: 767px)').matches) await userEvent.keyboard('{Escape}');
  },
};

export const RealmReportsDenied: Story = {
  args: {
    page: {
      ...emptyPage,
      state: 'denied',
      search: workbenchSearch({ scope: 'realm', container: 'selected-realm' }),
    },
  },
  play: async ({ canvasElement }) => {
    const view = within(canvasElement);
    await expect(view.getByText(m.moderation_scope_realm_reports())).toBeVisible();
    await expect(view.getByText(m.moderation_workbench_denied())).toBeVisible();
    await expect(canvasElement.querySelector('[data-shell-context-navigation]')).toBeNull();
    await expect(
      view.queryByRole('link', { name: m.moderation_workbench_open_case({ id: communityReportId }) }),
    ).not.toBeInTheDocument();
  },
};

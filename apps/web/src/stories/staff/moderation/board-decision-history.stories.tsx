import { useMemo } from 'react';
import { createKernelClient, SESSION_HEADER } from '@rezics/client';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, userEvent, waitFor, within } from 'storybook/test';
import {
  createMemoryHistory,
  createRootRouteWithContext,
  createRoute,
  createRouter,
  Outlet,
  RouterProvider,
} from '@tanstack/react-router';
import { AppShell } from '../../../shell/shell';
import { PatternStory } from '../../page';
import { restoredVersion } from '../../moderation/decisions/fixtures';
import { queueViewports } from './fixtures';
import { createWorkbenchLoader } from '../../../moderation/workbench-queue/route-loader';
import { WorkbenchRoutePage } from '../../../moderation/workbench-queue/route-page';
import { WorkbenchPreparing } from '../../../moderation/workbench-queue/view';
import { readWorkbenchPage } from '../../../moderation/workbench-queue/read';
import { privateReaderFingerprint } from '../../../moderation/private-reader-origin';
import { sessionQuery } from '../../../session/query';
import {
  workbenchQueueHref,
  workbenchQueueSearchParams,
  workbenchSearch,
  type WorkbenchSearch,
} from '../../../moderation/workbench-queue/scope';
import { parseSearch, stringifySearch } from '../../../router-search';
import { deLocalizeUrl, localizeUrl } from '../../../paraglide/runtime.js';
import type { HistoryEntry, HistoryRead } from '../../../moderation/workbench-history/read';
import { m } from '../../../paraglide/messages.js';

const placeId = '0192f3a0-6c1e-7b2a-9d4e-000000000100';
const entry: HistoryEntry = {
  id: 'decision-1',
  targetKind: 'post',
  targetId: 'original-post-1',
  action: 'takedown',
  decidedAt: '2026-11-04T00:00:00.000Z',
  statement: 'The retained moderator reason explains this decision. '.repeat(18),
  history: { reasonState: 'retained', decider: 'withheld', receipt: 'permitted', target: 'unavailable' },
};
const page: HistoryRead = { state: 'ready', entries: [entry], next: 'native-opaque-history-cursor' };
/** Installed operations with illustrative responses, not recorded native acceptance. */
function HistoryStory({ page: supplied, search }: { page: HistoryRead; search: WorkbenchSearch }) {
  const { router, queryClient } = useMemo(() => {
    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    queryClient.setQueryData(sessionQuery.queryKey, { state: 'signed-in', subject: 'history-story', csrfToken: null });
    const native = createKernelClient('https://illustrative-kernel.invalid', {
      fetch: (async (input, init) => {
        const url = new URL(new Request(input, init).url);
        const path = url.pathname;
        const response = (data: unknown, status = 200) =>
          Response.json(data, { status, headers: { [SESSION_HEADER]: 'illustrative-native-session' } });
        if (path === `/v1/publication-places/${placeId}/moderation-history`) {
          if (supplied.state !== 'ready')
            return response(
              { code: supplied.state === 'stale' ? 'invalid_cursor' : supplied.state },
              supplied.state === 'stale' ? 400 : supplied.state === 'denied' ? 404 : 503,
            );
          const cursor = url.searchParams.get('cursor');
          if (cursor !== null && cursor !== supplied.next) return response({ code: 'invalid_cursor' }, 400);
          return response({
            viewer: { kind: 'board-moderator' },
            entries:
              cursor === null
                ? supplied.entries.map((row) => ({ ...row, appeal: row.appeal ?? null, appealDeadline: null }))
                : [],
            nextCursor: cursor === null ? supplied.next : null,
          });
        }
        const selected = supplied.entries.find((row) => path === `/v1/moderation-decisions/${row.id}`);
        if (selected)
          return response({
            ...selected,
            appeal: selected.appeal ?? null,
            appealDeadline: null,
            viewer: {
              affectedAuthor: false,
              observedAt: selected.appeal?.resolvedAt ?? selected.decidedAt,
              appeal: { state: 'unavailable', reason: 'not_affected_author' },
            },
            targetContext: { state: 'concealed' },
          });
        if (path === `/v1/publication-places/${placeId}/reports`) return response({ reports: [], next: null });
        return response({ code: 'not_found' }, 404);
      }) as typeof fetch,
    });
    const root = createRootRouteWithContext<{ queryClient: QueryClient }>()({ component: Outlet });
    const route = createRoute({
      getParentRoute: () => root,
      path: '/moderation/workbench',
      validateSearch: (value) => Object.fromEntries(workbenchQueueSearchParams(workbenchSearch(value))),
      loaderDeps: ({ search }) => workbenchSearch(search),
      loader: createWorkbenchLoader(async (input, signal) =>
        readWorkbenchPage(
          native,
          input,
          'Bearer illustrative-story',
          { subject: 'history-story', csrfFingerprint: await privateReaderFingerprint(null) },
          signal,
        ),
      ),
      pendingComponent: WorkbenchPreparing,
      pendingMs: 0,
      pendingMinMs: 0,
      staleTime: 0,
      gcTime: 0,
      component: () => <WorkbenchRoutePage page={route.useLoaderData()} search={route.useLoaderDeps()} />,
    });
    return {
      queryClient,
      router: createRouter({
        routeTree: root.addChildren([route]),
        context: { queryClient },
        history: createMemoryHistory({ initialEntries: [workbenchQueueHref(search)] }),
        parseSearch,
        stringifySearch,
        rewrite: { input: ({ url }) => deLocalizeUrl(url), output: ({ url }) => localizeUrl(url) },
      }),
    };
  }, [supplied, search]);
  return (
    <QueryClientProvider client={queryClient}>
      <RouterProvider router={router} />
    </QueryClientProvider>
  );
}

const meta = {
  title: 'Staff/Moderation/Publication Decision History',
  id: 'pages-moderation-board-decision-history',
  component: HistoryStory,
  parameters: {
    layout: 'fullscreen',
    viewport: { options: queueViewports },
    docs: {
      description: {
        component:
          'The workbench reads publication-place history and exact decisions. Illustrative fixtures cover retained and retired reasons, sparse pages, selection and return to the queue.',
      },
    },
  },
  decorators: [
    (Story) => (
      <PatternStory visitor="Signed In" path="/moderation/workbench">
        <AppShell>
          <div className="mx-auto min-w-0 max-w-4xl p-4">
            <Story />
          </div>
        </AppShell>
      </PatternStory>
    ),
  ],
  args: {
    page,
    search: workbenchSearch({ place: placeId, history: true, cursor: 'original-queue-cursor' }),
  },
} satisfies Meta<typeof HistoryStory>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Populated: Story = {
  tags: ['interaction'],
  play: async ({ canvasElement }) => {
    const view = within(canvasElement);
    await view.findByRole('heading', { name: m.moderation_workbench_history() });
    const next = view.getByRole('button', { name: m.library_window_number({ page: 2 }) });
    next.focus();
    await userEvent.keyboard('{Enter}');
    await view.findByText(m.moderation_history_empty());
    await waitFor(() => expect(view.getByRole('heading', { name: m.moderation_workbench_history() })).toHaveFocus());

    const previous = view.getByRole('button', { name: m.library_window_number({ page: 1 }) });
    previous.focus();
    await userEvent.keyboard('{Enter}');
    const inspect = await view.findByRole('button', { name: m.moderation_history_open_receipt() });
    inspect.focus();
    await userEvent.keyboard('{Enter}');
    const close = await view.findByRole('button', { name: m.moderation_history_close_receipt() });
    await expect(view.getByText(m.moderation_target_withheld())).toBeVisible();
    close.focus();
    await userEvent.keyboard('{Enter}');
    await waitFor(() => expect(view.getByRole('button', { name: m.moderation_history_open_receipt() })).toHaveFocus());
    const back = await view.findByRole('button', { name: m.moderation_workbench_history_return() });
    back.focus();
    await userEvent.keyboard('{Enter}');
    await waitFor(() => expect(canvasElement.querySelector('#workbench-queue-reports')).toHaveFocus());
  },
};
export const InitialPage: Story = {
  args: {
    page: {
      ...page,
      entries: [
        {
          ...entry,
          id: restoredVersion.decision.id,
          targetId: restoredVersion.decision.targetId,
          revisionId: restoredVersion.decision.revisionId,
          postRestriction: restoredVersion.decision.postRestriction,
          decidedAt: restoredVersion.decision.decidedAt,
          statement: restoredVersion.decision.statement,
          appeal: restoredVersion.decision.appeal,
        },
      ],
    },
  },
};
export const Withheld: Story = {
  args: {
    page: {
      ...page,
      entries: [
        {
          ...entry,
          statement: '',
          history: { reasonState: 'retired', decider: 'retired', receipt: 'unavailable', target: 'unavailable' },
        },
      ],
    },
  },
};
export const Sparse: Story = { args: { page: { ...page, entries: [] } } };
export const Empty: Story = { args: { page: { ...page, entries: [], next: null } } };
export const Denied: Story = {
  args: { page: { state: 'denied', entries: [], next: null } },
  play: async ({ canvasElement }) => {
    const view = within(canvasElement);
    await view.findByText(m.moderation_workbench_denied());
    await expect(view.queryByRole('button', { name: m.library_window_number({ page: 2 }) })).toBeNull();
    await expect(view.queryByRole('button', { name: m.moderation_history_open_receipt() })).toBeNull();
  },
};

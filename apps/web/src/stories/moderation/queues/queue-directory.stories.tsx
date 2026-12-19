import { useCallback, useEffect, useMemo, useState } from 'react';
import { createKernelClient } from '@rezics/client';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, userEvent, waitFor, within } from 'storybook/test';
import { WorkbenchPage } from '../../../moderation/workbench-queue/page';
import { WorkbenchPreparing } from '../../../moderation/workbench-queue/view';
import { prepareWorkbenchRead, readWorkbenchPage, type WorkbenchRead } from '../../../moderation/workbench-queue/read';
import { workbenchSearch, type WorkbenchSearch } from '../../../moderation/workbench-queue/scope';
import type { ModerationDirectoryPage } from '../../../moderation/workbench-queue/directory';
import { privateReaderFingerprint } from '../../../moderation/private-reader-origin';
import { sessionQuery } from '../../../session/query';
import { m } from '../../../paraglide/messages.js';
import { AppShell } from '../../../shell/shell';
import { PatternStory } from '../../page';
import { moderationQueueFixture, postReport, queueViewports, resolvedQueueFixture } from './fixtures';
import { openModerationTasks } from './workspace';

type Mode = 'ready' | 'empty' | 'preparing' | 'unavailable' | 'denied' | 'stale' | 'sparse' | 'loading' | 'closed';
const placeId = '0192f3a0-6c1e-7b2a-9d4e-000000000100';
const longLabel = 'A discussion place with a long title that wraps without hiding its queue choices — '
  .repeat(5)
  .trim();

/** The served prepare/read/page composition through installed client transport fixtures. */
function DirectoryStory({ mode = 'ready', continuation = false }: { mode?: Mode; continuation?: boolean }) {
  const cache = useMemo(() => {
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    client.setQueryData(sessionQuery.queryKey, {
      state: 'signed-in',
      subject: 'directory-story-reader',
      csrfToken: null,
    });
    return client;
  }, []);
  const [search, setSearch] = useState(() =>
    workbenchSearch(continuation ? { directoryCursor: 'original-frontier' } : {}),
  );
  const [page, setPage] = useState<WorkbenchRead>();
  const [revision, retry] = useState(0);
  const read = useCallback(
    async (input: WorkbenchSearch, signal?: AbortSignal): Promise<WorkbenchRead> => {
      const directory: ModerationDirectoryPage =
        mode === 'preparing' || mode === 'unavailable' || mode === 'denied' || mode === 'stale'
          ? { state: mode, items: [], next: null }
          : {
              state: 'ready',
              source: 'illustrative-native-source',
              validUntil: new Date(Date.now() + 180000).toISOString(),
              next: mode === 'sparse' ? 'native-opaque-frontier' : null,
              items:
                mode === 'empty' || mode === 'sparse'
                  ? []
                  : [
                      {
                        scope: { kind: 'publication', id: placeId },
                        label: longLabel,
                        parent: { id: 'parent-realm', label: 'A currently disclosed parent Realm with a long name' },
                        queues: ['reports', 'appeals', 'resolved'],
                        viewer: { open: mode === 'closed' ? 'denied' : 'permitted' },
                      },
                      {
                        scope: { kind: 'catalogue' },
                        label: 'Global catalogue',
                        parent: null,
                        queues: ['reports', 'resolved'],
                        viewer: { open: mode === 'closed' ? 'unavailable' : 'permitted' },
                      },
                    ],
            };
      const native = createKernelClient('https://illustrative-kernel.invalid', {
        fetch: (async (input, init) => {
          const { pathname: path, searchParams } = new URL(new Request(input, init).url);
          if (path === '/v1/me/moderation-directory') return Response.json(directory);
          if (path === `/v1/publication-places/${placeId}/appeals`) return Response.json({ appeals: [], next: null });
          if (path === `/v1/publication-places/${placeId}/reports`) {
            const fixture = searchParams.get('status') === 'resolved' ? resolvedQueueFixture : moderationQueueFixture;
            const targetKind = searchParams.get('targetKind');
            const reports = fixture.reports.filter(({ target }) => targetKind === 'all' || target.kind === targetKind);
            return Response.json({ reports, next: null });
          }
          if (path === '/v1/catalogue/reports') return Response.json({ reports: [], next: null });
          return Response.json({ code: 'not_found' }, { status: 404 });
        }) as typeof fetch,
      });
      return readWorkbenchPage(
        native,
        input,
        'Bearer illustrative-story',
        {
          subject: 'directory-story-reader',
          csrfFingerprint: await privateReaderFingerprint(null),
        },
        signal,
      );
    },
    [mode],
  );
  useEffect(() => {
    const controller = new AbortController();
    setPage(undefined);
    void prepareWorkbenchRead(cache, search, read, controller.signal).then(
      (result) => {
        if (!controller.signal.aborted) setPage(result);
      },
      () => undefined,
    );
    return () => controller.abort();
  }, [cache, search, read, revision]);
  return (
    <QueryClientProvider client={cache}>
      {page && mode !== 'loading' ? (
        <WorkbenchPage
          key={page.generation}
          page={page}
          search={search}
          onSearch={setSearch}
          onRetry={() => retry((value) => value + 1)}
          read={read}
        />
      ) : (
        <WorkbenchPreparing />
      )}
    </QueryClientProvider>
  );
}

const meta = {
  title: 'Moderation/Queues/Queue Directory',
  id: 'pages-moderation-queue-directory',
  component: DirectoryStory,
  parameters: {
    layout: 'fullscreen',
    viewport: { options: queueViewports },

    docs: {
      description: {
        component:
          'Open a publication queue, inspect a submitted report, switch to appeals and return to the same directory.',
      },
    },
  },
  decorators: [
    (Story) => (
      <PatternStory visitor="Signed In" path="/moderation/workbench">
        <AppShell>
          <Story />
        </AppShell>
      </PatternStory>
    ),
  ],
} satisfies Meta<typeof DirectoryStory>;
export default meta;
type Story = StoryObj<typeof meta>;

export const KeyboardAndLongLabels: Story = {
  tags: ['interaction'],
  play: async ({ canvasElement }) => {
    const view = within(canvasElement);
    const label = `${longLabel}: ${m.moderation_workbench_queue_reports()}`;
    const link = await view.findByRole('link', { name: label });
    const destination = new URL(link.getAttribute('href')!, window.location.origin);
    await expect(destination.searchParams.get('place')).toBe(placeId);
    link.focus();
    await expect(link).toHaveFocus();
    await userEvent.keyboard('{Enter}');
    const row = (await view.findByText(postReport.evidence!)).closest('li')!;
    const name = m.moderation_workbench_triage_details();
    const details = within(row).getByRole('button', { name });
    details.focus();
    await userEvent.keyboard('{Enter}');
    const report = within(await within(canvasElement.ownerDocument.body).findByRole('dialog', { name }));
    await expect(report.getByText(postReport.id)).toBeVisible();
    await expect(report.getByText(postReport.target.id)).toBeVisible();
    await userEvent.keyboard('{Escape}');
    await waitFor(() => expect(details).toHaveFocus());
    const reports = { name: m.moderation_workbench_queue_reports() };
    const appeals = { name: m.moderation_workbench_queue_appeals() };
    await expect(view.getByRole('heading', { ...reports, level: 1 })).toBeVisible();
    await expect(view.getByText(placeId)).toBeVisible();
    const tasks = await openModerationTasks(canvasElement);
    await expect(tasks.getByRole('link', reports)).toHaveAttribute('aria-current', 'page');
    await userEvent.click(tasks.getByRole('link', appeals));
    await expect(await view.findByRole('heading', { ...appeals, level: 1 })).toBeVisible();
    await expect(view.getByText(m.moderation_workbench_empty())).toBeVisible();
    await expect(view.queryByText(postReport.evidence!)).toBeNull();
    const appealTasks = await openModerationTasks(canvasElement);
    await expect(appealTasks.getByRole('link', appeals)).toHaveAttribute('aria-current', 'page');
    await userEvent.click(appealTasks.getByRole('link', reports));
    await expect(await view.findByRole('heading', { ...reports, level: 1 })).toBeVisible();
    const returnTasks = await openModerationTasks(canvasElement);
    await userEvent.click(returnTasks.getByRole('link', { name: m.moderation_directory_return() }));
    await expect(await view.findByRole('link', { name: label })).toBeVisible();
  },
};
export const Loading: Story = { args: { mode: 'loading' } };
export const SparseContinuation: Story = { args: { mode: 'sparse' } };
export const Unavailable: Story = { args: { mode: 'unavailable' } };
export const Denied: Story = { args: { mode: 'denied' } };
export const Expired: Story = { args: { mode: 'stale' } };
export const ClosedAdvice: Story = {
  args: { mode: 'closed' },
  play: async ({ canvasElement }) => {
    const view = within(canvasElement);
    await expect(await view.findByText(m.moderation_workbench_denied())).toBeVisible();
    await expect(canvasElement.querySelector('[data-moderation-scope], [data-shell-context-navigation]')).toBeNull();
  },
};
export const Empty: Story = { args: { mode: 'empty' } };
export const Preparing: Story = { args: { mode: 'preparing' } };
export const FailedContinuation: Story = { args: { mode: 'unavailable', continuation: true } };
export const ModerationDirectory: Story = { name: 'Default' };

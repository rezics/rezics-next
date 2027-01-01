import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createKernelClient } from '@rezics/client';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, userEvent, waitFor, within } from 'storybook/test';
import { WorkbenchCaseDetail } from '../../../moderation/workbench-case';
import {
  parseWorkbenchCaseSearch,
  workbenchCaseQueueHref,
  workbenchCaseFromPage,
  type WorkbenchCaseSearch,
} from '../../../moderation/workbench-case/read-model';
import { localizeHref } from '../../../paraglide/runtime.js';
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

type Mode =
  | 'repeated'
  | 'revoked'
  | 'long'
  | 'ready'
  | 'empty'
  | 'preparing'
  | 'unavailable'
  | 'denied'
  | 'stale'
  | 'rejected'
  | 'sparse'
  | 'loading'
  | 'closed';
const placeId = '0192f3a0-6c1e-7b2a-9d4e-000000000100';
const longLabel =
  'Translating the classics · A reading circle for parallel editions, historical annotations and unabridged translations';
const names = [
  'The Quiet Novel Club',
  'Coastal Atlas',
  'Letters from Kyoto',
  'First editions',
  'Reading in translation',
  'North Coast Sketchbooks',
  'The Cartographers',
  'Night Train',
  'Winter Reading',
  'Paper & Ink',
  'Science fiction in translation',
  'Library volunteers',
  'Slow reading',
  'Environmental history',
  'Rare books',
  'Margins',
  'Bookbinding',
  'Mystery readers',
  'Open shelves',
  'Night Train',
  'City histories',
  'Field journals',
  'Poetry exchange',
  'Maps and manuscripts',
];
function directoryPage(mode: Mode, cursor?: string): ModerationDirectoryPage {
  if (mode === 'preparing' || mode === 'unavailable' || mode === 'denied' || mode === 'stale')
    return { state: mode, items: [], next: null };
  if (mode === 'revoked' && cursor) return { state: 'denied', items: [], next: null };
  const sparse = mode === 'sparse' && !cursor;
  const later = cursor === 'autumn-places';
  const repeated = cursor === 'overlap';
  const labels =
    mode === 'closed' || mode === 'long'
      ? [longLabel]
      : later
        ? names.slice(19)
        : repeated
          ? names.slice(17, 19)
          : names.slice(0, 19);
  const items: Extract<ModerationDirectoryPage, { state: 'ready' }>['items'] = [];
  if (!sparse && mode !== 'empty') {
    if (!cursor)
      items.push({
        scope: { kind: 'catalogue' },
        label: 'Catalogue',
        parent: null,
        queues: ['reports', 'resolved'],
        viewer: { open: mode === 'closed' ? 'unavailable' : 'permitted' },
      });
    labels.forEach((label, i) => {
      const id = placeId.slice(0, -3) + String(100 + i + (later ? 19 : repeated ? 17 : 0));
      items.push({
        scope: { kind: 'publication', id },
        label,
        parent: { id, label },
        queues: ['reports', 'appeals', 'resolved'],
        viewer: { open: mode === 'closed' ? 'denied' : 'permitted' },
      });
    });
  }
  return {
    state: 'ready',
    source: 'directory-' + (cursor ?? 'start'),
    validUntil: new Date(Date.now() + 150000).toISOString(),
    next:
      mode === 'long' || mode === 'closed' || mode === 'empty' || later
        ? null
        : mode === 'repeated'
          ? 'cycle'
          : sparse
            ? 'first-places'
            : repeated
              ? 'autumn-places'
              : 'overlap',
    items,
  };
}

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
    workbenchSearch(
      mode === 'rejected'
        ? { directoryCursor: 'expired-frontier' }
        : continuation
          ? { directoryCursor: 'autumn-places' }
          : {},
    ),
  );
  const [inspection, inspect] = useState<{ id: string; search: WorkbenchCaseSearch }>();
  const [page, setPage] = useState<WorkbenchRead>();
  const failed = useRef(false);
  const [revision, retry] = useState(0);
  const read = useCallback(
    async (input: WorkbenchSearch, signal?: AbortSignal): Promise<WorkbenchRead> => {
      const inputPlace = input.place;
      const native = createKernelClient('https://illustrative-kernel.invalid', {
        fetch: (async (input, init) => {
          const { pathname: path, searchParams } = new URL(new Request(input, init).url);
          if (path === '/v1/me/moderation-directory') {
            if (mode === 'rejected' && searchParams.get('cursor') === 'expired-frontier')
              return Response.json({ code: 'stale_cursor' }, { status: 409 });
            if (continuation && !failed.current && searchParams.get('cursor') === 'autumn-places') {
              failed.current = true;
              return Response.json({ state: 'unavailable', items: [], next: null });
            }
            return Response.json(directoryPage(mode, searchParams.get('cursor') ?? undefined));
          }
          if (path === `/v1/publication-places/${inputPlace}/appeals`)
            return Response.json({ appeals: [], next: null });
          if (path === `/v1/publication-places/${inputPlace}/reports`) {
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
    [mode, continuation],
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
  const detail = inspection
    ? workbenchCaseFromPage(
        { state: 'ready', ...(search.queue === 'resolved' ? resolvedQueueFixture : moderationQueueFixture) },
        inspection.id,
      )
    : null;
  return (
    <QueryClientProvider client={cache}>
      {detail?.state === 'ready' && inspection && search.place ? (
        <WorkbenchCaseDetail
          search={inspection.search}
          report={detail.report}
          boardId={search.place}
          target={detail.target}
          revision={detail.revision}
          actionAdvice={{ dismiss: false, takeDown: false }}
          queueHref={localizeHref(workbenchCaseQueueHref(inspection.search))}
          onReturnQueue={() => {
            setPage(undefined);
            inspect(undefined);
            retry((value) => value + 1);
          }}
          isCurrent={() => true}
          register={() => () => {}}
          onAction={async () => ({ ok: false, state: 'forbidden' })}
        />
      ) : page && mode !== 'loading' ? (
        <WorkbenchPage
          key={page.generation}
          page={page}
          search={search}
          onSearch={setSearch}
          onOpenCase={(item, href) => {
            const parsed = parseWorkbenchCaseSearch(
              Object.fromEntries(new URL(href, window.location.origin).searchParams),
            );
            if (parsed && parsed.boardId === search.place && page.cases.some((row) => row.id === item.id))
              inspect({ id: item.id, search: parsed });
          }}
          onAction={async () => ({ ok: false, state: 'forbidden' })}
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
  title: 'Staff/Moderation/Queue Directory',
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
  args: { mode: 'long' },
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
    await waitFor(() => {
      expect(report.getByText(postReport.id)).toBeVisible();
      expect(report.getByText(postReport.target.id)).toBeVisible();
    });
    await userEvent.keyboard('{Escape}');
    await waitFor(() => expect(details).toHaveFocus());
    const reports = { name: m.moderation_workbench_queue_reports() };
    const appeals = { name: m.moderation_workbench_queue_appeals() };
    await expect(view.getByRole('heading', { ...reports, level: 1 })).toBeVisible();
    await expect(view.getByText(longLabel)).toBeVisible();
    const tasks = await openModerationTasks(canvasElement);
    await expect(tasks.getByRole('link', reports)).toHaveAttribute('aria-current', 'page');
    await userEvent.click(tasks.getByRole('link', appeals));
    await expect(await view.findByRole('heading', { ...appeals, level: 1 })).toBeVisible();
    await expect(await view.findByText(m.moderation_workbench_empty())).toBeVisible();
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
export const RepeatedCursor: Story = { args: { mode: 'repeated' } };
export const LostAccess: Story = { args: { mode: 'revoked' } };
export const Loading: Story = { args: { mode: 'loading' } };
export const SparseContinuation: Story = { args: { mode: 'sparse' } };
export const Unavailable: Story = { args: { mode: 'unavailable' } };
export const Denied: Story = { args: { mode: 'denied' } };
export const RejectedCursor: Story = {
  args: { mode: 'rejected' },
  play: async ({ canvasElement }) => {
    const view = within(canvasElement);
    const task = await view.findByRole('link', { name: m.moderation_directory_open_scope({ label: names[0]! }) });
    await expect(task).toBeVisible();
    await expect(view.queryByText(m.moderation_directory_expired())).toBeNull();
    await expect(canvasElement.querySelector('a[data-moderation-scope]')?.getAttribute('href')).not.toContain(
      'expired-frontier',
    );
  },
};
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
export const FailedContinuation: Story = { args: { continuation: true } };
export const ModerationDirectory: Story = { name: 'Default' };

import { installReactGlobals } from './support/dom-globals.ts';
import { expect, mock, test } from 'bun:test';
import { createMemoryHistory, createRootRoute, createRoute, createRouter } from '@tanstack/react-router';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { createKernelClient, type KernelClient } from '@rezics/client';
import type { ReportReadInput } from '../src/moderation/reports-read';
import { m } from '../src/paraglide/messages.js';
import { ruleRef, rulesPath, rulesRevision } from '../src/stories/moderation/reports/rule';

mock.module('cloudflare:workers', () => ({ env: {} }));

const { prepareModerationReportRead, readModerationReportPage, reportReadKey } =
  await import('../src/moderation/reports-read');
const { parseWorkbenchCaseSearch, workbenchCaseInput, workbenchCaseQueueHref } =
  await import('../src/moderation/workbench-case/read-model');
const { Route: CaseRoute } = await import('../src/routes/moderation/cases.$id');
const { WorkbenchCasePage } = await import('../src/moderation/workbench-case');
const { privateReaderFingerprint } = await import('../src/moderation/private-reader-origin');

const reportId = '0192f3a0-6c1e-7b2a-9d4e-000000000101';
const postId = '0192f3a0-6c1e-7b2a-9d4e-000000000102';
const revisionId = '0192f3a0-6c1e-7b2a-9d4e-000000000103';

const envelope = {
  report: {
    id: reportId,
    target: { kind: 'post', id: postId },
    revisionId,
    reason: 'spam',
    evidence: 'The submitted report evidence stays attached to this exact report.',
    createdAt: '2026-10-01T09:30:00.000Z',
    outcome: null,
    resolvedAt: null,
  },
  inspection: {
    reportedRevision: {
      state: 'available',
      value: { id: postId, revisionId, body: 'The exact reported revision.' },
      destination: null,
    },
    currentTarget: {
      state: 'available',
      value: { id: postId, availability: 'available', body: 'The independently read current target.' },
      destination: { placeId: 'board-opened', threadId: 'thread-current' },
    },
    viewer: { canDismiss: true, canTakeDown: false },
  },
};

test('a removed current target still honors a native dismissal decision', async () => {
  const client = {
    reports: () => ({
      get: async () => ({
        data: {
          ...envelope,
          inspection: {
            ...envelope.inspection,
            currentTarget: { state: 'taken-down', value: null, destination: null },
            viewer: { canDismiss: true, canTakeDown: false },
          },
        },
        error: null,
      }),
    }),
  } as unknown as KernelClient;
  const page = await readModerationReportPage(
    client,
    { reportId, boardId: 'board-opened' },
    'Bearer moderator',
    'viewer-1',
  );

  expect(page.inspection).toMatchObject({ currentState: 'taken-down', canDismiss: true, canTakeDown: false });
  expect(page.targets[0]?.value).toBeNull();
});

test('a stable case request performs one exact report GET and keeps the captured cursor only for return', async () => {
  const search = parseWorkbenchCaseSearch({
    boardId: 'board-opened',
    queue: 'reports',
    triage: 'urgent',
    status: 'pending',
    targetKind: 'post',
    order: 'oldest',
    cursor: 'signed/+case-cursor==',
    thread: 'thread-opened',
  });
  expect(search).not.toBeNull();
  const input = workbenchCaseInput(search!, reportId);
  expect(input.reportId).toBe(reportId);
  const params = new URL(workbenchCaseQueueHref(input), 'https://site.test').searchParams;
  expect(params.get('cursor')).toBe(search!.cursor);
  expect(params.get('triage')).toBe('urgent');
  expect(reportReadKey(input)).toBe(reportReadKey({ ...input, cursor: 'new-page' }));
  expect(reportReadKey(input)).not.toBe(reportReadKey({ reportId, boardId: 'another-place' }));

  const calls: Array<{ id: string; authorization: string | undefined }> = [];
  const nativeClient = {
    reports: ({ id }: { id: string }) => ({
      get: async ({ headers }: { headers: { authorization?: string } }) => {
        calls.push({ id, authorization: headers.authorization });
        return { data: envelope, error: null };
      },
    }),
  } as unknown as KernelClient;
  const page = await readModerationReportPage(nativeClient, input, 'Bearer current-moderator', 'viewer-1');

  expect(calls).toEqual([{ id: reportId, authorization: 'Bearer current-moderator' }]);
  expect(page.state).toBe('ready');
  expect(page.reports.map(({ id }) => id)).toEqual([reportId]);
  expect(page.revisions[0]?.value).toEqual(envelope.inspection.reportedRevision.value);
  expect(page.targets[0]?.value).toEqual(envelope.inspection.currentTarget.value);
  expect(page.inspection).toEqual({
    currentState: 'available',
    reportedRevisionState: 'available',
    destination: { placeId: 'board-opened', threadId: 'thread-current' },
    canDismiss: true,
    canTakeDown: false,
  });
});

test('only a scoped inspection resolves a rule and its absence never selects the reported revision as a fallback', async () => {
  const calls: string[] = [];
  const report = { ...envelope.report, reason: 'realm_rule', ruleRef };
  let readable = true;
  const client = createKernelClient('https://kernel.test', {
    fetch: (async (input, init) => {
      const path = new URL(new Request(input, init).url).pathname;
      calls.push(path);
      if (path === rulesPath && readable) return Response.json(rulesRevision);
      if (path === `/v1/reports/${reportId}`) return Response.json({ ...envelope, report });
      return new Response(null, { status: 404 });
    }) as typeof fetch,
  });
  const read = (boardId: string) =>
    readModerationReportPage(client, { reportId, boardId }, 'Bearer moderator', 'viewer-1');
  expect((await read('other-board')).state).toBe('unavailable');
  expect(calls).toEqual([`/v1/reports/${reportId}`]);
  const page = await read('board-opened');
  expect(page.reports[0]).toMatchObject({ ruleRef, revisionId, citedRule: { number: 2 } });
  expect(page.revisions[0]?.value).toEqual(envelope.inspection.reportedRevision.value);
  readable = false;
  const unavailable = await read('board-opened');
  expect(unavailable.reports[0]).toEqual(report);
  expect(unavailable.inspection?.canDismiss).toBe(true);
  expect(calls.slice(1)).toEqual([`/v1/reports/${reportId}`, rulesPath, `/v1/reports/${reportId}`, rulesPath]);
});

test('thread inspection shows the reported opening post and pins the independent current revision', async () => {
  const { selected, later, current } =
    await import('../src/stories/community/publishing-and-revisions/exact-revision/fixture');
  const { reviewedModerationRevision } = await import('../src/moderation/target-content');
  const calls: Request[] = [];
  const client = createKernelClient('https://kernel.test', {
    fetch: async (input, init) => {
      calls.push(new Request(input, init));
      return Response.json({
        report: {
          ...envelope.report,
          target: { kind: 'thread', id: current.thread.id },
          revisionId: selected.revisionId,
        },
        inspection: {
          reportedRevision: { state: 'available', value: selected, destination: null },
          currentTarget: {
            state: 'available',
            value: current.thread,
            destination: { placeId: current.thread.placeId, threadId: current.thread.id },
          },
          viewer: { canDismiss: false, canTakeDown: true },
        },
      });
    },
  });
  const input = { reportId, boardId: current.thread.placeId };
  const page = await readModerationReportPage(client, input, 'Bearer moderator', 'viewer-1');
  expect(calls.map((request) => [request.method, request.url])).toEqual([
    ['GET', `https://kernel.test/v1/reports/${reportId}`],
  ]);
  expect(page.state).toBe('ready');
  const markup = renderToStaticMarkup(<WorkbenchCasePage reportId={reportId} page={page} input={input} />);
  expect(markup).toContain('The original edition leaves room for the reader to pause.');
  expect(markup).toContain('The later edition makes the ending more explicit.');
  expect(markup).toContain(`/threads/${current.thread.id}`);
  expect(markup).toContain(`/posts/${selected.id}/revisions/${selected.revisionId}`);
  expect(markup).toContain(m.moderation_take_down());
  expect(markup).not.toContain(m.moderation_dismiss());
  expect(reviewedModerationRevision(page.targets[0]!)).toBe(later.revisionId);
});

test('a mismatched report, post, revision or destination admits no evidence or commands', async () => {
  const { reportedRevision, currentTarget } = envelope.inspection;
  for (const patch of [
    { reportedRevision: { ...reportedRevision, value: { ...reportedRevision.value, revisionId: 'wrong' } } },
    { reportedRevision: { ...reportedRevision, value: { ...reportedRevision.value, id: 'wrong' } } },
    { currentTarget: { ...currentTarget, value: { ...currentTarget.value, id: 'wrong' } } },
    { currentTarget: { ...currentTarget, value: { ...currentTarget.value, threadId: 'wrong' } } },
    { currentTarget: { ...currentTarget, destination: { ...currentTarget.destination, placeId: 'wrong' } } },
    null,
  ]) {
    const client = createKernelClient('https://kernel.test', {
      fetch: async () =>
        Response.json({
          report: patch ? envelope.report : { ...envelope.report, id: 'wrong' },
          inspection: { ...envelope.inspection, ...patch },
        }),
    });
    const input = { reportId, boardId: 'board-opened' };
    const page = await readModerationReportPage(client, input, 'Bearer moderator', 'viewer-1');
    expect(page).toMatchObject({ state: 'unavailable', reports: [], targets: [], revisions: [] });
    expect(page.inspection).toBeUndefined();
  }
});

test('the exact report reader shares 404 for concealed and unknown IDs without scanning', async () => {
  const calls: string[] = [];
  const nativeClient = {
    reports: ({ id }: { id: string }) => ({
      get: async () => {
        calls.push(id);
        return { data: undefined, error: new Error('not found'), status: 404 };
      },
    }),
  } as unknown as KernelClient;
  const input: ReportReadInput = { reportId, boardId: 'captured-return-board' };
  const page = await readModerationReportPage(nativeClient, input, 'Bearer moderator', 'viewer-1');
  expect(calls).toEqual([reportId]);
  expect(page.state).toBe('unavailable');
  expect(page.reports).toEqual([]);
});

test('current concealment withholds its body and advice while preserving the distinct reported revision state', async () => {
  const nativeClient = {
    reports: () => ({
      get: async () => ({
        data: {
          ...envelope,
          inspection: {
            reportedRevision: { state: 'erased', value: null, destination: null },
            currentTarget: {
              state: 'withheld',
              value: { id: postId, body: 'PRIVATE CURRENT BODY' },
              destination: { placeId: 'concealed-place', threadId: 'concealed-thread' },
            },
            viewer: { canDismiss: false, canTakeDown: false },
          },
        },
        error: null,
      }),
    }),
  } as unknown as KernelClient;
  const page = await readModerationReportPage(
    nativeClient,
    { reportId, boardId: 'captured-return-board' },
    'Bearer current-moderator',
    'viewer-1',
  );

  expect(page.state).toBe('ready');
  expect(page.targets[0]?.value).toBeNull();
  expect(page.revisions[0]?.value).toBeNull();
  expect(page.inspection).toEqual({
    currentState: 'withheld',
    reportedRevisionState: 'erased',
    destination: null,
    canDismiss: false,
    canTakeDown: false,
  });
});

test('a community case binds the exact native target and restores the selected queue window', async () => {
  const search = parseWorkbenchCaseSearch({
    scope: 'realm',
    container: 'realm-1',
    queue: 'reports',
    status: 'pending',
    order: 'oldest',
    cursor: 'signed/+realm-cursor==',
  })!;
  const input = workbenchCaseInput(search, reportId);
  const report = {
    ...envelope.report,
    target: { kind: 'realm', id: 'realm-1' },
    revisionId: null,
  };
  const calls: string[] = [];
  const nativeClient = {
    reports: ({ id }: { id: string }) => ({
      get: async () => {
        calls.push(id);
        return {
          data: {
            report,
            inspection: {
              reportedRevision: { state: 'unavailable', value: null, destination: null },
              currentTarget: { state: 'available', value: null, destination: null },
              viewer: { canDismiss: true, canTakeDown: false },
            },
          },
        };
      },
    }),
  } as unknown as KernelClient;
  const page = await readModerationReportPage(nativeClient, input, 'Bearer moderator', 'viewer-1');
  expect(calls).toEqual([reportId]);
  expect(page.state).toBe('ready');
  expect(page.reports[0]?.target).toEqual(report.target);
  expect(page.inspection?.canDismiss).toBe(true);
  expect(page.inspection?.canTakeDown).toBe(false);
  const searchParams = new URL(workbenchCaseQueueHref(search), 'https://site.test').searchParams;
  expect(Object.fromEntries(searchParams)).toEqual({
    scope: 'realm',
    container: 'realm-1',
    queue: 'reports',
    targetKind: 'all',
    order: 'oldest',
    cursor: 'signed/+realm-cursor==',
  });

  const other = { container: { kind: 'realm' as const, id: 'realm-2' }, reportId };
  expect(reportReadKey(other)).not.toBe(reportReadKey(input));
  const mismatched = await readModerationReportPage(nativeClient, other, 'Bearer moderator', 'viewer-1');
  expect(mismatched.state).toBe('unavailable');
  expect(mismatched.reports).toEqual([]);
});

test('SPA navigation serializes the scoped case as an address and decodes it for the native read', () => {
  const root = createRootRoute();
  const detail = createRoute({
    getParentRoute: () => root,
    path: '/moderation/cases/$id',
    validateSearch: CaseRoute.options.validateSearch!,
  });
  const router = createRouter({
    routeTree: root.addChildren([detail]),
    history: createMemoryHistory(),
    stringifySearch(search) {
      const params = new URLSearchParams();
      for (const [key, value] of Object.entries(search)) {
        if (typeof value === 'string') params.append(key, value);
      }
      return params.size ? `?${params}` : '';
    },
  });
  const href = `/moderation/cases/${reportId}?scope=realm&container=realm-one&status=pending`;
  const location = router.buildLocation({ href, _includeValidateSearch: true } as never);
  const url = new URL(location.publicHref, 'https://test.invalid');
  expect(url.searchParams.get('scope')).toBe('realm');
  expect(url.searchParams.get('container')).toBe('realm-one');
  expect(CaseRoute.options.loaderDeps?.({ search: Object.fromEntries(url.searchParams) })).toMatchObject({
    container: { kind: 'realm', id: 'realm-one' },
  });
  expect(parseWorkbenchCaseSearch({ scope: 'space', container: 'realm-one' })).toBeNull();
});

test('the first browser-prepared case enables review after connecting its admitted reader', async () => {
  const { Window } = await import('happy-dom');
  const browser = new Window({ url: 'https://site.test/en/moderation/cases/current' });
  const restoreDomGlobals = installReactGlobals(browser, {
    HTMLButtonElement: browser.HTMLButtonElement,
    MutationObserver: browser.MutationObserver,
    requestAnimationFrame: browser.requestAnimationFrame.bind(browser),
    cancelAnimationFrame: browser.cancelAnimationFrame.bind(browser),
  });
  const cache = new QueryClient();
  const { createRoot } = await import('react-dom/client');
  const host = document.body.appendChild(document.createElement('div'));
  const root = createRoot(host);
  const controller = new AbortController();
  try {
    const subject = 'report-moderator';
    const csrfToken = 'same-browser-reader-token';
    cache.setQueryData(['session'], { state: 'signed-in', subject, csrfToken });
    const origin = { subject, csrfFingerprint: await privateReaderFingerprint(csrfToken) };
    const search = parseWorkbenchCaseSearch({ scope: 'realm', container: 'realm-one', status: 'pending' })!;
    const input = workbenchCaseInput(search, reportId);
    const native = {
      reports: () => ({
        get: async () => ({
          status: 200,
          data: {
            report: { ...envelope.report, target: { kind: 'realm', id: 'realm-one' }, revisionId: null },
            inspection: {
              reportedRevision: { state: 'unavailable', value: null, destination: null },
              currentTarget: { state: 'available', value: null, destination: null },
              viewer: { canDismiss: true, canTakeDown: false },
            },
          },
        }),
      }),
    } as unknown as KernelClient;
    const page = await prepareModerationReportRead(
      cache,
      input,
      () => readModerationReportPage(native, input, 'Bearer fixture-moderator', subject, origin),
      controller.signal,
    );
    expect(page.readerBinding?.placement).toBe('browser');
    expect(page.state).toBe('ready');
    const onAction = mock(async () => ({ ok: true as const }));
    await act(async () =>
      root.render(
        <QueryClientProvider client={cache}>
          <WorkbenchCasePage page={page} input={input} search={search} reportId={reportId} onAction={onAction} />
        </QueryClientProvider>,
      ),
    );
    const review = host.querySelector('form')!;
    expect(review.getAttribute('aria-label')).toBe(m.moderation_queue_review());
    expect(review.textContent).toContain(m.moderation_queue_dismiss_hint());
    const dismiss = [...host.querySelectorAll('button')].find(
      (button) => button.textContent === m.moderation_dismiss(),
    );
    expect(host.querySelector('textarea[name=reason]')).toBeNull();
    await act(async () => dismiss!.click());
    expect(onAction.mock.calls[0]?.[0]).toMatchObject({ action: 'dismiss', reportId });
    await act(async () => {
      cache.setQueryData(['session'], { state: 'signed-in', subject, csrfToken: 'replacement-reader-token' });
    });
    expect(host.textContent).not.toContain(envelope.report.evidence);
    expect(host.contains(review)).toBe(false);
  } finally {
    await act(async () => root.unmount());
    controller.abort();
    cache.clear();
    await browser.happyDOM.close();
    restoreDomGlobals();
  }
});

import { afterAll, expect, mock, spyOn, test } from 'bun:test';
import { createKernelClient } from '@rezics/client';
import { dirname } from 'node:path';

mock.module('cloudflare:workers', () => ({ env: {} }));
const { Window } = await import(
  Bun.resolveSync('happy-dom', dirname(Bun.resolveSync('@puckeditor/core', import.meta.dir)))
);
const browser = new Window({ url: 'https://site.test/en/moderation/workbench' });
const globals = {
  window: browser,
  document: browser.document,
  navigator: browser.navigator,
  HTMLElement: browser.HTMLElement,
  Element: browser.Element,
  Node: browser.Node,
  MutationObserver: browser.MutationObserver,
  IS_REACT_ACT_ENVIRONMENT: true,
};
const saved = Object.keys(globals).map((key) => [key, Object.getOwnPropertyDescriptor(globalThis, key)] as const);
for (const [key, value] of Object.entries(globals))
  Object.defineProperty(globalThis, key, { configurable: true, writable: true, value });
const { act } = await import('react');
const { waitFor } = await import('@testing-library/dom');
const { createRoot } = await import('react-dom/client');
const { QueryClient, QueryClientProvider } = await import('@tanstack/react-query');
const related = await import('../src/moderation/workbench-queue/read');
const { WorkbenchView } = await import('../src/moderation/workbench-queue/view');
const { privateReaderFingerprint } = await import('../src/moderation/private-reader-origin');
const { m } = await import('../src/paraglide/messages.js');

afterAll(async () => {
  await browser.happyDOM.close();
  for (const [key, descriptor] of saved)
    if (descriptor) Object.defineProperty(globalThis, key, descriptor);
    else Reflect.deleteProperty(globalThis, key);
});

const scope = { kind: 'board', boardId: '01900000-0000-7000-8000-000000000001' } as const;
const queuePath = `/v1/publication-places/${scope.boardId}/reports`;
const search = related.workbenchSearch({
  place: scope.boardId,
  publicationKind: 'review',
  targetKind: 'post',
  order: 'oldest',
  cursor: 'exact-window',
});
const origin = { subject: 'moderator', csrfFingerprint: await privateReaderFingerprint(null) };
const report = {
  id: 'selected-report',
  target: { kind: 'post', id: 'selected-post' },
  reason: 'spam',
  evidence: null,
  revisionId: null,
  createdAt: '2026-11-01T00:00:00Z',
  outcome: null,
  resolvedAt: null,
} as const;
const onPage = { ...report, id: 'on-page-report', reporterId: 'current-reporter' };

function native(target: string = report.target.id, placeId: string = scope.boardId, denied = false) {
  const requests: URL[] = [];
  const client = createKernelClient('https://kernel.invalid', {
    fetch: (async (input, init) => {
      const request = new Request(input, init);
      const url = new URL(request.url);
      requests.push(url);
      expect(request.method).toBe('GET');
      expect(request.headers.get('authorization')).toBe('Bearer prepared');
      expect(init?.cache).toBe('no-store');
      if (url.pathname === queuePath) return Response.json({ reports: [report, onPage], next: 'next-page' });
      if (denied) return Response.json({ code: 'not_found' }, { status: 404 });
      return Response.json({
        report: { ...report, target: { kind: 'post', id: target } },
        inspection: {
          reportedRevision: { state: 'unavailable', value: null, destination: null },
          currentTarget: {
            state: 'available',
            value: { id: target },
            destination: { placeId, threadId: 'review-thread' },
          },
          viewer: { canDismiss: true, canTakeDown: true },
          relatedCases: [
            { id: 'older-report', outcome: 'withdrawn', createdAt: report.createdAt, resolvedAt: report.createdAt },
          ],
        },
      });
    }) as typeof fetch,
  });
  return { client, requests };
}

test('a Workbench group shows an off-page report under the original review queue window', async () => {
  const { client: kernel, requests } = native();
  const loader = spyOn(related, 'loadWorkbenchRelatedReports').mockImplementation(async ({ data, signal }) => ({
    readerOrigin: origin,
    cases: await related.readWorkbenchRelatedReports(
      kernel,
      scope,
      data.search,
      data.reportId,
      'Bearer prepared',
      origin,
      signal!,
    ),
  }));
  loader.mockRejectedValueOnce(new Error('Private service diagnostic'));
  const client = new QueryClient();
  client.setQueryData(['session'], { state: 'signed-in', subject: 'moderator', csrfToken: null });
  const host = document.createElement('main');
  document.body.append(host);
  const root = createRoot(host);
  const groupLink = (id: string) =>
    [...host.querySelectorAll('a')].find(
      (link) => link.getAttribute('aria-label') === m.moderation_workbench_related_case({ id }),
    );
  try {
    await act(async () =>
      root.render(
        <QueryClientProvider client={client}>
          <WorkbenchView
            page={{
              state: 'ready',
              realms: [],
              realmsNext: null,
              boards: [],
              boardsNext: null,
              cases: [report, onPage].map((row) => ({ kind: 'report', statement: null, decisionId: null, ...row })),
              next: 'next-page',
              search,
            }}
            onSearch={() => {}}
          />
        </QueryClientProvider>,
      ),
    );
    expect(requests).toHaveLength(0);
    const toggle = [...host.querySelectorAll('button')].find(
      (node) => node.textContent === m.moderation_workbench_related_reports(),
    );
    expect(toggle).toBeDefined();
    await act(async () => toggle!.click());
    await waitFor(() => expect(host.textContent).toContain(m.moderation_queue_error()), { container: host });
    expect(host.textContent).not.toContain('Private service diagnostic');
    expect(requests).toHaveLength(0);
    const retry = [...host.querySelectorAll('button')].find((node) => node.textContent === m.moderation_queue_retry());
    await act(async () => retry!.click());
    await waitFor(() => expect(groupLink('older-report')).toBeDefined(), { container: host });
    const offPage = groupLink('older-report');
    expect(offPage?.pathname).toEndWith('/moderation/cases/older-report');
    const address = new URL(offPage!.href);
    expect(address.searchParams.get('boardId')).toBe(scope.boardId);
    expect(address.searchParams.get('publicationKind')).toBe('review');
    expect(address.searchParams.get('cursor')).toBe('exact-window');
    expect(groupLink(onPage.id)).toBeDefined();
    expect(groupLink(report.id)).toBeUndefined();
    expect(loader).toHaveBeenCalledTimes(2);
    expect(host.querySelectorAll('li[id^="workbench-case-"]')).toHaveLength(2);
    expect(requests.map((url) => url.pathname)).toEqual([queuePath, '/v1/reports/selected-report']);
    expect(Object.fromEntries(requests[0]!.searchParams)).toEqual({
      kind: 'review',
      status: 'pending',
      order: 'oldest',
      targetKind: 'post',
      limit: '20',
      cursor: 'exact-window',
    });
    expect(requests[1]?.searchParams.get('includeRelatedCases')).toBe('true');
    expect(host.textContent).toContain('current-reporter');
  } finally {
    await act(async () => root.unmount());
    host.remove();
    client.clear();
    loader.mockRestore();
  }
});

test('a missing anchor on the captured page cannot trigger an exact or later-page read', async () => {
  const { client, requests } = native();
  const cases = await related.readWorkbenchRelatedReports(
    client,
    scope,
    search,
    'older-report',
    'Bearer prepared',
    origin,
    new AbortController().signal,
  );
  expect(cases).toEqual([]);
  expect(requests.map((url) => url.pathname)).toEqual([queuePath]);
});

test('related case summaries stay hidden on target mismatch, wrong place or refusal', async () => {
  for (const fixture of [
    native('different-post'),
    native(report.target.id, 'different-place'),
    native(undefined, undefined, true),
  ]) {
    expect(
      await related.readWorkbenchRelatedReports(
        fixture.client,
        scope,
        search,
        report.id,
        'Bearer prepared',
        origin,
        new AbortController().signal,
      ),
    ).toEqual([]);
    expect(fixture.requests).toHaveLength(2);
  }
});

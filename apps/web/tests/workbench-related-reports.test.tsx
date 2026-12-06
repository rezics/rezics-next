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

const scope = { kind: 'board', boardId: 'board-1' } as const;
const search = related.workbenchSearch({
  board: scope.boardId,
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

function native(target: string = report.target.id, boardId: string = scope.boardId, denied = false) {
  const requests: URL[] = [];
  const client = createKernelClient('https://kernel.invalid', {
    fetch: (async (input, init) => {
      const request = new Request(input, init);
      const url = new URL(request.url);
      requests.push(url);
      expect(request.method).toBe('GET');
      expect(request.headers.get('authorization')).toBe('Bearer prepared');
      expect(init?.cache).toBe('no-store');
      if (url.pathname === '/v1/audiences/board-1/reports')
        return Response.json({ reports: [report, onPage], next: 'next-page' });
      if (denied) return Response.json({ code: 'not_found' }, { status: 404 });
      return Response.json({
        report: { ...report, target: { kind: 'post', id: target } },
        inspection: {
          reportedRevision: { state: 'unavailable', value: null, destination: null },
          currentTarget: { state: 'available', value: { id: target }, destination: { boardId } },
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

test('a Workbench group shows an off-page report under the original Board window', async () => {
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
    const offPage = groupLink('older-report');
    expect(offPage?.pathname).toEndWith('/moderation/cases/older-report');
    expect(new URL(offPage!.href).searchParams.get('boardId')).toBe(scope.boardId);
    expect(new URL(offPage!.href).searchParams.get('cursor')).toBe('exact-window');
    expect(groupLink(onPage.id)).toBeDefined();
    expect(host.querySelectorAll('li[id^="workbench-case-"]')).toHaveLength(2);
    expect(requests.map((url) => url.pathname)).toEqual(['/v1/audiences/board-1/reports', '/v1/reports/selected-report']);
    expect(requests[0]?.searchParams.get('cursor')).toBe('exact-window');
    expect(requests[1]?.searchParams.get('includeRelatedCases')).toBe('true');
    expect(host.textContent).toContain('current-reporter');
  } finally {
    await act(async () => root.unmount());
    host.remove();
    client.clear();
    loader.mockRestore();
  }
});

test('related case summaries stay hidden on target mismatch, wrong Board or refusal', async () => {
  for (const fixture of [
    native('different-post'),
    native(report.target.id, 'different-board'),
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

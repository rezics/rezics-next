import { expect, mock, test } from 'bun:test';

const { createElement, act } = await import('react');
const { QueryClient, QueryClientProvider } = await import('@tanstack/react-query');
const { dirname } = await import('node:path');
const { Window } = await import(
  Bun.resolveSync('happy-dom', dirname(Bun.resolveSync('@puckeditor/core', import.meta.dir)))
);
// Retain the actual session hook, server handlers and generated transport via the existing local bridge.
const start = await import('@tanstack/react-start');
const startServer = await import('@tanstack/react-start/server');
const bridge = await import('../.storybook/react-start');
const originalSession = { state: 'signed-in' as const, subject: 'reviewer', csrfToken: 'AAAAAAAAAAAAAAAAAAAAAA' };
const replacementSession = { ...originalSession, csrfToken: 'BBBBBBBBBBBBBBBBBBBBBA' };
const claims = { sub: originalSession.subject, client_id: 'web', authn_epoch: 1 };
const accessToken = `${btoa('{}')}.${btoa(JSON.stringify(claims))}.signature`;
const place = '0192f3a0-6c1e-7b2a-9d4e-000000000001';
const appealId = '0192f3a0-6c1e-7b2a-9d4e-000000000002';
const cursor = 'opaque+/cursor==';
const params = new URLSearchParams({ queue: 'appeals', place, case: appealId, cursor });
const publicHref = `/en/moderation/workbench?${params}`;
const pageUrl = `https://site.test${publicHref}`;
const environment = {
  SITE_ORIGINS: 'https://site.test',
  KERNEL_ORIGIN: 'https://kernel.test',
  AUTH_ISSUER: 'https://auth.test',
  API_RESOURCE: 'https://kernel.test',
  WEBSITE_SCOPES: 'openid',
  WEBSITE_CLIENT_ID: 'web',
  WEBSITE_CLIENT_KEY: '{}',
  SESSIONS: {
    idFromName: (name: string) => name,
    get: () => ({
      credential: async () => ({
        status: 'active',
        subject: originalSession.subject,
        accessToken,
        csrfToken: originalSession.csrfToken,
      }),
    }),
  },
};
mock.module('cloudflare:workers', () => ({ env: environment }));
mock.module('@tanstack/react-start', () => ({ ...start, ...bridge }));
const { createKernelClient } = await import('@rezics/client');
const kernel = await import('../src/kernel/client');
mock.module('../src/kernel/client', () => ({
  ...kernel,
  kernelClient: () => createKernelClient(environment.KERNEL_ORIGIN, { fetch: globalThis.fetch }),
}));
mock.module('@tanstack/react-start/server', () => ({
  ...startServer,
  ...bridge,
  getRequest: () =>
    new Request(pageUrl, {
      headers: { cookie: `__Host-rezics_session=${'a'.repeat(43)}` },
    }),
}));
const window = new Window({ url: pageUrl });
const globals = {
  window,
  document: window.document,
  scrollTo: window.scrollTo.bind(window),
  location: window.location,
  Document: window.Document,
  navigator: window.navigator,
  HTMLElement: window.HTMLElement,
  HTMLButtonElement: window.HTMLButtonElement,
  HTMLFormElement: window.HTMLFormElement,
  HTMLInputElement: window.HTMLInputElement,
  HTMLTextAreaElement: window.HTMLTextAreaElement,
  DocumentFragment: window.DocumentFragment,
  ShadowRoot: window.ShadowRoot,
  Element: window.Element,
  Node: window.Node,
  MutationObserver: window.MutationObserver,
  ResizeObserver: window.ResizeObserver,
  getComputedStyle: window.getComputedStyle.bind(window),
  requestAnimationFrame: window.requestAnimationFrame.bind(window),
  cancelAnimationFrame: window.cancelAnimationFrame.bind(window),
  IS_REACT_ACT_ENVIRONMENT: true,
};
const previous = new Map(Object.keys(globals).map((key) => [key, Object.getOwnPropertyDescriptor(globalThis, key)]));
for (const [key, value] of Object.entries(globals))
  Object.defineProperty(globalThis, key, { configurable: true, writable: true, value });
test('Workbench admits the exact appeal, then retires the keyboard draft on session replacement', async () => {
  const { createRoot } = await import('react-dom/client');
  const { WorkbenchPage } = await import('../src/moderation/workbench-queue/page');
  const { createWorkbenchLoader } = await import('../src/moderation/workbench-queue/route-loader');
  const { workbenchSearch } = await import('../src/moderation/workbench-queue/scope');
  const { sessionQuery } = await import('../src/session/query');
  const { m } = await import('../src/paraglide/messages.js');
  const host = window.document.createElement('main');
  window.document.body.append(host);
  const root = createRoot(host as unknown as HTMLElement);
  const cache = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const search = workbenchSearch(Object.fromEntries(params));
  const source = { partition: 1, epoch: 1, position: '1' };
  const row = {
    id: appealId,
    source,
    appellantIdentity: { state: 'concealed' },
    targetContext: { state: 'concealed' },
    resolution: null,
    resolutionCommand: {
      operationId: 'moderation_appeal.resolve',
      method: 'POST',
      path: `/v1/moderation-appeals/${appealId}:resolve`,
    },
    decisionId: '0192f3a0-6c1e-7b2a-9d4e-000000000003',
    appellantId: 'private-author',
    statement: 'PRIVATE appeal statement',
    createdAt: '2026-10-30T01:00:00.000Z',
    decision: { statement: 'PRIVATE decision statement', target: { kind: 'post', id: 'original-post' } },
    canResolve: true,
  };
  const calls: Request[] = [];
  const originalFetch = globalThis.fetch;
  globalThis.fetch = Object.assign(
    async (requestInput: RequestInfo | URL, init?: RequestInit) => {
      calls.push(new Request(requestInput, init));
      return Response.json(
        {
          appeals: [],
          selectedAppeal: row,
          next: null,
          provenance: {
            actorId: originalSession.subject,
            session: { clientId: 'web', authnEpoch: 1 },
            source,
            sourceObservations: [{ appealId, source }],
          },
        },
        { headers: { 'rezics-session-token': 'opaque-native' } },
      );
    },
    { preconnect() {} },
  ) as typeof fetch;
  try {
    const { default: userEvent } = await import(
      Bun.resolveSync('@testing-library/user-event', dirname(Bun.resolveSync('storybook/test', import.meta.dir)))
    );
    const user = userEvent.setup({ document: window.document });
    cache.setQueryData(sessionQuery.queryKey, originalSession);
    const page = await createWorkbenchLoader()({
      context: { queryClient: cache },
      deps: search,
      location: { publicHref, state: { __TSR_key: 'visit', __TSR_index: 0 } },
      abortController: new AbortController(),
    });
    await act(async () =>
      root.render(
        createElement(
          QueryClientProvider,
          { client: cache },
          createElement(WorkbenchPage, { page, search, onSearch: () => {} }),
        ),
      ),
    );
    expect(host.textContent).toContain(row.statement);
    expect(host.textContent).toContain(row.decision.statement);
    expect(host.textContent).toContain(m.moderation_appeal_context_concealed());
    expect(host.innerHTML).not.toContain(row.appellantId);
    expect(host.innerHTML).not.toContain('opaque-native');
    const statement = host.querySelector('textarea')!;
    await act(async () => user.type(statement, 'Independent review'));
    expect(statement.value).toBe('Independent review');
    await act(async () => user.tab());
    expect(document.activeElement?.textContent).toBe(m.moderation_appeal_uphold_action());

    for (const session of [replacementSession, originalSession]) {
      await act(async () => {
        cache.setQueryData(sessionQuery.queryKey, session);
      });
      expect(host.textContent).toContain(m.moderation_workbench_denied());
      expect(host.textContent).not.toContain('PRIVATE');
      expect(host.querySelector('textarea, [data-resolution-action]') === null).toBe(true);
      expect(host.innerHTML).not.toContain(session.csrfToken);
    }

    expect(calls).toHaveLength(1);
    const request = calls[0]!;
    expect(request.method).toBe('GET');
    expect(request.headers.get('authorization')).toBe(`Bearer ${accessToken}`);
    expect(request.cache).toBe('no-store');
    const url = new URL(request.url);
    expect(url.pathname).toBe(`/v1/publication-places/${place}/appeals`);
    expect(Object.fromEntries(url.searchParams)).toEqual({
      kind: 'discussion',
      limit: '20',
      cursor,
      inspect: appealId,
    });
  } finally {
    await act(async () => root.unmount());
    cache.clear();
    mock.restore();
    globalThis.fetch = originalFetch;
    await window.happyDOM.close();
    for (const [key, descriptor] of previous) {
      if (descriptor) Object.defineProperty(globalThis, key, descriptor);
      else Reflect.deleteProperty(globalThis, key);
    }
  }
});

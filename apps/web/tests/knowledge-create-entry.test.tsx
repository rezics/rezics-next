import { afterAll, expect, mock, test } from 'bun:test';
import { act } from 'react';
import * as start from '../.storybook/react-start';
import { installPostReadingDom } from './post-reading-dom';
import type { MemoResult } from '../src/knowledge/memo';
import type { KnowledgeNavigationResult } from '../src/knowledge/navigation-read';

mock.module('@tanstack/react-start', () => start);
mock.module('@tanstack/react-start/server', () => start);
mock.module('cloudflare:workers', () => ({ env: {} }));
const dom = installPostReadingDom();
const { createRoot } = await import('react-dom/client');
const { QueryClient, QueryClientProvider } = await import('@tanstack/react-query');
const { createRootRoute, createRoute, createRouter, createMemoryHistory, RouterProvider, Outlet } =
  await import('@tanstack/react-router');
const memoRead = mock(async (): Promise<MemoResult> => ({ state: 'page', page: { items: [], next: null } }));
const privateServer = await import('../src/knowledge/private-server');
mock.module('../src/knowledge/private-server', () => ({
  ...privateServer,
  readKnowledgeMemoVisit: memoRead,
  readKnowledgeNavigationVisit: async (): Promise<KnowledgeNavigationResult> => ({
    state: 'ready',
    page: { kind: 'owned', notebooks: [], next: null },
  }),
}));
const { KnowledgeHome } = await import('../src/knowledge/memo-route');
const { setLocale } = await import('../src/paraglide/runtime.js');
const { sessionQuery } = await import('../src/session/query');
const { viewerExposureQuery } = await import('../src/kernel/viewer-exposure');
const { browserObservation } = await import('../src/reader/lifetime/index');

const scrollTo = Object.getOwnPropertyDescriptor(globalThis, 'scrollTo');
Object.defineProperty(globalThis, 'scrollTo', { configurable: true, value: dom.window.scrollTo });
afterAll(async () => {
  if (scrollTo) Object.defineProperty(globalThis, 'scrollTo', scrollTo);
  else Reflect.deleteProperty(globalThis, 'scrollTo');
  await dom.restore();
  mock.restore();
});

const viewer = '0192f3a0-6c1e-7b2a-9d4e-000000000090';
async function mount(admitted: string[]) {
  setLocale('en', { reload: false });
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const lifetime = browserObservation(client);
  const stop = lifetime.subscribe(() => {});
  function replaceSession(subject: string, csrfToken: string) {
    client.setQueryData(sessionQuery.queryKey, { state: 'signed-in', subject, csrfToken });
    const observation = lifetime.getSnapshot();
    if (observation.state !== 'signed-in') throw new Error('Expected a signed-in viewer observation');
    const exposure = viewerExposureQuery(observation.observation).queryKey;
    client.setQueryData(exposure, { state: 'ready', subject, admitted });
  }
  replaceSession(viewer, 'knowledge-csrf');

  const parent = createRootRoute({ component: Outlet });
  const home = createRoute({ getParentRoute: () => parent, path: '/knowledge', component: KnowledgeHome });
  const newDocument = createRoute({ getParentRoute: () => parent, path: '/knowledge/new' });
  const router = createRouter({
    routeTree: parent.addChildren([home, newDocument]),
    history: createMemoryHistory({ initialEntries: ['/knowledge'] }),
  });
  const host = document.createElement('div');
  document.body.append(host);
  const root = createRoot(host);
  await act(async () =>
    root.render(
      <QueryClientProvider client={client}>
        <RouterProvider router={router} />
      </QueryClientProvider>,
    ),
  );
  return {
    host,
    router,
    replaceSession,
    async dispose() {
      await act(async () => root.unmount());
      stop();
      client.clear();
      host.remove();
    },
  };
}

test.each([true, false])(
  'empty notebook-only home presents the new-document entry with admission %s',
  async (admitted) => {
    const { host, router, dispose } = await mount([
      'knowledge_notebook.owned_list',
      ...(admitted
        ? ['knowledge_notebook.create', 'knowledge_document.create', 'knowledge_document.private_read']
        : []),
    ]);
    try {
      expect(host.textContent).toContain('Your notebooks will appear here.');
      const link = host.querySelector<HTMLAnchorElement>('a[href="/knowledge/new?destination=notebook"]');
      if (admitted) {
        expect(link?.textContent).toBe('New private note');
        await act(async () => {
          link!.dispatchEvent(new dom.window.MouseEvent('click', { bubbles: true, cancelable: true }));
        });
        expect(router.state.location.pathname).toBe('/knowledge/new');
        expect(router.state.location.search).toEqual({ destination: 'notebook' });
      } else {
        expect(link).toBeNull();
      }
    } finally {
      await dispose();
    }
  },
);

test.each([viewer, '0192f3a0-6c1e-7b2a-9d4e-000000000091'])(
  'a late memo page cannot cross a new session for %s',
  async (subject) => {
    const late = Promise.withResolvers<MemoResult>();
    memoRead.mockClear();
    memoRead.mockImplementationOnce(() => late.promise);
    const { host, replaceSession, dispose } = await mount(['knowledge_memo.list']);
    try {
      expect(memoRead).toHaveBeenCalledTimes(1);
      await act(async () => replaceSession(subject, 'replacement-csrf'));
      expect(host.textContent).toContain('Your saved memos will appear here.');
      const time = '2026-12-26T17:00:00Z';
      await act(async () =>
        late.resolve({
          state: 'page',
          page: {
            items: [
              {
                memoId: crypto.randomUUID(),
                revisionId: crypto.randomUUID(),
                versionId: crypto.randomUUID(),
                createdAt: time,
                originalCapturedAt: null,
                savedAt: time,
                deletedAt: null,
                restoreUntil: null,
                excerpt: 'Previous private text',
                tags: [],
                pinned: false,
              },
            ],
            next: 'old-cursor',
          },
        }),
      );
      expect(host.textContent).not.toContain('Previous private text');
      expect(host.textContent).toContain('Your saved memos will appear here.');
      expect(host.querySelector('nav[aria-label*="Recent memos"]')).toBeNull();
    } finally {
      await dispose();
    }
  },
);

test('returning from a notebook cannot recall a private filter after the same viewer signs in again', async () => {
  const { memoReturn, firstMemos } = await import('../src/knowledge/memo-return');
  const client = new QueryClient();
  const session = { state: 'signed-in' as const, subject: viewer, csrfToken: 'first' };
  client.setQueryData(sessionQuery.queryKey, session);
  const visit = memoReturn(client, viewer, () => true);
  const { journalDay } = await import('../src/knowledge/memo-days');
  const archive = firstMemos({ tag: 'Outline', q: 'ending' });
  const scanned = { ...archive, resume: { cursor: 'after-128', examined: 128, windows: 1 } };
  const active = journalDay(journalDay(scanned, '2026-11-01'), '2025-10-16');
  try {
    visit.remember({ active, trashed: firstMemos(), list: 'active', memoId: crypto.randomUUID() });
    expect(visit.previous()?.active.beforeJournal).toEqual(archive);
    client.setQueryData(sessionQuery.queryKey, { ...session, csrfToken: 'second' });
    expect(visit.previous()).toBeUndefined();
  } finally {
    visit.forget();
    client.clear();
  }
});

test('only a bare request opens capture, including when a chapter has no Subject yet', async () => {
  const { knowledgeCreationSearch, knowledgeCreationIntent } = await import('../src/knowledge/create-intent');
  const { knowledgeExactHref } = await import('../src/knowledge/public-read');
  const id = (n: number) => '0192f3a0-6c1e-7b2a-9d4e-' + String(n).padStart(12, '0');
  const child = { notebookId: id(1), parentDocumentId: id(2), parentPlacementId: id(3), structureRevisionId: id(4) };
  const chapter = `/en/books/${id(1)}/read?view=chapter&release=${id(2)}&occurrence=${id(3)}&bodyPost=${id(4)}&bodyRevision=${id(5)}&bodySha256=${'a'.repeat(64)}`;
  const citation = knowledgeExactHref('en', id(2), id(3), { sha256: 'b'.repeat(64), publicationId: id(5) });
  const intent = (input: Record<string, unknown>) => {
    const search = knowledgeCreationSearch(input);
    return search && knowledgeCreationIntent(search);
  };
  expect(intent({})).toEqual({ kind: 'memo' });
  expect(intent({ chapter })).toEqual({ kind: 'choose', chapter });
  expect(intent({ destination: 'notebook' })?.kind).toBe('choose');
  expect(intent({ subjectId: id(6), chapter })).toEqual({ kind: 'create', subjectId: id(6), chapter });
  expect(intent({ subjectId: id(6), citation })).toEqual({ kind: 'create', subjectId: id(6), citation });
  expect(intent(child)).toEqual({ kind: 'create', child });
  expect(intent({ rootNotebookId: id(1) })).toEqual({ kind: 'create', rootNotebookId: id(1) });
  for (const bad of [
    { subjectId: '' },
    { unknown: 'memo' },
    { chapter: chapter + '#private' },
    { citation },
    { chapter, citation, subjectId: id(6) },
    { chapter, destination: 'notebook' },
    { rootNotebookId: id(1), chapter },
    { notebookId: id(1) },
    { ...child, cursor: 'lost' },
  ])
    expect(intent(bad)).toBeNull();
});

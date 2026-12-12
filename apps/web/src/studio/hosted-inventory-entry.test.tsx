import { afterAll, expect, spyOn, test } from 'bun:test';
import { act } from 'react';
import { installPostReadingDom } from '../../tests/post-reading-dom';
import type { HostedOwnedBook } from './hosted-contract';

const dom = installPostReadingDom();
const { QueryClient, QueryClientProvider } = await import('@tanstack/react-query');
const { createMemoryHistory, createRootRoute, createRoute, createRouter, Outlet, RouterProvider, useLocation } =
  await import('@tanstack/react-router');
const { setAuthoringFixtureLocale } = await import('../../tests/helpers/authoring-mount');
const { createRoot } = await import('react-dom/client');
const { waitFor, getByRole } = await import('@testing-library/dom');
const { PageVisitBinding } = await import('../subject/page-visit-binding');
const { hostedBookNative, hostedRootAppendNative } = await import('./hosted-actions');
const { HostedInventoryVisit, hostedOwnerBookHref } = await import('./hosted-inventory');
const { historicalReaderSource } = await import('../threads/historical-reader-provenance');
const admission = await import('./authoring-admission');
const drafts = await import('../threads/own-drafts/actions');
const posts = await import('./post-document-read');
const { manuscriptNative } = await import('./manuscript-actions');
afterAll(() => dom.restore());

const id = (n: number) => `00000000-0000-8000-8000-${String(n).padStart(12, '0')}`;
const viewer = { accountId: id(1), authnEpoch: 8 };
const catalogueId = id(2);
const owner: HostedOwnedBook = {
  viewer,
  scope: { kind: 'all-homes', route: 0, crossHome: 'complete' },
  item: {
    catalogueId,
    threadId: null,
    title: 'The thaw',
    documentRevisionId: id(3),
    visibility: 'draft',
    headRevisionId: id(4),
    publicationId: null,
    createdAt: '2026-11-15T00:00:00Z',
  },
};

test('My Books opens the empty original workspace and returns with no discussion inventory or Post reads', async () => {
  setAuthoringFixtureLocale('en');
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const session = { state: 'signed-in', subject: viewer.accountId, csrfToken: 'session-fixture' };
  client.setQueryData(['session'], session);
  const list = spyOn(hostedBookNative, 'listOwn')
    .mockResolvedValueOnce({
      ok: true,
      value: { viewer, scope: owner.scope, items: [], nextCursor: null },
    })
    .mockResolvedValue({
      ok: true,
      value: { viewer, scope: owner.scope, items: [owner.item], nextCursor: null },
    });
  // The editor captures the bounded owner reader when its module loads.
  const confirm = spyOn(hostedRootAppendNative, 'readOwn').mockResolvedValue({ ok: true, value: owner });
  const read = spyOn(hostedBookNative, 'readOwn').mockResolvedValue({ ok: true, value: owner });
  const structure = spyOn(hostedBookNative, 'read').mockResolvedValue({
    ok: true,
    value: {
      revision: { catalogueId, kind: 'structure', revisionId: owner.item.headRevisionId, sourceRevisionId: null },
      placements: [],
    },
  });
  const create = spyOn(manuscriptNative, 'createBook').mockResolvedValue({
    ok: true,
    value: { catalogueId, documentId: catalogueId, revisionId: id(3), sha256: 'a'.repeat(64) },
  });
  const discussions = spyOn(drafts, 'listOwnDraftPage').mockResolvedValue('denied');
  const post = spyOn(posts, 'readPostDocumentHead').mockRejectedValue(new Error('Discussion offline'));
  const grants = spyOn(admission, 'readStudioAuthoringAdmission').mockResolvedValue('denied');
  const documents = spyOn(manuscriptNative, 'listDocuments').mockResolvedValue({
    ok: true,
    value: { items: [], nextCursor: null },
  });
  const opening = spyOn(manuscriptNative, 'readDocument').mockResolvedValue({
    ok: false,
    error: { kind: 'unavailable', message: 'Opening offline' },
  });
  const { default: StudioVisit } = await import('../routes/-studio-visit');
  const rootRoute = createRootRoute({ component: Outlet });
  const studio = createRoute({
    getParentRoute: () => rootRoute,
    path: '/studio',
    component: function InstalledStudio() {
      const href = useLocation({ select: (location) => location.href });
      const selected = new URL(href, 'https://site.test').searchParams.has('catalogueId');
      return (
        <StudioVisit
          key={href}
          search={selected ? { catalogueId } : { books: '1' }}
          owner={selected ? owner : undefined}
          accountId={viewer.accountId}
          csrfToken={session.csrfToken}
          locale="en"
        />
      );
    },
  });
  const router = createRouter({
    routeTree: rootRoute.addChildren([studio]),
    history: createMemoryHistory({ initialEntries: ['/studio?books=1'] }),
  });
  const host = document.body.appendChild(document.createElement('div'));
  const root = createRoot(host);
  const previousScroll = Object.getOwnPropertyDescriptor(globalThis, 'scrollTo');
  Object.defineProperty(globalThis, 'scrollTo', { configurable: true, value: dom.window.scrollTo });
  try {
    await act(async () =>
      root.render(
        <QueryClientProvider client={client}>
          <PageVisitBinding>
            <RouterProvider router={router} />
          </PageVisitBinding>
        </QueryClientProvider>,
      ),
    );
    const start = await waitFor(() => getByRole(host, 'button', { name: 'New book' }));
    expect(host.textContent).toContain('You have no hosted books.');
    await act(async () => start.click());
    const title = getByRole(host, 'textbox', { name: 'Book title' });
    const body = await waitFor(() => getByRole(host, 'textbox', { name: 'Opening text' }));
    await act(async () => {
      Object.getOwnPropertyDescriptor(dom.window.HTMLInputElement.prototype, 'value')!.set!.call(title, 'The thaw');
      title.dispatchEvent(new dom.window.Event('input', { bubbles: true }));
      body.focus();
      const clipboardData = new dom.window.DataTransfer();
      clipboardData.setData('text/html', '<p>Snow melted.</p>');
      body.dispatchEvent(new dom.window.ClipboardEvent('paste', { bubbles: true, cancelable: true, clipboardData }));
    });
    const submit = getByRole(host, 'button', { name: 'Create private book' }) as HTMLButtonElement;
    await waitFor(() => expect(submit.disabled).toBe(false));
    await act(async () => submit.click());
    const book = await waitFor(() => getByRole(host, 'link', { name: 'Open book' }));
    expect(create).toHaveBeenCalledTimes(1);
    expect(confirm.mock.calls[0]?.[3]).toEqual(viewer);
    expect(create.mock.calls[0]?.[0]).toMatchObject({ expectedViewer: viewer, body: { title: 'The thaw' } });
    expect(create.mock.calls[0]?.[2]).toBe(session.csrfToken);
    const href = hostedOwnerBookHref(owner.item, viewer);
    expect(book.getAttribute('href')).toBe(href);
    expect(href).toBe(`/studio?catalogueId=${catalogueId}&ownerAccount=${viewer.accountId}&ownerEpoch=8`);
    read.mockClear();
    await act(async () => router.history.push(href));
    await waitFor(() => getByRole(host, 'button', { name: 'New chapter' }));
    expect(read.mock.calls.map((call) => call[3])).toEqual([viewer, viewer]);
    expect(structure.mock.calls[0]?.[0]).toEqual({
      catalogueId,
      kind: 'structure',
      revisionId: owner.item.headRevisionId,
    });
    expect(host.querySelector('.studio-workspace .studio-publication-region')).not.toBeNull();
    const back = getByRole(host, 'link', { name: 'Open hosted books' });
    await act(async () => back.click());
    const link = await waitFor(() => getByRole(host, 'link', { name: 'The thaw' }));
    expect(link.getAttribute('href')).toBe(href);
    expect(host.textContent).toContain('Private draft');
    expect(getByRole(host, 'button', { name: 'New book' })).toBeTruthy();
    expect(list).toHaveBeenCalledTimes(2);

    // An outline beyond the complete-tree bound must still offer manuscript editing and point navigation.
    structure.mockResolvedValue({ ok: false, error: { kind: 'unavailable', message: 'Use a bounded outline' } });
    await act(async () => router.history.push(href));
    await waitFor(() => getByRole(host, 'button', { name: 'New chapter' }));
    expect(getByRole(host, 'link', { name: 'Edit at outline anchors' }).getAttribute('href')).toBe(`${href}&points=1`);
    expect(documents).not.toHaveBeenCalled();
    expect(opening).not.toHaveBeenCalled();
    expect(discussions).not.toHaveBeenCalled();
    expect(post).not.toHaveBeenCalled();
    await act(async () => {
      client.setQueryData(['session'], { ...session });
    });
    expect(host.textContent).toContain('Your author session changed');
    expect(host.querySelector('a[href*="points=1"]')).toBeNull();
  } finally {
    await act(async () => root.unmount());
    host.remove();
    client.clear();
    if (previousScroll) Object.defineProperty(globalThis, 'scrollTo', previousScroll);
    else Reflect.deleteProperty(globalThis, 'scrollTo');
    for (const spy of [list, confirm, read, structure, create, discussions, post, grants, documents, opening])
      spy.mockRestore();
  }
});

test('paging a sparse owner inventory preserves creation on a transient error and retires it on epoch change', async () => {
  const client = new QueryClient();
  client.setQueryData(['session'], { state: 'signed-in', subject: viewer.accountId, csrfToken: 'session-fixture' });
  let retry = false;
  const visit = new HostedInventoryVisit(
    {
      listOwn: async (_, cursor) => {
        if (!cursor) return { ok: true, value: { viewer, scope: owner.scope, items: [], nextCursor: 'older' } };
        if (!retry) return { ok: false, error: { kind: 'unavailable', message: 'Offline' } };
        return {
          ok: true,
          value: { viewer: { ...viewer, authnEpoch: 9 }, scope: owner.scope, items: [], nextCursor: null },
        };
      },
    },
    historicalReaderSource(client),
    viewer.accountId,
  );
  try {
    expect(visit.authorViewer()).toBeUndefined();
    await visit.load();
    expect(visit.authorViewer()).toBe(viewer);
    const pending = visit.next();
    expect(visit.authorViewer()).toBe(viewer);
    await pending;
    expect(visit.authorViewer()).toBe(viewer);
    retry = true;
    await visit.load();
    expect(visit.snapshot().kind).toBe('ended');
    expect(visit.authorViewer()).toBeUndefined();
  } finally {
    visit.dispose();
    client.clear();
  }
});

import { shortenIdentifier } from '@rezics/ui/short-identifier';
import { afterAll, expect, mock, test } from 'bun:test';
import { act, StrictMode } from 'react';
import english from '../messages/en.json';
import type { KnowledgeNotebookTrashOperations } from '../src/knowledge/notebook-trash-panel';
import type { KnowledgeNotebookTrashRequest } from '../src/knowledge/notebook-trash-read';
import { installPostReadingDom } from './post-reading-dom';

mock.module('../src/paraglide/messages.js', () => ({
  m: new Proxy({}, { get: (_, key) => () => english[key as keyof typeof english] }),
}));
const dom = installPostReadingDom();
const originalScrollTo = Object.getOwnPropertyDescriptor(globalThis, 'scrollTo');
Object.defineProperty(globalThis, 'scrollTo', { configurable: true, value: dom.window.scrollTo.bind(dom.window) });
const { createRoot } = await import('react-dom/client');
const { createMemoryHistory, createRootRoute, createRoute, createRouter, Outlet, RouterProvider } =
  await import('@tanstack/react-router');
const { KnowledgeNotebookTrashPanel } = await import('../src/knowledge/notebook-trash-panel');

afterAll(async () => {
  if (originalScrollTo) Object.defineProperty(globalThis, 'scrollTo', originalScrollTo);
  else Reflect.deleteProperty(globalThis, 'scrollTo');
  await dom.restore();
  mock.restore();
});

test('opening private trash permits search, sparse paging and exact document recovery', async () => {
  const notebookId = '0192f3a0-6c1e-7b2a-9d4e-000000000010';
  const documentId = '0192f3a0-6c1e-7b2a-9d4e-000000000021';
  const href = `/knowledge/notebooks/${notebookId}/documents/${documentId}`;
  const calls: KnowledgeNotebookTrashRequest[] = [];
  let continuation = 0;
  let denied = false;
  let current = true;
  let retire: (() => void) | undefined;
  const operations: KnowledgeNotebookTrashOperations = {
    current: () => current,
    subscribeRetirement(callback) {
      retire = callback;
      return () => {
        retire = undefined;
      };
    },
    async read(request) {
      calls.push(request);
      if (denied) return { state: 'denied', status: 403 };
      if (!request.q) return { state: 'ready', page: { documents: [], next: null } };
      if (!request.cursor) return { state: 'ready', page: { documents: [], next: 'sparse-next' } };
      continuation++;
      if (continuation === 1) return { state: 'unavailable', status: 503 };
      if (continuation === 2) return { state: 'stale', status: 409 };
      return {
        state: 'ready',
        page: {
          documents: [
            {
              documentId,
              title: 'Private 100% reading note',
              trashedAt: '2026-11-30T00:00:00.000Z',
              restoreUntil: '2026-12-30T00:00:00.000Z',
            },
            {
              documentId: '0192f3a0-6c1e-7b2a-9d4e-000000000022',
              title: 'Private 100% reading note',
              trashedAt: '2026-11-30T00:00:00.000Z',
              restoreUntil: '2026-12-30T00:00:00.000Z',
            },
          ],
          next: null,
        },
      };
    },
  };
  const root = createRootRoute({ component: Outlet });
  const notebook = createRoute({
    getParentRoute: () => root,
    path: '/knowledge/notebooks/$notebookId',
    component: () => (
      <KnowledgeNotebookTrashPanel
        binding="current-private-visit"
        notebookId={notebookId}
        locale="en"
        operations={operations}
      />
    ),
  });
  const documentRoute = createRoute({
    getParentRoute: () => root,
    path: '/knowledge/notebooks/$notebookId/documents/$documentId',
    component: () => null,
  });
  const router = createRouter({
    routeTree: root.addChildren([notebook, documentRoute]),
    history: createMemoryHistory({ initialEntries: [`/knowledge/notebooks/${notebookId}`] }),
  });
  const host = document.createElement('div');
  document.body.append(host);
  const react = createRoot(host);
  const click = async (label: string) => {
    const button = [...host.querySelectorAll('button')].find((node) => node.textContent?.trim() === label);
    if (!button) throw new Error(`Missing trash control: ${label}`);
    await act(async () => button.click());
  };
  try {
    await act(async () => {
      react.render(
        <StrictMode>
          <RouterProvider router={router} />
        </StrictMode>,
      );
    });
    expect(calls).toEqual([]);
    expect(host.querySelector('input[type="search"]')).toBeNull();
    await click(english.knowledge_notebook_trash_heading);
    expect(calls).toEqual([{ q: '', cursor: null }]);

    const search = host.querySelector<HTMLInputElement>('input[type="search"]')!;
    await act(async () => {
      Object.getOwnPropertyDescriptor(dom.window.HTMLInputElement.prototype, 'value')!.set!.call(search, '  100%  ');
      search.dispatchEvent(new dom.window.Event('input', { bubbles: true }));
    });
    await click(english.search_submit);
    expect(calls.at(-1)).toEqual({ q: '100%', cursor: null });
    expect(host.textContent).toContain(english.knowledge_navigation_sparse);
    expect(host.textContent).not.toContain(english.knowledge_notebook_trash_no_matches);
    expect(document.activeElement?.textContent).toBe(english.knowledge_navigation_more);

    await click(english.knowledge_navigation_more);
    expect(calls.at(-1)).toEqual({ q: '100%', cursor: 'sparse-next' });
    expect(document.activeElement?.textContent).toBe(english.knowledge_navigation_retry);
    await act(async () => {
      Object.getOwnPropertyDescriptor(dom.window.HTMLInputElement.prototype, 'value')!.set!.call(search, 'new title');
      search.dispatchEvent(new dom.window.Event('input', { bubbles: true }));
    });
    expect(host.querySelector('bdi')?.textContent).toBe('100%');
    await click(english.knowledge_navigation_retry);
    expect(calls.at(-1)).toEqual({ q: '100%', cursor: 'sparse-next' });
    expect(document.activeElement?.textContent).toBe(english.knowledge_notebook_trash_restart);
    await click(english.knowledge_notebook_trash_restart);
    expect(calls.at(-1)).toEqual({ q: '100%', cursor: null });
    expect(search.value).toBe('new title');
    await click(english.knowledge_navigation_more);
    expect(calls.at(-1)).toEqual({ q: '100%', cursor: 'sparse-next' });
    expect(host.querySelector('a')?.getAttribute('href')).toBe(href);
    expect(host.querySelector('a bdi')?.textContent).toBe('Private 100% reading note');
    expect(host.querySelector('time[datetime="2026-12-30T00:00:00.000Z"]')).not.toBeNull();
    expect(document.activeElement).toBe(host.querySelector('a'));
    expect(host.querySelectorAll('a')).toHaveLength(2);
    for (const link of host.querySelectorAll('a')) {
      const details = document.getElementById(link.getAttribute('aria-describedby')!);
      expect(link.querySelector('code')?.textContent).toBe(
        shortenIdentifier(link.getAttribute('href')!.split('/').at(-1)!),
      );
      expect(details?.querySelectorAll('time')).toHaveLength(2);
    }

    denied = true;
    await click(english.knowledge_notebook_trash_restart);
    expect(host.querySelector('[role="alert"]')?.textContent).toBe(english.knowledge_navigation_denied);
    expect(document.activeElement?.textContent).toBe(english.knowledge_notebook_trash_heading);
    expect(host.querySelector('input, a, code')).toBeNull();
    expect(host.textContent).not.toContain('100%');
    await click(english.knowledge_notebook_trash_heading);
    denied = false;
    await click(english.knowledge_notebook_trash_heading);
    const fresh = host.querySelector<HTMLInputElement>('input[type="search"]')!;
    expect(fresh.value).toBe('');
    await act(async () => {
      Object.getOwnPropertyDescriptor(dom.window.HTMLInputElement.prototype, 'value')!.set!.call(fresh, '100%');
      fresh.dispatchEvent(new dom.window.Event('input', { bubbles: true }));
    });
    await click(english.search_submit);
    await click(english.knowledge_navigation_more);
    const original = host.querySelector('a')!;
    expect(original.getAttribute('href')).toBe(href);

    await act(async () => {
      current = false;
      const event = new dom.window.MouseEvent('auxclick', { button: 1, bubbles: true, cancelable: true });
      original.dispatchEvent(event);
      expect(event.defaultPrevented).toBe(true);
      retire?.();
    });
    expect(host.querySelector('a')).toBeNull();
    expect(host.textContent).not.toContain('Private 100% reading note');
  } finally {
    await act(async () => react.unmount());
    host.remove();
  }
});

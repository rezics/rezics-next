import { afterAll, expect, mock, test } from 'bun:test';
import { act } from 'react';
import { libraryLink } from '@rezics/library-contract';
import type { Reply, Request } from '../src/library/resources/operations';
import { installLayoutGlobals } from './support/dom-globals';
import * as start from '../.storybook/react-start';

const { Window } = await import('happy-dom');
const window = new Window({ url: 'https://rezics.com/en/library/resources' });
const restore = installLayoutGlobals(window);
const reads: { viewer: string; signal: AbortSignal; finish: (reply: Reply) => void }[] = [];
mock.module('cloudflare:workers', () => ({ env: {} }));
mock.module('@tanstack/react-start', () => start);
mock.module('@tanstack/react-start/server', () => start);
mock.module('../src/library/resources/server', () => ({
  resourceRequest: ({ data, signal }: { data: { expectedReader: string; request: Request }; signal: AbortSignal }) =>
    new Promise<Reply>((finish) => {
      if (data.request.op !== 'get') throw new Error('A direct link must not scan the directory');
      reads.push({ viewer: data.expectedReader, signal, finish });
    }),
}));
mock.module('../src/library/workspace/pins-current', () => ({
  useCurrentLibraryNavigation: () => ({ data: { pins: { state: 'closed' }, collections: [] } }),
}));
mock.module('../src/library/workspace/library-nav', () => ({ LibraryNavigation: () => null }));

const { createRoot } = await import('react-dom/client');
const { createMemoryHistory, createRootRoute, createRouter, RouterContextProvider } =
  await import('@tanstack/react-router');
const { QueryClient } = await import('@tanstack/react-query');
const { LibraryQueryProvider } = await import('./helpers/library-query');
const { sessionQuery } = await import('../src/session/query');
const { browserObservation } = await import('../src/reader/lifetime');
const { viewerExposureQuery } = await import('../src/kernel/viewer-exposure');
const { ResourcesPage } = await import('../src/library/resources/page');
const { addressOf } = await import('../src/library/resources/common');

afterAll(() => {
  window.happyDOM.abort();
  restore();
  mock.restore();
});

const id = '019aba00-0000-7000-8000-000000000001';
const target = '019aba00-0000-7000-8000-000000000002';
const resource = {
  id,
  revision: 4,
  kind: 'project' as const,
  targets: [{ id: target, kind: 'folder' as const, name: 'Web' }],
};
const ref = { scope: 'personal' as const, resourceId: id, targetId: target, revision: 4 };
const search = new URL(libraryLink(ref)).search;

test('Web keeps the entire pin and refuses malformed detail addresses without falling back to a list', () => {
  expect(addressOf(search)).toEqual({ scope: ref.scope, ref });
  expect(addressOf(search + '&revision=5')).toBeNull();
  expect(addressOf('?scope=personal&targetId=' + target)).toBeNull();
  expect(addressOf('?resourceId=' + id)).toBeNull();
  expect(addressOf('?scope=personal&resourceId=' + id + '&revision=0')).toBeNull();
});

test('a late response for the same pinned ID cannot cross accounts or reappear on return', async () => {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const viewer = browserObservation(client);
  const stop = viewer.subscribe(() => {});
  const router = createRouter({ routeTree: createRootRoute(), history: createMemoryHistory() });
  const host = document.createElement('div');
  const root = createRoot(host);
  function signIn(subject: string) {
    client.setQueryData(sessionQuery.queryKey, { state: 'signed-in', subject, csrfToken: 'csrf-' + subject });
    const snapshot = viewer.getSnapshot();
    if (snapshot.state !== 'signed-in') throw new Error('Missing reader');
    client.setQueryData(viewerExposureQuery(snapshot.observation).queryKey, {
      subject,
      admitted: ['library_resource.list', 'library_resource.get', 'library_resource.put'],
    });
  }
  const tick = () =>
    act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 0));
    });
  try {
    signIn('A');
    await act(async () =>
      root.render(
        <LibraryQueryProvider client={client}>
          <RouterContextProvider router={router}>
            <ResourcesPage search={search} />
          </RouterContextProvider>
        </LibraryQueryProvider>,
      ),
    );
    await tick();
    await act(async () => signIn('B'));
    await tick();
    expect(reads.map((read) => read.viewer)).toEqual(['A', 'B']);
    expect(reads[0]!.signal.aborted).toBe(true);
    await act(async () => reads[1]!.finish({ op: 'get', value: { ...resource, name: 'Second reader' } }));
    expect(host.textContent).toContain('Second reader');
    await act(async () => signIn('A'));
    await tick();
    await act(async () => reads[0]!.finish({ op: 'get', value: { ...resource, name: 'Retired project' } }));
    expect(host.textContent).not.toContain('Second reader');
    expect(host.textContent).not.toContain('Retired project');
    await act(async () => reads[2]!.finish({ op: 'failed', status: 403 }));
    expect(host.querySelector('a[href*="targetId"]')).toBeNull();
    expect(host.querySelector('[role="alert"]')).not.toBeNull();
  } finally {
    await act(async () => root.unmount());
    stop();
    client.clear();
  }
});

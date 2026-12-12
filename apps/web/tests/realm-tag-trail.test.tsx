import type { RealmThreadTagPage, RealmThreadTagQuery } from '@rezics/client';
import { afterAll, expect, mock, test } from 'bun:test';
import { act } from 'react';
import * as start from '../.storybook/react-start';
import { parseSearch, stringifySearch } from '../src/router-search';
import { installCatalogueCreationDom } from './support/catalogue-creation-dom';

const { window } = installCatalogueCreationDom();
const id = (n: number) => `0192f3a0-6c1e-7b2a-9d4e-${String(n).padStart(12, '0')}`;
const realm = { id: id(1), title: 'Readers', visibility: 'public' as const, boards: [], published: [], viewer: null };
const concepts = ['Notes', 'Travel', 'Translation'].map((name, i) => ({ id: id(i + 2), name, minimumTopicCount: 3 }));
const tag = concepts[0]!.id;
const directory = [undefined, 'more_tags', 'last_tags'];
const results = [undefined, 'more_notes', 'last_notes'];
const path = '/en/realms/by-address/readers';
const selected = `${path}?view=tags&tag=${tag}`;
const reads: RealmThreadTagQuery[] = [];
let failure: 'unavailable' | 'stale' | undefined;

mock.module('@tanstack/react-start', () => start);
mock.module('@tanstack/react-start/server', () => start);
mock.module('cloudflare:workers', () => ({ env: {} }));
mock.module('../src/library/follow-target-control', () => ({ FollowTargetControl: () => null }));
mock.module('../src/community/realm-community/tag-transport', () => ({
  async readRealmTags({ data }: { data: RealmThreadTagQuery }) {
    reads.push(data);
    if (failure) return { kind: failure };
    const row = directory.indexOf(data.tagCursor);
    const topic = results.indexOf(data.threadCursor);
    const choice = concepts.find((concept) => concept.id === data.tag);
    const page: RealmThreadTagPage = {
      realmId: realm.id,
      tags: [concepts[row]!],
      nextTagCursor: directory[row + 1] ?? null,
      selection: choice
        ? {
            id: choice.id,
            name: choice.name,
            discussions: [{ id: id(10 + topic), boardId: id(9), title: `Reading together ${topic + 1}` }],
            nextThreadCursor: results[topic + 1] ?? null,
          }
        : null,
    };
    return { kind: 'ready', page };
  },
}));
afterAll(() => mock.restore());

const { createRoot } = await import('react-dom/client');
const { QueryClient, QueryClientProvider } = await import('@tanstack/react-query');
const { createMemoryHistory, createRootRoute, createRoute, createRouter, RouterProvider, useLocation } =
  await import('@tanstack/react-router');
const { RealmCommunityTags } = await import('../src/community/realm-community/tags');
const { viewerExposureLifetime, viewerExposureQuery } = await import('../src/kernel/viewer-exposure');
const { sessionQuery } = await import('../src/session/query');
const { m } = await import('../src/paraglide/messages.js');

async function mount(initial = selected) {
  failure = undefined;
  reads.length = 0;
  const client = new QueryClient();
  const readers = viewerExposureLifetime(client);
  const stop = readers.subscribe(() => {});
  function admit(subject: string) {
    client.setQueryData(sessionQuery.queryKey, { state: 'signed-in', subject, csrfToken: null });
    const reader = readers.getSnapshot();
    if (reader.state !== 'signed-in') throw new Error('Missing test reader');
    const key = viewerExposureQuery(reader.observation).queryKey;
    const grant = (allowed: boolean) =>
      client.setQueryData(key, { subject, admitted: allowed ? ['realm_thread_tags'] : [] });
    grant(true);
    return grant;
  }
  const grant = admit(id(25));
  const rootRoute = createRootRoute();
  const route = createRoute({
    getParentRoute: () => rootRoute,
    path,
    component: () => <RealmCommunityTags key={useLocation().state.__TSR_key} realm={realm} />,
  });
  const router = createRouter({
    routeTree: rootRoute.addChildren([route]),
    history: createMemoryHistory({ initialEntries: [initial] }),
    parseSearch,
    stringifySearch,
    isServer: false,
  });
  await router.load();
  const host = document.createElement('main');
  document.body.append(host);
  const root = createRoot(host);
  const link = (key: string) => host.querySelector<HTMLAnchorElement>(`[data-history-return-key="${key}"]`);
  async function settle() {
    for (let i = 0; i < 20; i++) {
      await act(async () => {
        await new Promise((resolve) => setTimeout(resolve, 0));
      });
      if (host.querySelector('button, a')) return;
    }
    throw new Error('Tags did not reach a readable or recoverable window');
  }
  await act(async () => {
    root.render(
      <QueryClientProvider client={client}>
        <RouterProvider router={router} />
      </QueryClientProvider>,
    );
  });
  await settle();
  return {
    host,
    router,
    link,
    settle,
    grant,
    admit,
    async follow(key: string) {
      const opener = link(key)!;
      opener.focus();
      const count = reads.length;
      await act(async () => opener.click());
      await settle();
      expect(opener.isConnected).toBe(false);
      expect(reads.length).toBe(count + 1);
      if (!failure) {
        const target = opener.dataset.discoveryFocus;
        expect(document.activeElement).toBe(host.querySelector(`[data-discovery-heading="${target}"]`));
      }
    },
    async dispose() {
      await act(async () => root.unmount());
      router.history.destroy();
      stop();
      client.clear();
      host.remove();
    },
  };
}

test('a remounted Tags route keeps each previous window while the selected Concept leaves the directory', async () => {
  const { link, follow, router, settle, dispose } = await mount();
  try {
    await follow('tags-next');
    await follow('results-next');
    expect(link('tags-start')?.getAttribute('href')).toBe(`${selected}&threadCursor=more_notes`);
    expect(link('results-start')?.getAttribute('href')).toBe(`${selected}&tagCursor=more_tags`);
    expect(link('tags-previous')).toBeNull();
    expect(link('results-previous')).toBeNull();
    await follow('tags-next');
    await follow('results-next');
    expect(link('tags-previous')?.textContent).toBe(m.rwtagprev_tags());
    expect(link('results-previous')?.textContent).toBe(m.rwtagprev_results());
    expect(link('tags-previous')?.getAttribute('href')).toBe(
      `${selected}&tagCursor=more_tags&threadCursor=last_notes`,
    );
    await follow('tags-previous');
    expect(link('tags-previous')).toBeNull();
    const middle = `${selected}&tagCursor=more_tags&threadCursor=more_notes`;
    expect(link('results-previous')?.getAttribute('href')).toBe(middle);
    await follow('results-previous');
    expect(router.state.location.publicHref).toBe(middle);
    expect(link('results-previous')).toBeNull();
    await act(async () => router.history.back());
    await settle();
    expect(link('results-previous')?.getAttribute('href')).toBe(middle);
    await follow('tags-next');
    await follow('results-start');
    expect(link('results-previous')).toBeNull();
    expect(link('tags-previous')?.getAttribute('href')).toBe(`${selected}&tagCursor=more_tags`);
    await act(async () => router.history.back());
    await settle();
    expect(link('results-previous')).not.toBeNull();
    await follow(`tag-${concepts[2]!.id}`);
    expect(link('results-previous')).toBeNull();
    expect(link('tags-previous')?.getAttribute('href')).toBe(
      `${path}?view=tags&tag=${concepts[2]!.id}&tagCursor=more_tags`,
    );
  } finally {
    await dispose();
  }
});

test('direct and modified visits cannot manufacture a predecessor, and losing admission retires both paths', async () => {
  const { router, link, follow, grant, admit, settle, dispose } = await mount(`${selected}&tagCursor=more_tags`);
  try {
    const next = link('tags-next')!;
    const href = next.getAttribute('href')!;
    document.addEventListener('click', (event) => event.preventDefault(), { once: true });
    next.dispatchEvent(new window.MouseEvent('click', { bubbles: true, cancelable: true, ctrlKey: true }));
    expect(router.state.location.publicHref).toBe(`${selected}&tagCursor=more_tags`);
    await act(async () => {
      await router.navigate({ href });
    });
    await settle();
    expect(link('tags-previous')).toBeNull();
    await act(async () => router.history.back());
    await settle();
    await follow('tags-next');
    expect(link('tags-previous')).not.toBeNull();
    await act(async () => {
      grant(false);
      grant(true);
    });
    await settle();
    expect(link('tags-previous')).toBeNull();
    await follow('results-next');
    await follow('results-next');
    expect(link('results-previous')).not.toBeNull();
    await act(async () => {
      admit(id(26));
    });
    await settle();
    expect(link('results-start')).not.toBeNull();
    expect(link('results-previous')).toBeNull();
  } finally {
    await dispose();
  }
});

test('a failed window has no paging actions, retry uses that exact entry and expiry discards its coordinates', async () => {
  const { link, follow, host, router, settle, dispose } = await mount(`${selected}&threadCursor=more_notes`);
  try {
    failure = 'unavailable';
    await follow('results-next');
    expect(link('results-previous')).toBeNull();
    expect(host.textContent).toContain(m.realm_tags_unavailable());
    failure = undefined;
    await act(async () => host.querySelector('button')!.click());
    await settle();
    expect(link('results-previous')?.getAttribute('href')).toBe(`${selected}&threadCursor=more_notes`);
    failure = 'stale';
    await follow('tags-next');
    expect(host.textContent).toContain(m.realm_shelf_stale());
    expect(link('results-previous')).toBeNull();
    failure = undefined;
    await act(async () => router.history.back());
    await settle();
    expect(link('results-start')).not.toBeNull();
    expect(link('results-previous')).toBeNull();
  } finally {
    await dispose();
  }
});

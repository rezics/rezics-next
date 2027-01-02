import { visitedPageName } from '../src/stories/support/visited-page-name';
import type { RealmDiscussionSubjectsPage, RealmDiscussionSubjectsQuery } from '@rezics/client';
import { afterAll, expect, mock, test } from 'bun:test';
import { act } from 'react';
import * as start from '../.storybook/react-start';
import { parseSearch, stringifySearch } from '../src/router-search';
import { installCatalogueCreationDom } from './support/catalogue-creation-dom';

const { window } = installCatalogueCreationDom();
const id = (n: number) => `0192f3a0-6c1e-7b2a-9d4e-${String(n).padStart(12, '0')}`;
const realm = { id: id(1), title: 'Readers', visibility: 'public' as const, boards: [], published: [], viewer: null };
const concepts = ['Notes', 'Travel', 'Translation'].map((name, i) => ({
  id: id(i + 2),
  name,
  type: 'skos:Concept',
  minimumTopicCount: 3,
}));
const subjectId = concepts[0]!.id;
const directory = [undefined, 'more_subjects', 'last_subjects'];
const results = [undefined, 'more_notes', 'last_notes'];
const path = '/en/realms/by-address/readers';
const selected = `${path}?view=classification&type=skos%3AConcept&subject=${subjectId}`;
const combined = `${path}?view=classification&source=managed&subject=${subjectId}`;
const reads: RealmDiscussionSubjectsQuery[] = [];
let failure: 'unavailable' | 'stale' | 'denied' | undefined;

mock.module('@tanstack/react-start', () => start);
mock.module('@tanstack/react-start/server', () => start);
mock.module('cloudflare:workers', () => ({ env: {} }));
mock.module('../src/library/follow-target-control', () => ({ FollowTargetControl: () => null }));
mock.module('../src/community/realm-community/linked-subject-transport', () => ({
  async readDiscussionSubjects({ data }: { data: RealmDiscussionSubjectsQuery }) {
    reads.push(data);
    if (failure) return { kind: failure };
    const pendingDirectory = data.directoryCursor === 'await_witness';
    const pendingOpening = data.threadCursor === 'await_opening';
    const row = pendingDirectory ? 0 : directory.indexOf(data.directoryCursor);
    const topic = pendingOpening ? 0 : results.indexOf(data.threadCursor);
    const choice = concepts.find((concept) => concept.id === data.subjectId);
    const page: RealmDiscussionSubjectsPage = {
      realmId: realm.id,
      coverage: pendingDirectory || pendingOpening ? 'incomplete' : 'current',
      types: [],
      subjects: pendingDirectory ? [] : [concepts[row]!],
      nextDirectoryCursor: directory[row + 1] ?? null,
      selection: choice && !pendingOpening ? { id: choice.id, name: choice.name, type: choice.type } : null,
      discussions:
        choice && !pendingOpening
          ? [{ id: id(10 + topic), boardId: id(9), title: `Reading together ${topic + 1}` }]
          : [],
      nextThreadCursor: choice ? (results[topic + 1] ?? null) : null,
    };
    return { kind: 'ready', page, typeLabels: { 'skos:Concept': 'Concept' } };
  },
}));
afterAll(() => mock.restore());

const { createRoot } = await import('react-dom/client');
const { QueryClient, QueryClientProvider } = await import('@tanstack/react-query');
const { createMemoryHistory, createRootRoute, createRoute, createRouter, RouterProvider, useLocation } =
  await import('@tanstack/react-router');
const { RealmDiscussionSubjects } = await import('../src/community/realm-community/discussion-subjects');
const { viewerExposureQuery } = await import('../src/kernel/viewer-exposure');
const { browserObservation } = await import('../src/reader/lifetime/index');
const { sessionQuery } = await import('../src/session/query');
const { m } = await import('../src/paraglide/messages.js');

async function mount(initial = selected) {
  failure = undefined;
  reads.length = 0;
  const client = new QueryClient();
  const readers = browserObservation(client);
  const stop = readers.subscribe(() => {});
  function admit(subject: string) {
    client.setQueryData(sessionQuery.queryKey, { state: 'signed-in', subject, csrfToken: null });
    const reader = readers.getSnapshot();
    if (reader.state !== 'signed-in') throw new Error('Missing test reader');
    const key = viewerExposureQuery(reader.observation).queryKey;
    const grant = (allowed: boolean) =>
      client.setQueryData(key, {
        subject,
        admitted: allowed
          ? ['realm.discussion_subjects']
          : ['realm_discussion_classification', 'realm.discussion_classifications_set'],
      });
    grant(true);
    return grant;
  }
  const grant = admit(id(25));
  const rootRoute = createRootRoute();
  const route = createRoute({
    getParentRoute: () => rootRoute,
    path,
    component: () => <RealmDiscussionSubjects key={useLocation().state.__TSR_key} realm={realm} />,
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
  const link = (key: string) => {
    const [, group, action] = /^(directory|results)-(start|previous|next)$/.exec(key) ?? [];
    if (!group) return host.querySelector<HTMLAnchorElement>(`[data-history-return-key="${key}"]`);
    const section = host
      .querySelector(`[data-discovery-heading="${group === 'directory' ? 'classification' : 'results'}"]`)
      ?.closest('section');
    const matches = visitedPageName(action === 'start' ? 'first' : action === 'previous' ? 'previous' : 'next');
    return (
      [...(section?.querySelectorAll<HTMLAnchorElement>('nav a') ?? [])].find((link) => {
        const name = link.getAttribute('aria-label') ?? '';
        return matches(name) && (action !== 'previous' || !visitedPageName('first')(name));
      }) ?? null
    );
  };
  async function settle() {
    for (let i = 0; i < 20; i++) {
      await act(async () => {
        await new Promise((resolve) => setTimeout(resolve, 0));
      });
      if (host.querySelector('button, a') || host.textContent?.includes(m.realm_linked_unavailable())) return;
    }
    throw new Error('Linked subjects did not reach a readable or recoverable window');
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
        const target = opener.dataset.discoveryFocus ?? (key.startsWith('directory-') ? 'classification' : 'results');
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

test('empty windows advance independently while an unconfirmed selection has no name or copy action', async () => {
  const { host, link, follow, dispose } = await mount(
    `${selected}&directoryCursor=await_witness&threadCursor=await_opening`,
  );
  try {
    expect(host.textContent).toContain(m.realm_linked_incomplete());
    expect(link('combined')?.getAttribute('href')).toBe(combined);
    expect(host.textContent).not.toContain('Notes');
    expect(host.textContent).not.toContain(m.realm_link_copy());
    await follow('directory-next');
    expect(host.textContent).toContain('Travel');
    expect(host.textContent).not.toContain('Notes');
    await follow('results-next');
    expect(host.textContent).toContain('Reading together 2');
    expect(host.textContent).toContain('Notes');
    expect(host.textContent).toContain(m.realm_link_copy());
    expect(host.textContent).toContain('Travel');
  } finally {
    await dispose();
  }
});

test('a remounted Classification route keeps each previous window while the selected Concept leaves the directory', async () => {
  const { link, follow, router, settle, dispose } = await mount();
  try {
    await follow('directory-next');
    await follow('results-next');
    expect(link('directory-start')?.getAttribute('href')).toBe(`${selected}&threadCursor=more_notes`);
    expect(link('results-start')?.getAttribute('href')).toBe(`${selected}&directoryCursor=more_subjects`);
    expect(link('directory-previous')).toBeNull();
    expect(link('results-previous')).toBeNull();
    await follow('directory-next');
    await follow('results-next');
    expect(link('directory-previous')?.title).toBe(m.library_window_number({ page: 2 }));
    expect(link('results-previous')?.title).toBe(m.library_window_number({ page: 2 }));
    expect(link('directory-previous')?.getAttribute('href')).toBe(
      `${selected}&directoryCursor=more_subjects&threadCursor=last_notes`,
    );
    await follow('directory-previous');
    expect(link('directory-previous')).toBeNull();
    const middle = `${selected}&directoryCursor=more_subjects&threadCursor=more_notes`;
    expect(link('results-previous')?.getAttribute('href')).toBe(middle);
    await follow('results-previous');
    expect(router.state.location.publicHref).toBe(middle);
    expect(link('results-previous')).toBeNull();
    await act(async () => router.history.back());
    await settle();
    expect(link('results-previous')?.getAttribute('href')).toBe(middle);
    await follow('directory-next');
    await follow('results-start');
    expect(link('results-previous')).toBeNull();
    expect(link('directory-previous')?.getAttribute('href')).toBe(`${selected}&directoryCursor=more_subjects`);
    await act(async () => router.history.back());
    await settle();
    expect(link('results-previous')).not.toBeNull();
    await follow(`subject-${concepts[2]!.id}`);
    expect(link('results-previous')).toBeNull();
    expect(link('directory-previous')?.getAttribute('href')).toBe(
      `${path}?view=classification&type=skos%3AConcept&subject=${concepts[2]!.id}&directoryCursor=more_subjects`,
    );
  } finally {
    await dispose();
  }
});

test('direct and modified visits cannot manufacture a predecessor, and losing admission retires both paths', async () => {
  const { router, link, follow, grant, admit, settle, dispose } = await mount(
    `${selected}&directoryCursor=more_subjects`,
  );
  try {
    const next = link('directory-next')!;
    const href = next.getAttribute('href')!;
    document.addEventListener('click', (event) => event.preventDefault(), { once: true });
    next.dispatchEvent(new window.MouseEvent('click', { bubbles: true, cancelable: true, ctrlKey: true }));
    expect(router.state.location.publicHref).toBe(`${selected}&directoryCursor=more_subjects`);
    await act(async () => {
      await router.navigate({ href });
    });
    await settle();
    expect(link('directory-previous')).toBeNull();
    await act(async () => router.history.back());
    await settle();
    await follow('directory-next');
    expect(link('directory-previous')).not.toBeNull();
    await act(async () => {
      grant(false);
      grant(true);
    });
    await settle();
    expect(link('directory-previous')).toBeNull();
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

test('a refused directory read does not offer another reader or retry', async () => {
  const { host, follow, dispose } = await mount();
  try {
    failure = 'denied';
    await follow('results-next');
    expect(host.textContent).toContain(m.realm_linked_unavailable());
    expect(host.querySelector('a, button')).toBeNull();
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
    expect(host.textContent).toContain(m.realm_linked_unavailable());
    expect(link('combined')?.getAttribute('href')).toBe(combined);
    failure = undefined;
    await act(async () => host.querySelector('button')!.click());
    await settle();
    expect(link('results-previous')?.getAttribute('href')).toBe(`${selected}&threadCursor=more_notes`);
    failure = 'stale';
    await follow('directory-next');
    expect(host.textContent).toContain(m.realm_shelf_stale());
    expect(link('combined')?.getAttribute('href')).toBe(combined);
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

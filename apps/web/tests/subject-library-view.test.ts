import { describe, expect, mock, spyOn, test } from 'bun:test';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { createMemoryHistory, createRootRoute, createRouter, RouterProvider } from '@tanstack/react-router';
import { Window } from 'happy-dom';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { createKernelClient } from '@rezics/client';
import { visitorLibraryMarkup } from './subject-library-view.fixture';
import * as start from '../.storybook/react-start';
import { createFakeKernelFetch } from '../src/kernel/fake';
import fixtures from '../src/kernel/fixtures.json';
import { qualifiedRealm, qualifiedSubject } from '../src/kernel/fake/qualified-relations';
import { deLocalizeUrl, localizeUrl } from '../src/paraglide/runtime.js';
import { subjectHref } from '../src/subject/subject-href';
import type { SubjectLibrarySlotData } from '../src/library/subject-slot';
import type { useSession } from '../src/session/query';

// Keep the actual frame, shared Library renderer, query keys and reader responses; only substitute the Worker boundary.
mock.module('@tanstack/react-start', () => start);
mock.module('cloudflare:workers', () => ({ env: {} }));
const {
  loadViewPages,
  subjectFrame,
  SubjectFrame,
  SubjectViewPage: SubjectViewPageContent,
} = await import('../src/features/pages/subject-frame');
const { withPageVisitHost } = await import('./helpers/subject-render');
const SubjectViewPage = withPageVisitHost(SubjectViewPageContent);
const { SubjectLibraryLeaf, subjectLibraryLeafQuery } = await import('../src/features/pages/subject-library-leaf');
const queries = await import('../src/features/pages/subject-queries');
const { subjectLibraryQuery } = queries;
const { subjectPageMessages, viewTabLabels } = await import('../src/features/pages/route-support');
const { subjectTabs } = await import('../src/features/pages/views');

type Session = ReturnType<typeof useSession>;
const signedOut: Session = { state: 'signed-out', subject: null, csrfToken: null };
const viewer = { state: 'signed-in', subject: 'reader-a', csrfToken: 'session-a' } satisfies Session;
const sent: string[] = [];
const native = createFakeKernelFetch(fixtures as never);
const kernel = createKernelClient('https://kernel.invalid', {
  fetch: (async (input: RequestInfo | URL, init?: RequestInit) => {
    const request = new Request(input, init);
    sent.push(`${request.method} ${new URL(request.url).pathname}`);
    return native(request);
  }) as typeof fetch,
});
const loaded = await loadViewPages(kernel, qualifiedSubject.id, 'credits', 'en', undefined, { realm: qualifiedRealm });
if (loaded.kind !== 'page') throw new Error('Expected a successful current subject view');
const frame = subjectFrame(loaded.overview, 'en')!;
if (!frame) throw new Error('Expected the current subject frame');
const canonical = subjectHref({ id: frame.id, label: frame.title.text }, 'en').href;
const current = `${canonical}/credits?realm=${qualifiedRealm}&node=cast&cursor=cast-next`;
const untrusted = `${current}&context=private-context&authorization=Bearer+secret&grants=all#search?q=private`;
const personal: SubjectLibrarySlotData = {
  provenance: { viewer: viewer.subject, csrfToken: viewer.csrfToken, subjectId: frame.id, readId: crypto.randomUUID() },
  session: 'signed-in',
  csrfToken: viewer.csrfToken,
  entryAvailable: true,
  entry: { subjectId: frame.id, state: 'private-state', revision: 1 },
  entryStateLabel: 'Private reader state',
  publicCollections: null,
  publicCollectionsNext: null,
  collectionsLoaded: false,
  collections: null,
  labels: [],
};

function frameElement(session?: Session) {
  return createElement(SubjectFrame, {
    frame,
    locale: 'en',
    realm: qualifiedRealm,
    unlabelled: 'Unlabelled',
    tabs: subjectTabs(loaded.overview),
    tabLabels: viewTabLabels(),
    view: 'credits',
    ...(session ? { library: createElement(SubjectLibraryLeaf, { frame, locale: 'en', session }) } : {}),
  });
}

async function readerMarkup(
  session: Session | undefined,
  client: QueryClient,
  path = current,
  visitorOperations?: readonly string[],
) {
  const root = createRootRoute({
    component: () =>
      session
        ? createElement(SubjectViewPage, {
            page: loaded.page,
            subjectLabel: frame.title.text,
            currentHref: path,
            locale: 'en',
            messages: subjectPageMessages(),
            view: 'credits',
            frame: frameElement(session),
            label: 'Credits',
            renderJsonLd: false,
          })
        : frameElement(),
  });
  const router = createRouter({
    routeTree: root,
    history: createMemoryHistory({ initialEntries: [path] }),
    rewrite: {
      input: ({ url }) => deLocalizeUrl(url).href,
      output: ({ url }) => localizeUrl(url, { locale: 'en' }).href,
    },
  });
  await router.load();
  const tree = createElement(QueryClientProvider, { client }, createElement(RouterProvider, { router }));
  const html = visitorOperations !== undefined
    ? await visitorLibraryMarkup(tree, client, path, visitorOperations)
    : renderToStaticMarkup(tree);
  if (!html) throw new Error(JSON.stringify(router.state.matches.map(({ status, error }) => ({ status, error }))));
  return html;
}

describe('An ordinary non-overview subject view can use the same Library leaf for its current successful reader subject, preserving Realm and view on sign-in/return without a second Library renderer or private cache leak', () => {
  test('the current native frame supplies one shared leaf, compact navigation and the independent view heading', async () => {
    const client = new QueryClient();
    sent.length = 0;
    try {
      const initial = await readerMarkup(signedOut, client);
      expect(initial.match(/data-slot="subject-library"/g)).toHaveLength(1);
      expect(client.getQueryCache().findAll({ queryKey: ['subject-library'] })).toHaveLength(1);

      const reader = new Window().document.createElement('div');
      reader.innerHTML = await readerMarkup(signedOut, client, untrusted, ['personal_library']);
      const frame = reader.querySelector('[data-slot="subject-frame"]')!;
      const tools = frame.querySelector('details[data-slot="subject-tools"]')!;
      expect(tools.querySelector('summary')).not.toBeNull();
      expect(tools.querySelector('[data-slot="view-tabs"]')).not.toBeNull();
      const slots = reader.querySelectorAll('[data-slot="subject-library"]');
      expect(slots).toHaveLength(1);
      const slot = slots[0]!;
      expect(tools.contains(slot)).toBe(true);
      expect(reader.querySelectorAll('a[data-library-sign-in]')).toHaveLength(1);
      expect(slot.querySelector('a[data-library-sign-in]')!.getAttribute('href')).toBe(
        `/auth/sign-in?return_to=${encodeURIComponent(current)}`,
      );
      expect(slot.querySelector('form, [name="intent"]')).toBeNull();
      expect(reader.querySelector('[name="csrf_token"]')).toBeNull();
      expect(slot.innerHTML).not.toContain('private-context');
      expect(slot.innerHTML).not.toContain('Bearer');
      expect(reader.innerHTML).not.toContain('private-state');
      const heading = reader.querySelector('h1')!;
      expect(heading.textContent).toBe('Credits');
      expect(frame.contains(heading)).toBe(false);
      expect(reader.querySelector('[data-slot="subject-frame"], h1')).toBe(frame);
      expect(sent).toEqual([]);
    } finally {
      client.clear();
    }
  });

  test('unrelated router contexts retain the existing canonical fallback for the actual current subject', async () => {
    const client = new QueryClient();
    try {
      const html = await readerMarkup(signedOut, client, '/en/search?realm=borrowed&return_to=https%3A%2F%2Fevil.test', [
        'personal_library',
      ]);
      expect(html).toContain(`href="/auth/sign-in?return_to=${encodeURIComponent(canonical)}"`);
      expect(html).not.toContain('return_to=https');
    } finally {
      client.clear();
    }
  });

  test('a routed companion without a Library leaf offers navigation without starting any Library read', async () => {
    const client = new QueryClient();
    sent.length = 0;
    try {
      const html = await readerMarkup(undefined, client);
      expect(html).toContain('data-slot="subject-header"');
      expect(html).toContain('data-slot="subject-tools"');
      expect(html).toContain('data-slot="view-tabs"');
      expect(html).not.toContain('data-slot="subject-library"');
      expect(client.getQueryCache().findAll({ queryKey: ['subject-library'] })).toHaveLength(0);
      expect(sent).toEqual([]);
    } finally {
      client.clear();
    }
  });

  test('unknown, unavailable and SSR viewers show neither sign-in nor cached personal content', async () => {
    expect(typeof window).toBe('undefined');
    const client = new QueryClient();
    client.setQueryData(subjectLibraryLeafQuery(frame, 'en', viewer).queryKey, personal);
    client.setQueryData(
      subjectLibraryQuery(frame.id, 'en', false, undefined, undefined, frame.type).queryKey,
      personal,
    );
    try {
      for (const session of [
        { state: 'unknown', csrfToken: null } as const,
        { state: 'unavailable', csrfToken: null } as const,
        viewer,
      ]) {
        const html = await readerMarkup(session, client);
        expect(html).not.toMatch(/<a\b[^>]*\sdata-library-sign-in\b/);
        expect(html).not.toContain('Private reader state');
        expect(html).not.toContain('private-state');
      }
      const guest = await readerMarkup(signedOut, client);
      expect(guest).not.toMatch(/<a\b[^>]*\sdata-library-sign-in\b/);
      expect(guest).not.toContain('private-state');
      const denied = await readerMarkup(signedOut, client, untrusted, []);
      expect(denied).not.toMatch(/<a\b[^>]*\sdata-library-sign-in\b/);
      expect(denied).not.toContain('private-state');
      const admitted = await readerMarkup(signedOut, client, current, ['personal_library']);
      expect(admitted).toMatch(/<a\b[^>]*\sdata-library-sign-in\b/);
      expect(admitted).not.toContain('private-state');
    } finally {
      client.clear();
    }
  });

  test('one current-frame query shares the existing invalidation prefix and isolates viewers, credentials and subjects', () => {
    const query = subjectLibraryLeafQuery(frame, 'en', viewer);
    const base = subjectLibraryQuery(frame.id, 'en', false, undefined, undefined, frame.type);
    expect(query.queryKey.slice(0, -1)).toEqual(base.queryKey);
    expect(query.select(personal)).toBe(personal);
    for (const session of [
      { ...viewer, subject: 'reader-b', csrfToken: 'session-b' },
      { ...viewer, subject: null },
      signedOut,
    ]) {
      const other = subjectLibraryLeafQuery(frame, 'en', session);
      expect(other.queryKey).not.toEqual(query.queryKey);
      expect(other.select(personal).session).toBe('unavailable');
    }
    for (const csrfToken of [null, 'new-session-a']) {
      const read = subjectLibraryLeafQuery(frame, 'en', { ...viewer, csrfToken });
      // The server can inspect cache partitioning, but cannot initiate a personal read.
      expect(read.enabled).toBe(false);
      expect(read.queryKey).not.toEqual(query.queryKey);
      const fresh = {
        ...personal,
        csrfToken,
        provenance: { ...personal.provenance!, csrfToken, readId: crypto.randomUUID() },
      };
      expect(read.select(fresh)).toBe(fresh);
    }
    const mounted = { lifetime: 'credits', admitted: true, isCurrent: () => true };
    const active = subjectLibraryLeafQuery(frame, 'en', viewer, mounted);
    const { provenance: _missing, ...unproven } = personal;
    expect(active.select(personal)).toBe(personal);
    expect(active.select(unproven).session).toBe('unavailable');
    const denied = subjectLibraryLeafQuery(frame, 'en', viewer, { ...mounted, admitted: false });
    expect(denied.select(personal).entry).toBeNull();
    const retired = subjectLibraryLeafQuery(frame, 'en', viewer, { ...mounted, isCurrent: () => false });
    expect(retired.select(personal).entry).toBeNull();
    const replacement = subjectLibraryLeafQuery(frame, 'en', viewer, { ...mounted, lifetime: 'other-visit' });
    expect(replacement.queryKey).not.toEqual(active.queryKey);
    const otherSubject = { ...frame, id: '0192f3a0-6c1e-7b2a-9d4e-1a2b3c4d5e99' };
    expect(subjectLibraryLeafQuery(otherSubject, 'en', viewer).select(personal).entry).toBeNull();
    expect(query.select({ ...personal, session: 'unavailable' }).session).toBe('unavailable');
    expect(query.select({ ...personal, session: 'signed-out' }).session).toBe('unavailable');
    expect(query.select({ ...personal, entryAvailable: false, entry: null }).entryAvailable).toBe(false);
    const client = new QueryClient();
    try {
      client.setQueryData(query.queryKey, personal);
      expect(client.getQueryData(subjectLibraryLeafQuery(otherSubject, 'en', viewer).queryKey)).toBeUndefined();
      expect(
        client.getQueryData(subjectLibraryLeafQuery(frame, 'en', { ...viewer, csrfToken: 'new' }).queryKey),
      ).toBeUndefined();
    } finally {
      client.clear();
    }
  });

  test('concurrent reads deduplicate and a response from another session never enters the viewer cache', async () => {
    let reads = 0;
    // Return the first reader's response to both requests, leaving admission and cache ownership intact.
    const source = spyOn(queries, 'subjectLibraryQuery').mockImplementation((...args) => ({
      ...subjectLibraryQuery(...args),
      queryFn: async () => {
        reads++;
        return personal;
      },
    }));
    const client = new QueryClient();
    try {
      const mounted = { lifetime: 'credits', admitted: true, isCurrent: () => true };
      const owner = subjectLibraryLeafQuery(frame, 'en', viewer, mounted);
      const result = await Promise.all([client.fetchQuery(owner), client.fetchQuery(owner)]);
      expect(result).toEqual([personal, personal]);
      expect(reads).toBe(1);
      const changed = subjectLibraryLeafQuery(
        frame,
        'en',
        { state: 'signed-in', subject: 'reader-b', csrfToken: 'session-b' },
        mounted,
      );
      expect((await client.fetchQuery(changed)).session).toBe('unavailable');
      expect(client.getQueryData(changed.queryKey)?.entry).toBeNull();
      expect(JSON.stringify(client.getQueryData(changed.queryKey))).not.toContain('private-state');
      expect(subjectLibraryLeafQuery(frame, 'en', signedOut).enabled).toBe(false);
      expect((await client.fetchQuery(subjectLibraryLeafQuery(frame, 'en', signedOut))).session).toBe('unavailable');
      expect(reads).toBe(2);
    } finally {
      source.mockRestore();
      client.clear();
    }
  });
});

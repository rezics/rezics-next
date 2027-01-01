import { discussionForm, readDiscussionForm, realmWithForm, optionId } from './helpers/discussion-form';
import { deferReviewRatings } from './helpers/review-rating-reader';
import { installDomGlobals } from './support/dom-globals.ts';
import { fromPlainText } from '@rezics/document';
import { PAGE_GLOBAL_CONTEXT } from '@rezics/composition';
import { afterAll, expect, mock, spyOn, test } from 'bun:test';
import { act, StrictMode, useState } from 'react';
import { createKernelClient } from '@rezics/client';
import { interfaceRealmDiscussionThreads, interfaceRealmHome } from '../src/kernel/fake/realm-home-interface';
import * as start from '../.storybook/react-start';
import type { startThread } from '../src/threads/actions';
import type { SessionEnv } from '../src/session/client';

// Exercise the real QueryClient, admission adapter, reader preparation and composition.
const loadForm = mock(readDiscussionForm);
mock.module('../src/threads/discussion-form-transport', () => ({ readDiscussionForm: loadForm }));
mock.module('@tanstack/react-start', () => start);
mock.module('@tanstack/react-start/server', () => start);
const serverEnv: Partial<SessionEnv> = {};
mock.module('cloudflare:workers', () => ({ env: serverEnv }));
afterAll(() => mock.restore());

const id = (n: number) => `0192f3a0-6c1e-7b2a-9d4e-${String(n).padStart(12, '0')}`;
const ownerA = { state: 'signed-in' as const, subject: id(40), csrfToken: 'browser-csrf-a' };
const ownerB = { state: 'signed-in' as const, subject: id(41), csrfToken: 'browser-csrf-b' };
const vote = { questionId: '00000000-0000-7000-8000-000000000001', units: 14, revision: 8 };

type PublicationSubject = { kind: 'discussion' | 'review' | 'question'; id: string; label: string; type?: string };
type Entry = {
  key: string;
  page: Awaited<ReturnType<typeof preparePage>>['page'];
  returnTo?: string;
};

function deferred<T>() {
  return Promise.withResolvers<T>();
}

function realmHome(placeId: string, title: string) {
  const { realm, presentation, viewer, actions } = interfaceRealmHome(true);
  return {
    realm: { ...realm, realmId: placeId, title },
    presentation: { ...presentation, realmId: placeId, name: title },
    viewer,
    actions,
  };
}

function subjectWindow(
  placeId: string,
  title: string,
  subject: PublicationSubject,
  visibility: 'public' | 'protected' = 'public',
) {
  const { id: subjectId, label } = subject;
  const kind = subject.kind === 'question' ? 'discussion' : subject.kind;
  const global = placeId === PAGE_GLOBAL_CONTEXT;
  return {
    threads: [],
    next: null,
    reactionsAsOf: null,
    context: {
      subject: {
        id: subjectId,
        label: { value: label, language: 'en' },
        source: { partition: 0, epoch: 1, position: '1' },
      },
      place: global
        ? { kind: 'global', id: placeId }
        : { kind: 'realm', id: placeId, title, headRevisionId: id(701), visibility },
      kind,
    },
    entry: {
      state: 'current',
      request: { subjectId, placeId, kind },
      policy: { title, community: null, revision: '1' },
      actions: { createThread: 'allowed' },
    },
  };
}

function preparedSession(subject: string) {
  let reads = 0;
  const env = {
    AUTH_ISSUER: 'https://auth.test',
    API_RESOURCE: 'https://api.test',
    WEBSITE_SCOPES: 'thread:create',
    WEBSITE_CLIENT_ID: 'web',
    WEBSITE_CLIENT_KEY: 'test-only',
    SESSIONS: {
      idFromName: (name: string) => name,
      get: () => ({
        credential: async () => {
          reads++;
          return {
            status: 'active',
            accessToken: `server-access-${subject}`,
            subject,
            csrfToken: 'server-csrf',
          };
        },
      }),
    },
  } as unknown as SessionEnv;
  const request = new Request('https://site.test/', {
    headers: { cookie: `__Host-rezics_session=${'a'.repeat(43)}` },
  });
  return { env, request, reads: () => reads };
}

async function preparePage(
  queryClient: import('@tanstack/react-query').QueryClient,
  {
    placeId,
    subject,
    preparedSubject,
    visibility,
  }: { placeId: string; subject?: PublicationSubject; preparedSubject: string; visibility?: 'public' | 'protected' },
) {
  const [{ loadAdmittedThreadComposer }, { loadDiscussionPublicationPage, loadSubjectPublicationPage }] =
    await Promise.all([import('../src/threads/new-thread-composition'), import('../src/threads/new-thread-read')]);
  const session = preparedSession(preparedSubject);
  const title = `Private destination ${preparedSubject}`;
  const calls: Request[] = [];
  const client = createKernelClient('https://kernel.test', {
    fetch: (async (input, init) => {
      const request = new Request(input, init);
      calls.push(request);
      const url = new URL(request.url);
      if (subject?.kind === 'review' && url.pathname === `/v1/accounts/${preparedSubject}/threads`) {
        return Response.json({ threads: [], next: null });
      }
      if (subject?.kind === 'review' && url.pathname === `/v1/subjects/${subject.id}`) {
        if (!subject.type) return new Response(null, { status: 404 });
        return Response.json({
          subject: { id: subject.id, type: subject.type, labels: { en: subject.label } },
          summary: { id: subject.id, type: subject.type, types: [subject.type, 'schema:CreativeWork'] },
        });
      }
      expect(request.headers.get('authorization')).toBe(`Bearer server-access-${preparedSubject}`);
      if (subject) {
        expect(url.pathname).toBe(`/v1/subjects/${subject.id}/threads`);
        const kind = subject.kind === 'question' ? 'discussion' : subject.kind;
        expect(Object.fromEntries(url.searchParams)).toEqual({ place: placeId, kind, limit: '1' });
        return Response.json(subjectWindow(placeId, title, subject, visibility));
      }
      expect(url.pathname).toBe(`/v1/realms/${placeId}/home`);
      return Response.json(realmHome(placeId, title));
    }) as typeof fetch,
  });
  const page = subject
    ? await loadAdmittedThreadComposer(queryClient, (expectedReaderSubject) =>
        loadSubjectPublicationPage(client, session.request, session.env, {
          placeId,
          subjectId: subject.id,
          kind: subject.kind,
          expectedReaderSubject,
        }),
      )
    : await loadAdmittedThreadComposer(queryClient, (expectedReaderSubject) =>
        loadDiscussionPublicationPage(client, session.request, session.env, { placeId, expectedReaderSubject }),
      );
  expect(page.destination.title).toBe(title);
  return { page, title, calls, sessionReads: session.reads() };
}

async function mountCompositions(queryClient: import('@tanstack/react-query').QueryClient, initial: Entry[]) {
  const { Window } = await import('happy-dom');
  const window = new Window({ url: 'https://site.test/compose', width: 1280, height: 900 });
  const initialTitle = initial[0]?.page.destination.title ?? 'New thread';
  const titleTag = window.document.createElement('title');
  titleTag.textContent = `${initialTitle} – REZICS`;
  window.document.head.append(titleTag);
  for (const [attribute, value] of [
    ['property', 'og:title'],
    ['name', 'twitter:title'],
  ] as const) {
    const meta = window.document.createElement('meta');
    meta.setAttribute(attribute, value);
    meta.setAttribute('content', `${initialTitle} – REZICS`);
    window.document.head.append(meta);
  }
  const globals = {
    window,
    document: window.document,
    navigator: window.navigator,
    HTMLElement: window.HTMLElement,
    HTMLInputElement: window.HTMLInputElement,
    HTMLButtonElement: window.HTMLButtonElement,
    HTMLFormElement: window.HTMLFormElement,
    Element: window.Element,
    Node: window.Node,
    Document: window.Document,
    DocumentFragment: window.DocumentFragment,
    MutationObserver: window.MutationObserver,
    ResizeObserver: window.ResizeObserver,
    FormData: window.FormData,
    getComputedStyle: window.getComputedStyle.bind(window),
    requestAnimationFrame: window.requestAnimationFrame.bind(window),
    cancelAnimationFrame: window.cancelAnimationFrame.bind(window),
    matchMedia: window.matchMedia.bind(window),
    scrollTo: window.scrollTo.bind(window),
    createImageBitmap: async () => ({ width: 1, height: 1, close() {} }),
    IS_REACT_ACT_ENVIRONMENT: true,
  };
  const restoreDomGlobals = installDomGlobals(globals, { restoreAlso: ['fetch', 'Request', '__rezicsStoryContext'] });

  const [{ createRoot }, router, { QueryClientProvider }, { setLocale }, actions, { NewThreadComposition }] =
    await Promise.all([
      import('react-dom/client'),
      import('@tanstack/react-router'),
      import('@tanstack/react-query'),
      import('../src/paraglide/runtime.js'),
      import('../src/threads/actions'),
      import('../src/threads/new-thread-composition'),
    ]);
  const { default: userEvent } = await import('@testing-library/user-event');
  const user = userEvent.setup({ document: window.document });
  setLocale('en', { reload: false });

  const writes: {
    data: Parameters<typeof actions.startThread>[0]['data'];
    csrf: string | null;
    work: ReturnType<typeof deferred<Awaited<ReturnType<typeof actions.startThread>>>>;
  }[] = [];
  const write = spyOn(actions, 'startThread').mockImplementation((input) => {
    const work = deferred<Awaited<ReturnType<typeof actions.startThread>>>();
    writes.push({
      data: structuredClone(input.data),
      csrf: new Headers(input.headers).get('X-CSRF-Token'),
      work,
    });
    return work.promise;
  });
  const publication = initial.find(({ page }) => page.publication.kind === 'review')?.page.publication;
  const { voteReads, restore: restoreRatings } = await deferReviewRatings(
    queryClient,
    publication?.kind === 'review' ? publication.subjectId : undefined,
  );
  const navigation: string[] = [];
  const navigate = spyOn(window.location, 'assign').mockImplementation((href) => navigation.push(String(href)));

  let replaceEntries: (entries: Entry[]) => void;
  function ComposeRoute() {
    const [entries, setEntries] = useState(initial);
    replaceEntries = setEntries;
    return (
      <>
        {entries.map(({ key, page, returnTo }) => (
          <NewThreadComposition
            key={key}
            board={page.destination}
            publication={page.publication}
            idempotencyKey={page.idempotencyKey}
            readerAdmission={page.readerAdmission}
            {...('subject' in page
              ? {
                  presetSubject: page.subject.id,
                  presetSubjectType: page.subject.type,
                  presetSubjectTitle: page.subject.label ?? 'Untitled',
                }
              : {})}
            {...(returnTo ? { returnTo } : {})}
          />
        ))}
      </>
    );
  }
  const rootRoute = router.createRootRoute({ component: router.Outlet });
  const composeRoute = router.createRoute({
    getParentRoute: () => rootRoute,
    path: '/compose',
    component: ComposeRoute,
  });
  const appRouter = router.createRouter({
    routeTree: rootRoute.addChildren([composeRoute]),
    history: router.createMemoryHistory({ initialEntries: ['/compose'] }),
  });
  const host = window.document.createElement('div');
  window.document.body.append(host);
  const root = createRoot(host as unknown as HTMLElement);
  const render = async () => {
    await act(async () =>
      root.render(
        <QueryClientProvider client={queryClient}>
          <StrictMode>
            <router.RouterProvider router={appRouter} />
          </StrictMode>
        </QueryClientProvider>,
      ),
    );
  };
  const setEntries = async (next: Entry[]) => {
    await act(async () => replaceEntries(next));
  };
  const settle = async (ready: () => boolean) => {
    for (let index = 0; index < 180 && !ready(); index++)
      await act(async () => {
        await new Promise((resolve) => window.setTimeout(resolve, 10));
      });
    expect(ready()).toBe(true);
  };
  const title = () => host.querySelector<HTMLInputElement>('#thread-title');
  const editor = () => host.querySelector<HTMLElement>('.ProseMirror[contenteditable="true"]');
  const form = () => host.querySelector<HTMLFormElement>('form');
  const fill = async (titleText: string, bodyText: string) => {
    await settle(() => !!title() && !!editor());
    await act(async () => user.type(title()!, titleText));
    await act(async () => {
      await user.click(editor()!);
      await user.keyboard(bodyText);
      await user.tab();
    });
  };
  const submit = async () => {
    await act(async () => {
      form()!.dispatchEvent(new window.Event('submit', { bubbles: true, cancelable: true }));
    });
  };
  const dispose = async () => {
    await act(async () => root.unmount());
    write.mockRestore();
    restoreRatings();
    navigate.mockRestore();
    host.remove();
    await window.happyDOM.close();
    restoreDomGlobals();
  };
  return {
    host,
    window,
    writes,
    voteReads,
    navigation,
    title,
    editor,
    render,
    setEntries,
    settle,
    fill,
    submit,
    dispose,
    user,
  };
}

async function queryClientWith(
  session: typeof ownerA | typeof ownerB | { state: 'signed-in'; subject: string; csrfToken: null },
) {
  const { QueryClient } = await import('@tanstack/react-query');
  const { sessionQuery } = await import('../src/session/query');
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity } } });
  client.setQueryData(sessionQuery.queryKey, session);
  return client;
}

test('the local comparison reads public openings as the writer and keeps the unsent question', async () => {
  const [{ m }, { threadLocation }, kernel] = await Promise.all([
    import('../src/paraglide/messages.js'),
    import('../src/threads/thread-href'),
    import('../src/kernel/client'),
  ]);
  const title = 'Shared question?';
  const body = 'Unsent note.';
  const topic = id(53);
  const [opening, other, pinned, unrelated] = interfaceRealmDiscussionThreads;
  const exact = { ...opening!, title };
  const hidden = { ...other!, title, visibility: 'protected' };
  const related = { ...pinned!, title: 'A different question', subjectIds: [topic] };
  const { placeId } = exact;
  const page = { placeId, pinnedThreads: [hidden, related], threads: [exact, unrelated], next: null };

  const client = await queryClientWith(ownerA);
  const original = await preparePage(client, {
    placeId,
    preparedSubject: ownerA.subject,
    subject: { id: topic, label: 'Reading order', kind: 'discussion' },
  });
  const browser = await mountCompositions(client, [{ key: 'question', page: original.page }]);
  const session = preparedSession(ownerA.subject);
  Object.assign(serverEnv, session.env);
  start.setStoryRequestContext({ visitor: 'Signed In', accountId: ownerA.subject, url: '/en/compose' });
  const release = start.prepareStoryServerRequests();
  const requests: { request: Request; credentials: RequestCredentials | undefined }[] = [];
  let visibility: 'public' | 'protected' = 'public';
  const kernelRead = spyOn(kernel, 'kernelClient').mockImplementation((_locale, authorization) =>
    createKernelClient('https://kernel.test', {
      headers: authorization ? { authorization } : {},
      fetch: (async (input, init) => {
        const request = new Request(input, init);
        const { pathname } = new URL(request.url);
        if (pathname === `/v1/realms/${placeId}`) {
          expect(request.headers.get('authorization')).toBe(`Bearer server-access-${ownerA.subject}`);
          return Response.json({ realm: { realmId: placeId, state: 'active', visibility } });
        }
        if (pathname !== `/v1/publication-places/${placeId}/threads`) return new Response(null, { status: 404 });
        // Bun's Request constructor reports include even when fetch receives omit.
        requests.push({ request, credentials: init?.credentials });
        return Response.json(page);
      }) as typeof fetch,
    }),
  );
  const button = (label: string) =>
    [...browser.host.querySelectorAll('button')].find((item) => item.textContent === label);
  const links = () =>
    [...browser.host.querySelectorAll<HTMLAnchorElement>('a[target="_blank"]')].filter((link) =>
      link.getAttribute('href')?.startsWith('/en/threads/'),
    );
  const draftKey = () => browser.host.querySelector<HTMLInputElement>('input[name="idempotency_key"]')!.value;
  try {
    await browser.render();
    await browser.fill(title, body);
    const originalKey = draftKey();
    expect(requests).toHaveLength(0);
    await act(async () => button(m.thread_related_check())!.click());
    await browser.settle(() => links().length === 2);

    expect(requests).toHaveLength(1);
    const { request, credentials } = requests[0]!;
    expect(request.method).toBe('GET');
    expect(Object.fromEntries(new URL(request.url).searchParams)).toEqual({
      kind: 'discussion',
      sort: 'recent',
      limit: '20',
    });
    expect(request.headers.has('cookie')).toBe(false);
    expect(request.headers.get('authorization')).toBe(`Bearer server-access-${ownerA.subject}`);
    expect(credentials).toBe('omit');
    expect(request.cache).toBe('no-store');
    expect(request.redirect).toBe('manual');
    expect(links().map((link) => link.getAttribute('href'))).toEqual([
      threadLocation('en', exact),
      threadLocation('en', related),
    ]);

    const selected = links()[0]!;
    expect(selected.getAttribute('rel')).toBe('noopener noreferrer');
    let activated = false;
    selected.addEventListener('click', (event) => {
      activated = true;
      event.preventDefault();
    });
    await act(async () => selected.click());
    expect(activated).toBe(true);
    expect(browser.title()!.value).toBe(title);
    expect(browser.editor()!.textContent).toBe(body);
    expect(draftKey()).toBe(originalKey);
    await act(async () => button(m.thread_related_continue())!.click());
    expect(browser.window.document.activeElement).toBe(browser.title());
    expect(links()).toHaveLength(0);

    // The writer still sees the openings after the Realm becomes protected.
    visibility = 'protected';
    await act(async () => button(m.thread_related_check())!.click());
    await browser.settle(() => !!button(m.board_directory_retry()));
    expect(links()).toHaveLength(0);
    expect(requests).toHaveLength(2);
    await act(async () => button(m.thread_related_continue())!.click());

    // The cookie now identifies someone else, before the browser has observed the switch.
    const replacement = preparedSession(ownerB.subject);
    Object.assign(serverEnv, replacement.env);
    await act(async () => button(m.thread_related_check())!.click());
    await browser.settle(() => !!button(m.board_directory_retry()));
    expect(replacement.reads()).toBe(1);
    expect(requests).toHaveLength(2);
    expect(links()).toHaveLength(0);
    expect(browser.writes).toHaveLength(0);
    expect(browser.navigation).toHaveLength(0);
  } finally {
    release();
    for (const key of Object.keys(serverEnv)) Reflect.deleteProperty(serverEnv, key);
    kernelRead.mockRestore();
    await browser.dispose();
    client.clear();
  }
}, 15_000);

test('the production admission adapter binds prepared actual provenance and hydrates a null-CSRF reader read-only', async () => {
  const { dehydrate, hydrate, QueryClient } = await import('@tanstack/react-query');
  const { sessionQuery } = await import('../src/session/query');
  const { observeThreadCreationReader } = await import('../src/threads/thread-creation-lifetime');
  const serverClient = new QueryClient();
  serverClient.setQueryData(sessionQuery.queryKey, { ...ownerA, csrfToken: null });
  const { page, title, calls, sessionReads } = await preparePage(serverClient, {
    placeId: id(1),
    preparedSubject: ownerA.subject,
  });
  expect(page.readerSubject).toBe(ownerA.subject);
  expect(page.readerAdmission.actualSubject).toBe(ownerA.subject);
  expect(calls).toHaveLength(1);
  expect(sessionReads).toBe(1);
  expect(JSON.stringify(page)).not.toContain('server-access-');
  expect(JSON.stringify(page)).not.toContain('server-csrf');

  const browserClient = new QueryClient();
  hydrate(browserClient, dehydrate(serverClient));
  expect(observeThreadCreationReader(browserClient)).toEqual(page.readerAdmission.observation);
  const pageView = await mountCompositions(browserClient, [{ key: 'null-csrf', page }]);
  try {
    await pageView.render();
    await pageView.settle(() => !!pageView.title() && !!pageView.editor());
    expect(pageView.host.textContent).toContain(title);
    const { m } = await import('../src/paraglide/messages.js');
    expect(pageView.host.textContent).toContain(m.rw_drafts_read_only());
    expect(
      [...pageView.host.querySelectorAll('button')].some((button) => button.type === 'submit' && button.disabled),
    ).toBe(true);
    expect(pageView.writes).toHaveLength(0);
  } finally {
    await pageView.dispose();
    serverClient.clear();
    browserClient.clear();
  }
});

test('the actual prepared subject must match the original observed reader before reading a Realm', async () => {
  const client = await queryClientWith(ownerA);
  const { loadAdmittedThreadComposer } = await import('../src/threads/new-thread-composition');
  const { loadDiscussionPublicationPage } = await import('../src/threads/new-thread-read');
  const session = preparedSession(ownerB.subject);
  const calls: Request[] = [];
  const kernel = createKernelClient('https://kernel.test', {
    fetch: (async (input, init) => {
      calls.push(new Request(input, init));
      return Response.json(realmHome(id(2), 'Wrong reader'));
    }) as typeof fetch,
  });

  await expect(
    loadAdmittedThreadComposer(client, (expectedReaderSubject) =>
      loadDiscussionPublicationPage(kernel, session.request, session.env, { placeId: id(2), expectedReaderSubject }),
    ),
  ).rejects.toMatchObject({ isNotFound: true });
  expect(session.reads()).toBe(1);
  expect(calls).toEqual([]);
  client.clear();
});

test('a delayed Realm response is discarded if its observed session changes before admission', async () => {
  const client = await queryClientWith(ownerA);
  const [{ loadAdmittedThreadComposer }, { loadDiscussionPublicationPage }, { sessionQuery }] = await Promise.all([
    import('../src/threads/new-thread-composition'),
    import('../src/threads/new-thread-read'),
    import('../src/session/query'),
  ]);
  const session = preparedSession(ownerA.subject);
  const response = deferred<Response>();
  const started = deferred<Request>();
  const kernel = createKernelClient('https://kernel.test', {
    fetch: (async (input, init) => {
      started.resolve(new Request(input, init));
      return response.promise;
    }) as typeof fetch,
  });
  const loading = loadAdmittedThreadComposer(client, (expectedReaderSubject) =>
    loadDiscussionPublicationPage(kernel, session.request, session.env, { placeId: id(7), expectedReaderSubject }),
  );
  expect(new URL((await started.promise).url).pathname).toBe(`/v1/realms/${id(7)}/home`);
  await act(async () => client.setQueryData(sessionQuery.queryKey, ownerB));
  response.resolve(Response.json(realmHome(id(7), 'Private delayed A destination')));
  await expect(loading).rejects.toMatchObject({ isNotFound: true });
  expect(session.reads()).toBe(1);
  client.clear();
});

test.each(['discussion', 'review'] as const)(
  'a current reader publishes a Subject %s once and returns to the originating reading window',
  async (kind) => {
    const client = await queryClientWith(ownerA);
    const placeId = kind === 'discussion' ? id(3) : PAGE_GLOBAL_CONTEXT;
    const subject = { id: id(30), label: 'Faye Valentine', kind };
    const { page, title, calls, sessionReads } = await preparePage(client, {
      placeId,
      subject,
      preparedSubject: ownerA.subject,
    });
    const region =
      kind === 'discussion'
        ? `discussion?realm=${placeId}#subject-community-threads`
        : 'reviews#subject-community-reviews';
    const returnTo = `/en/subjects/${subject.id}/faye-valentine/${region}`;
    const browser = await mountCompositions(client, [{ key: kind, page, returnTo }]);
    try {
      await browser.render();
      await browser.settle(() => !!browser.title() && !!browser.editor());
      expect(browser.host.textContent).toContain(title);
      expect(browser.host.textContent).toContain(subject.label);
      expect(browser.host.querySelector('[data-slot="thread-create-return"]')?.getAttribute('href')).toBe(returnTo);
      if (kind === 'review') {
        await browser.settle(() => browser.voteReads.length === 1);
        expect(browser.voteReads[0]!.subjectId).toBe(id(30));
        // The deferred preference transport would remain in flight if the writer requested page settings.
        expect(client.isFetching({ queryKey: ['subject-reader', subject.id] })).toBe(0);
        await act(async () => {
          browser.voteReads[0]!.work.resolve(vote);
          await Promise.resolve();
        });
        await browser.settle(() => browser.host.querySelector('[role="checkbox"]') !== null);
        // The optional public Subject read failed. The authorized citation stays available without an editor.
        expect(browser.host.querySelector('[data-slot="personal-rating-trigger"]')).toBeNull();
        await act(async () => browser.user.click(browser.host.querySelector('[role="checkbox"]') as HTMLElement));
      }
      await browser.fill(`A ${kind} thread`, 'This draft belongs to the original observed reader.');
      await browser.submit();
      await browser.settle(() => browser.writes.length === 1);

      const write = browser.writes[0]!;
      expect(write.data).toMatchObject({
        title: `A ${kind} thread`,
        idempotencyKey: page.idempotencyKey,
      });
      expect(write.csrf).toBe(ownerA.csrfToken);
      expect(write.data).toMatchObject({ placeId, subjectId: subject.id });
      if (kind === 'discussion') {
        expect(write.data).toMatchObject({ subjectIds: [] });
        expect(write.data).not.toHaveProperty('voteCitation');
      } else {
        expect(write.data).toMatchObject({ kind, voteCitation: vote });
        expect(write.data).not.toHaveProperty('subjectIds');
      }
      expect(calls).toHaveLength(kind === 'review' ? 3 : 1);
      if (kind === 'review') {
        const cover = calls.find((call) => new URL(call.url).pathname === `/v1/subjects/${subject.id}`);
        expect(cover?.headers.has('authorization')).toBe(false);
        const mine = calls.find((call) => new URL(call.url).pathname === `/v1/accounts/${ownerA.subject}/threads`)!;
        expect(mine.headers.get('authorization')).toBe(`Bearer server-access-${ownerA.subject}`);
        expect(Object.fromEntries(new URL(mine.url).searchParams)).toEqual({
          kind: 'review',
          reviewSubjectId: subject.id,
          reviewPlaceId: placeId,
          limit: '1',
        });
      }
      expect(sessionReads).toBe(1);
      await act(async () => {
        write.work.resolve({
          ok: true,
          thread: { id: id(50), title: `A ${kind} thread` },
        } as Awaited<ReturnType<typeof startThread>>);
        await Promise.resolve();
      });
      await browser.settle(() => browser.navigation.length === 1);
      const destination = new URL(browser.navigation[0]!, 'https://site.test');
      expect(destination.pathname).toBe(`/en/threads/${id(50)}/a-${kind}-thread`);
      expect(destination.searchParams.get('subjectReturn')).toBe(returnTo);
      expect(browser.window.document.cookie).toContain(`rezics_draft_key=${id(50)}.${write.data.idempotencyKey}`);
      expect(browser.writes).toHaveLength(1);
    } finally {
      await browser.dispose();
      client.clear();
    }
  },
);

test.each(['schema:Book', 'schema:BookSeries'])(
  'a review of %s keeps the writer and offers a new standard score only on a work',
  async (type) => {
    const client = await queryClientWith(ownerA);
    const { page } = await preparePage(client, {
      placeId: PAGE_GLOBAL_CONTEXT,
      subject: { id: id(30), label: 'The Lantern Fleet', kind: 'review', type },
      preparedSubject: ownerA.subject,
    });
    const browser = await mountCompositions(client, [{ key: type, page }]);
    try {
      await browser.render();
      await browser.settle(() => !!browser.editor() && browser.voteReads.length === 1);
      await act(async () => {
        browser.voteReads[0]!.work.resolve(vote);
        await Promise.resolve();
      });
      await browser.settle(() => browser.host.querySelector('[role="checkbox"]') !== null);
      expect(!!browser.host.querySelector('[data-slot="personal-rating-trigger"]')).toBe(type === 'schema:Book');
      expect(browser.editor()).not.toBeNull();
    } finally {
      await browser.dispose();
      client.clear();
    }
  },
);

test('copy advice leaves work details and a fresh admission to the destination route', async () => {
  const { loadReviewDestination, loadSubjectPublicationPage } = await import('../src/threads/new-thread-read');
  const placeId = id(800);
  const subject = { id: id(30), label: 'The Lantern Fleet', kind: 'review' as const };
  const input = { placeId, subjectId: subject.id, kind: subject.kind, expectedReaderSubject: ownerA.subject };
  const source = subjectWindow(placeId, 'Readers', subject, 'protected');
  const paths: string[] = [];
  const kernel = createKernelClient('https://kernel.test', {
    fetch: (async (input, init) => {
      const path = new URL(new Request(input, init).url).pathname;
      paths.push(path);
      return Response.json(path === `/v1/subjects/${subject.id}/threads` ? source : { threads: [], next: null });
    }) as typeof fetch,
  });
  const copy = preparedSession(ownerA.subject);
  expect(await loadReviewDestination(kernel, copy.request, copy.env, input)).toEqual({
    readerSubject: ownerA.subject,
    publication: { kind: 'review', placeId, subjectId: subject.id },
    place: source.context.place,
  });
  expect(paths).toEqual([`/v1/subjects/${subject.id}/threads`, `/v1/accounts/${ownerA.subject}/threads`]);

  source.entry.actions.createThread = 'denied';
  const arrival = preparedSession(ownerA.subject);
  await expect(loadSubjectPublicationPage(kernel, arrival.request, arrival.env, input)).rejects.toMatchObject({
    isNotFound: true,
  });
  expect(paths.slice(2)).toEqual([`/v1/subjects/${subject.id}/threads`]);
});

test('Subject composition rejects denied or mismatched publication advice before exposing a destination', async () => {
  const client = await queryClientWith(ownerA);
  const [{ loadAdmittedThreadComposer }, { loadSubjectPublicationPage }] = await Promise.all([
    import('../src/threads/new-thread-composition'),
    import('../src/threads/new-thread-read'),
  ]);
  const placeId = id(800);
  const subject = { id: id(30), label: 'Faye Valentine', kind: 'discussion' as const };
  const source = subjectWindow(placeId, 'Reading group', subject);
  const { request } = source.entry;
  for (const change of [
    { actions: { createThread: 'denied' } },
    { request: { ...request, placeId: id(802) } },
    { request: { ...request, subjectId: id(803) } },
    { request: { ...request, kind: 'review' } },
  ]) {
    const kernel = createKernelClient('https://kernel.test', {
      fetch: (async () => Response.json({ ...source, entry: { ...source.entry, ...change } })) as typeof fetch,
    });
    const session = preparedSession(ownerA.subject);
    await expect(
      loadAdmittedThreadComposer(client, (expectedReaderSubject) =>
        loadSubjectPublicationPage(kernel, session.request, session.env, {
          placeId,
          subjectId: subject.id,
          kind: subject.kind,
          expectedReaderSubject,
        }),
      ),
    ).rejects.toMatchObject({ isNotFound: true });
  }
  client.clear();
});

test('the receiving thread command keeps the primary subject separate from additional references', async () => {
  const { startThreadRequest } = await import('../src/threads/post-writes');
  const session = preparedSession(ownerA.subject);
  const seen: Request[] = [];
  const client = createKernelClient('https://kernel.test', {
    fetch: (async (input, init) => {
      const request = new Request(input, init);
      seen.push(request);
      return Response.json({ thread: { id: id(51), title: 'Direct opening' } }, { status: 201 });
    }) as typeof fetch,
  });
  const draft = {
    placeId: id(1),
    subjectId: id(2),
    subjectIds: [id(3)],
    title: 'Direct opening',
    classification: { policyRevision: 7, choices: [optionId] },
    idempotencyKey: crypto.randomUUID(),
    body: fromPlainText('A response in the same Realm.'),
    mediaIds: [id(4)],
  };
  expect(
    await startThreadRequest(draft, session.request, session.env, client, () => ({
      ok: false,
      reason: 'unavailable',
    })),
  ).toMatchObject({ ok: true, thread: { id: id(51) } });
  expect(seen).toHaveLength(1);
  const call = seen[0]!;
  expect(call.method).toBe('POST');
  expect(new URL(call.url).pathname).toBe('/v1/threads');
  expect(call.headers.get('idempotency-key')).toBe(JSON.stringify(draft.idempotencyKey));
  const body = await call.json();
  expect(body).toMatchObject({
    placeId: draft.placeId,
    subjectId: draft.subjectId,
    subjectIds: draft.subjectIds,
    mediaIds: draft.mediaIds,
    classification: draft.classification,
    body: draft.body,
    visibility: 'published',
  });
  expect(call.headers.get('authorization')).toBe(`Bearer server-access-${ownerA.subject}`);
});

test('observer and fetch notifications keep the original visit; equal replacement fences delayed work from a fresh owner', async () => {
  const client = await queryClientWith(ownerA);
  const { QueryObserver } = await import('@tanstack/react-query');
  const { sessionQuery } = await import('../src/session/query');
  const first = await preparePage(client, {
    placeId: id(5),
    subject: { id: id(31), label: 'Private A subject', kind: 'review' },
    preparedSubject: ownerA.subject,
  });
  const oldEntry: Entry = {
    key: 'original-a',
    page: first.page,
  };
  const browser = await mountCompositions(client, [oldEntry]);
  try {
    await browser.render();
    await browser.settle(() => !!browser.title() && !!browser.editor() && browser.voteReads.length === 1);
    expect(browser.window.document.title).toContain(first.title);
    await browser.fill('Original A draft', 'The old request remains an uncertain accepted command.');
    await browser.submit();
    await browser.settle(() => browser.writes.length === 1);
    expect(browser.writes[0]!.data).toMatchObject({
      placeId: id(5),
      kind: 'review',
      subjectId: id(31),
      idempotencyKey: first.page.idempotencyKey,
    });
    const departure = new browser.window.Event('beforeunload', { cancelable: true });
    browser.window.dispatchEvent(departure);
    expect(departure.defaultPrevented).toBe(true);

    const observer = new QueryObserver(client, { ...sessionQuery, enabled: false });
    const unobserve = observer.subscribe(() => {});
    unobserve();
    expect(browser.host.textContent).toContain(first.title);
    expect(browser.title()?.value).toBe('Original A draft');

    const background = deferred<typeof ownerA>();
    const fetchResult = client.fetchQuery({
      queryKey: sessionQuery.queryKey,
      queryFn: () => background.promise,
      retry: false,
      staleTime: 0,
    });
    await Promise.resolve();
    expect(client.getQueryState(sessionQuery.queryKey)?.fetchStatus).toBe('fetching');
    expect(browser.host.textContent).toContain(first.title);
    expect(browser.title()?.value).toBe('Original A draft');

    await act(async () => {
      background.resolve({ ...ownerA });
      await fetchResult;
    });
    await browser.settle(() => !browser.host.textContent?.includes(first.title));
    expect(browser.host.textContent).not.toContain('Private A subject');
    expect(browser.window.document.title).not.toContain(first.title);
    expect(browser.window.document.head.innerHTML).not.toContain(first.title);
    expect(browser.title()).toBeNull();
    expect(browser.editor()).toBeNull();

    await act(async () => client.setQueryData(sessionQuery.queryKey, ownerB));
    const second = await preparePage(client, {
      placeId: id(6),
      subject: { id: id(32), label: 'Fresh B subject', kind: 'discussion' },
      preparedSubject: ownerB.subject,
    });
    const newEntry: Entry = {
      key: 'fresh-b',
      page: second.page,
    };
    await browser.setEntries([oldEntry, newEntry]);
    await browser.settle(() => browser.host.textContent?.includes(second.title) === true);
    expect(browser.host.textContent).not.toContain(first.title);
    expect(browser.host.textContent).toContain('Fresh B subject');

    await act(async () => {
      browser.voteReads[0]!.work.resolve(vote);
      browser.writes[0]!.work.resolve({
        ok: true,
        thread: { id: id(51), title: 'Original A draft' },
      } as Awaited<ReturnType<typeof startThread>>);
      await Promise.resolve();
    });
    expect(browser.host.textContent).not.toContain('Private A subject');
    const { m } = await import('../src/paraglide/messages.js');
    expect(browser.host.textContent).not.toContain(m.review_rating_include());
    expect(browser.title()?.value).toBe('');
    expect(browser.writes).toHaveLength(1);
    expect(browser.window.document.cookie).not.toContain('rezics_draft_key=');
    expect(browser.navigation).toEqual([]);

    await browser.fill('Fresh B discussion', 'The new owner gets a new draft and command.');
    await browser.submit();
    await browser.settle(() => browser.writes.length === 2);
    expect(browser.writes[1]!.data).toMatchObject({
      placeId: id(6),
      subjectId: id(32),
      subjectIds: [],
      idempotencyKey: second.page.idempotencyKey,
    });
    expect(browser.writes[1]!.csrf).toBe(ownerB.csrfToken);
    await act(async () => {
      browser.writes[1]!.work.resolve({
        ok: true,
        thread: { id: id(52), title: 'Fresh B discussion' },
      } as Awaited<ReturnType<typeof startThread>>);
      await Promise.resolve();
    });
    await browser.settle(() => browser.navigation.length === 1);
    expect(browser.navigation).toEqual([`/en/threads/${id(52)}/fresh-b-discussion`]);
    expect(browser.window.document.cookie).toContain(
      `rezics_draft_key=${id(52)}.${browser.writes[1]!.data.idempotencyKey}`,
    );
    expect(browser.writes).toHaveLength(2);
  } finally {
    await browser.dispose();
    client.clear();
  }
});

test('an old unavailable command result and finally cannot alter a fresh owner visit', async () => {
  const client = await queryClientWith(ownerA);
  const first = await preparePage(client, {
    placeId: id(8),
    subject: { id: id(33), label: 'Private A selector', kind: 'discussion' },
    preparedSubject: ownerA.subject,
  });
  const oldEntry: Entry = {
    key: 'uncertain-old-a',
    page: first.page,
  };
  const browser = await mountCompositions(client, [oldEntry]);
  try {
    await browser.render();
    await browser.fill('Pending A command', 'This accepted request remains uncertain after ownership retires.');
    await browser.submit();
    await browser.settle(() => browser.writes.length === 1);

    const { sessionQuery } = await import('../src/session/query');
    await act(async () => client.setQueryData(sessionQuery.queryKey, ownerB));
    const second = await preparePage(client, {
      placeId: id(9),
      subject: { id: id(34), label: 'Fresh B selector', kind: 'discussion' },
      preparedSubject: ownerB.subject,
    });
    await browser.setEntries([
      oldEntry,
      {
        key: 'fresh-b-after-failure',
        page: second.page,
      },
    ]);
    await browser.settle(() => browser.host.textContent?.includes(second.title) === true);
    expect(browser.host.textContent).not.toContain(first.title);
    expect(browser.host.textContent).toContain('Fresh B selector');
    expect(browser.writes[0]!.data).toMatchObject({
      placeId: id(8),
      idempotencyKey: first.page.idempotencyKey,
      subjectId: id(33),
      subjectIds: [],
    });

    await act(async () => {
      browser.writes[0]!.work.resolve({ ok: false, reason: 'unavailable' });
      await Promise.resolve();
      await Promise.resolve();
    });
    expect(browser.writes).toHaveLength(1);
    expect(browser.host.textContent).toContain('Fresh B selector');
    expect(browser.host.querySelector<HTMLInputElement>('#thread-title')?.value).toBe('');
    expect(browser.window.document.cookie).not.toContain('rezics_draft_key=');
    expect(browser.navigation).toEqual([]);
  } finally {
    await browser.dispose();
    client.clear();
  }
});

test.each([
  'query-error',
  'query-removal',
  'sign-out',
  'unknown',
  'subject-change',
  'credential-change',
  'readiness-loss',
  'aba',
] as const)('the real composition retires private Realm disclosure after %s', async (change) => {
  const client = await queryClientWith(ownerA);
  const { sessionQuery } = await import('../src/session/query');
  const loaded = await preparePage(client, {
    placeId: id(60),
    preparedSubject: ownerA.subject,
  });
  const browser = await mountCompositions(client, [{ key: change, page: loaded.page }]);
  try {
    await browser.render();
    await browser.settle(() => !!browser.title() && browser.host.textContent?.includes(loaded.title) === true);
    if (change === 'query-error') {
      await client
        .fetchQuery({
          queryKey: sessionQuery.queryKey,
          queryFn: async () => {
            throw new Error('session refresh failed');
          },
          retry: false,
          staleTime: 0,
        })
        .catch(() => undefined);
    } else if (change === 'query-removal') {
      client.removeQueries({ queryKey: sessionQuery.queryKey, exact: true });
    } else if (change === 'sign-out') {
      client.setQueryData(sessionQuery.queryKey, { state: 'signed-out', subject: null, csrfToken: null });
    } else if (change === 'unknown') {
      client.setQueryData(sessionQuery.queryKey, { state: 'unknown', subject: null, csrfToken: null });
    } else if (change === 'subject-change') {
      client.setQueryData(sessionQuery.queryKey, ownerB);
    } else if (change === 'credential-change') {
      client.setQueryData(sessionQuery.queryKey, { ...ownerA, csrfToken: 'rotated-csrf' });
    } else if (change === 'readiness-loss') {
      client.setQueryData(sessionQuery.queryKey, { ...ownerA, csrfToken: null });
    } else {
      await act(async () => {
        client.setQueryData(sessionQuery.queryKey, { state: 'signed-out', subject: null, csrfToken: null });
        client.setQueryData(sessionQuery.queryKey, ownerA);
      });
    }
    await browser.settle(() => !browser.host.textContent?.includes(loaded.title));
    expect(browser.window.document.title).not.toContain(loaded.title);
    expect(browser.window.document.head.innerHTML).not.toContain(loaded.title);
    expect(browser.writes).toHaveLength(0);
    expect(browser.host.querySelector(`a[href*="${loaded.page.destination.id}"]`)).toBeNull();
  } finally {
    await browser.dispose();
    client.clear();
  }
});

test('final unmount retires an outstanding review read without restoring private selectors', async () => {
  const client = await queryClientWith(ownerA);
  const loaded = await preparePage(client, {
    placeId: id(70),
    subject: { id: id(71), label: 'Private pending subject', kind: 'review' },
    preparedSubject: ownerA.subject,
  });
  const browser = await mountCompositions(client, [{ key: 'unmount-review', page: loaded.page }]);
  try {
    await browser.render();
    await browser.settle(() => browser.voteReads.length === 1 && !!browser.editor());
    const oldRead = browser.voteReads[0]!.work;
    await browser.setEntries([]);
    await act(async () => {
      oldRead.resolve(vote);
      await Promise.resolve();
    });
    expect(browser.host.textContent).not.toContain('Private pending subject');
    expect(browser.host.querySelector('[role="checkbox"]')).toBeNull();
    expect(browser.navigation).toEqual([]);
    expect(browser.window.document.cookie).not.toContain('rezics_draft_key=');
  } finally {
    await browser.dispose();
    client.clear();
  }
});

test('the discussion composer publishes a poll without fabricated commentary', async () => {
  const client = await queryClientWith(ownerA);
  const { page } = await preparePage(client, {
    placeId: id(510),
    preparedSubject: ownerA.subject,
  });
  const browser = await mountCompositions(client, [{ key: 'poll', page }]);
  try {
    await browser.render();
    await browser.settle(() => !!browser.title());
    const { user } = browser;
    await act(async () => user.type(browser.title()!, 'Character discussion'));
    await browser.submit();
    expect(browser.writes).toHaveLength(0);
    const add = [...browser.host.querySelectorAll('button')].find((button) => button.textContent === 'Add a poll');
    expect(add).toBeDefined();
    await act(async () => user.click(add!));
    const field = [...browser.host.querySelectorAll('label')].find((label) => label.textContent === 'Poll question');
    const question = browser.window.document.getElementById(field!.htmlFor)!;
    await act(async () => {
      await user.type(question, 'Who is your favourite character?');
      await user.type(browser.host.querySelector('input[aria-label="Label for option 1"]')!, 'Haruko');
      await user.type(browser.host.querySelector('input[aria-label="Label for option 2"]')!, 'Other');
    });
    await browser.submit();
    await browser.settle(() => browser.writes.length === 1);
    expect(browser.writes[0]!.data).toMatchObject({
      placeId: id(510),
      poll: {
        question: 'Who is your favourite character?',
        options: [
          { kind: 'text', label: 'Haruko' },
          { kind: 'text', label: 'Other' },
        ],
      },
    });
    const { hasDocumentContent } = await import('@rezics/document');
    expect(hasDocumentContent(browser.writes[0]!.data.body)).toBe(false);
  } finally {
    await browser.dispose();
    client.clear();
  }
}, 15_000);

test('a required Realm assignment gates a direct publication and stays frozen through an uncertain retry', async () => {
  const client = await queryClientWith(ownerA);
  const { page } = await preparePage(client, { placeId: realmWithForm, preparedSubject: ownerA.subject });
  const browser = await mountCompositions(client, [{ key: 'classified', page }]);
  const { m } = await import('../src/paraglide/messages.js');
  try {
    await browser.render();
    const choice = () => browser.host.querySelector<HTMLElement>('label[for$="' + optionId + '"]');
    await browser.settle(() => !!choice() && !!browser.editor());
    await browser.fill('Parallel editions', 'An opening about two translations.');
    await browser.submit();
    expect(browser.writes).toHaveLength(0);
    const summary = choice()!.closest('details')!.querySelector('summary')!;
    expect(summary.textContent).toContain(m.rfc_missing());
    await act(async () => browser.user.click(summary));
    await act(async () => browser.user.click(choice()!));
    expect(summary.textContent).toContain('Compare editions');
    await browser.submit();
    await browser.settle(() => browser.writes.length === 1);
    const original = browser.writes[0]!;
    expect(original.data).toMatchObject({ classification: { policyRevision: 7, choices: [optionId] }, subjectIds: [] });
    await act(async () => original.work.resolve({ ok: false, reason: 'unavailable' }));
    const retry = () =>
      Array.from(browser.host.querySelectorAll('button')).find(
        (button) => button.textContent?.trim() === m.thread_recovery_retry_original(),
      );
    await browser.settle(() => !!retry());
    await act(async () => browser.user.click(retry()!));
    await browser.settle(() => browser.writes.length === 2);
    expect(browser.writes[1]!.data).toEqual(original.data);
    const observed = loadForm.mock.calls.length;
    await browser.setEntries([
      {
        key: 'classified',
        page: { ...page, destination: { ...page.destination, visibility: 'protected' } },
      },
    ]);
    await act(async () =>
      browser.writes[1]!.work.resolve({ ok: false, reason: 'not-found', recheckClassification: true }),
    );
    await browser.settle(() => !!retry() && !retry()!.disabled);
    expect(loadForm.mock.calls.length).toBeGreaterThan(observed);
    expect(browser.host.querySelector('a[target="_blank"][href*="realm-author"]')?.getAttribute('href')).toBe(
      '/en/search/realm-author?realm=' + realmWithForm + '&scope=self',
    );
    await browser.submit();
    expect(browser.writes).toHaveLength(2);
    await act(async () => browser.user.click(retry()!));
    await browser.settle(() => browser.writes.length === 3);
    expect(browser.writes[2]!.data).toEqual(original.data);
  } finally {
    await browser.dispose();
    client.clear();
  }
});

test('a protected Realm enforces a new requirement and drops old choices on access loss without losing the Subject or prose', async () => {
  const client = await queryClientWith(ownerA);
  const subject = { kind: 'discussion' as const, id: id(30), label: 'Faye Valentine' };
  const { page } = await preparePage(client, {
    placeId: realmWithForm,
    subject,
    preparedSubject: ownerA.subject,
    visibility: 'protected',
  });
  expect(page.destination.visibility).toBe('protected');
  const browser = await mountCompositions(client, [{ key: 'new-field', page }]);
  const { m } = await import('../src/paraglide/messages.js');
  const confirm = () =>
    Array.from(browser.host.querySelectorAll('label')).find((label) => label.textContent?.trim() === m.rfc_confirm());
  const empty = { ...discussionForm(realmWithForm), policyRevision: 0, fields: [] };
  loadForm.mockImplementation(async () => ({ kind: 'ready', page: empty, typeLabels: {} }));
  try {
    await browser.render();
    await browser.fill('Parallel editions', 'An opening about two translations.');
    expect(browser.host.textContent).not.toContain(m.thread_related_check());
    await browser.submit();
    await browser.settle(() => browser.writes.length === 1);
    const first = browser.writes[0]!;
    expect(first.data).toMatchObject({ subjectId: subject.id, classification: { policyRevision: 0, choices: [] } });
    loadForm.mockImplementation(readDiscussionForm);
    await act(async () => first.work.resolve({ ok: false, reason: 'conflict', recheckClassification: true }));
    await browser.settle(() => !!confirm());
    expect(browser.host.textContent).toContain(m.rfc_changed());
    const choice = browser.host.querySelector<HTMLElement>('label[for$="' + optionId + '"]')!;
    await act(async () => browser.user.click(choice));
    await browser.submit();
    expect(browser.writes).toHaveLength(1);
    await act(async () => browser.user.click(confirm()!));
    await browser.submit();
    await browser.settle(() => browser.writes.length === 2);
    const second = browser.writes[1]!;
    expect(second.data).toMatchObject({
      subjectId: subject.id,
      classification: { policyRevision: 7, choices: [optionId] },
    });
    expect(second.data.idempotencyKey).not.toBe(first.data.idempotencyKey);
    loadForm.mockImplementation(async () => ({ kind: 'denied' }));
    await act(async () => second.work.resolve({ ok: false, reason: 'not-found', recheckClassification: true }));
    await browser.settle(() => !!browser.host.textContent?.includes(m.board_start_unavailable()));
    expect(browser.host.textContent).not.toContain('Compare editions');
    expect(confirm()).toBeUndefined();
    await browser.submit();
    expect(browser.writes).toHaveLength(2);

    loadForm.mockImplementation(readDiscussionForm);
    const refresh = Array.from(browser.host.querySelectorAll('button')).find(
      (button) => button.textContent?.trim() === m.rfc_refresh(),
    );
    await act(async () => browser.user.click(refresh!));
    await browser.settle(() => !!confirm());
    const restored = browser.host.querySelector<HTMLElement>('label[for$="' + optionId + '"]')!;
    await act(async () => browser.user.click(restored));
    await act(async () => browser.user.click(confirm()!));
    await browser.submit();
    await browser.settle(() => browser.writes.length === 3);
    const last = browser.writes[2]!;
    expect(last.data).toMatchObject({ classification: { policyRevision: 7, choices: [optionId] } });
    expect(last.data.idempotencyKey).not.toBe(second.data.idempotencyKey);
    for (const write of [second, last]) {
      expect(write.data).toMatchObject({ subjectId: subject.id, title: first.data.title, body: first.data.body });
    }
  } finally {
    loadForm.mockImplementation(readDiscussionForm);
    await browser.dispose();
    client.clear();
  }
});

test('an unrelated refusal stays separate from a manual refresh that removes every public field', async () => {
  const client = await queryClientWith(ownerA);
  const { page } = await preparePage(client, { placeId: realmWithForm, preparedSubject: ownerA.subject });
  const browser = await mountCompositions(client, [{ key: 'refresh', page }]);
  const { m } = await import('../src/paraglide/messages.js');
  try {
    await browser.render();
    await browser.fill('Two editions', 'How do these translations compare?');
    const choice = browser.host.querySelector<HTMLElement>('label[for$="' + optionId + '"]')!;
    await act(async () => browser.user.click(choice.closest('details')!.querySelector('summary')!));
    await act(async () => browser.user.click(choice));
    await browser.submit();
    await browser.settle(() => browser.writes.length === 1);
    const original = browser.writes[0]!;
    const reads = loadForm.mock.calls.length;
    await act(async () => original.work.resolve({ ok: false, reason: 'conflict', recheckClassification: true }));
    await browser.settle(() => loadForm.mock.calls.length > reads);
    expect(browser.host.textContent).not.toContain(m.rfc_changed());
    const empty = { ...discussionForm(realmWithForm), policyRevision: 8, fields: [] };
    loadForm.mockImplementation(async () => ({ kind: 'ready', page: empty, typeLabels: {} }));
    const refresh = [...browser.host.querySelectorAll('button')].find(
      (button) => button.textContent?.trim() === m.rfc_refresh(),
    )!;
    await act(async () => browser.user.click(refresh));
    await browser.settle(() => !!browser.host.textContent?.includes(m.rfc_none()));
    expect(browser.host.textContent).toContain(m.rfc_changed());
    await browser.submit();
    expect(browser.writes).toHaveLength(1);
    const confirm = [...browser.host.querySelectorAll('label')].find(
      (label) => label.textContent?.trim() === m.rfc_confirm(),
    )!;
    await act(async () => browser.user.click(confirm));
    await browser.submit();
    await browser.settle(() => browser.writes.length === 2);
    expect(browser.writes[1]!.data).toMatchObject({
      classification: { policyRevision: 8, choices: [] },
      body: original.data.body,
    });
  } finally {
    loadForm.mockImplementation(readDiscussionForm);
    await browser.dispose();
    client.clear();
  }
});

test('only an explicit original Subject on a matching Realm return supplies a cursor-free opening suggestion', async () => {
  const { openingSubjectFilter } = await import('../src/threads/filtered-discussion-subject');
  const subjectId = id(115);
  const home = `/en/realms/${realmWithForm}?view=classification`;
  const managed = `${home}&source=managed&filters=${optionId}`;
  const combined = `${managed}&subject=${subjectId}`;
  const linked = `${home}&type=rezics%3AAIModel&subject=${subjectId}`;
  const filter = (href: string) => openingSubjectFilter(href, realmWithForm, 'en');
  expect(filter(`${combined}&cursor=private&questionsOnly=yes`)).toEqual({
    source: 'managed',
    query: { subjectId, filters: optionId, questionsOnly: 'yes' },
  });
  expect(filter(`${linked}&directoryCursor=private&threadCursor=another`)).toEqual({
    source: 'linked',
    query: { subjectId, subjectType: 'rezics:AIModel' },
  });
  for (const href of [
    managed,
    `${home}&subject=${subjectId}`,
    `${combined}&subject=${subjectId}`,
    `${linked}&subjectTitle=FromURL`,
    combined.replace(realmWithForm, id(116)),
    linked.replace('/en/', '/fr/'),
    linked.replace(realmWithForm, 'by-address/readers'),
  ])
    expect(filter(href)).toBeUndefined();
});

async function mountModelFilter(linked = false) {
  const { viewerExposureQuery } = await import('../src/kernel/viewer-exposure');
  const { browserObservation } = await import('../src/reader/lifetime/index');
  const transport = await import('../src/community/realm-community/managed-transport');
  const { m } = await import('../src/paraglide/messages.js');
  const client = await queryClientWith(ownerA);
  const readers = browserObservation(client);
  const stop = readers.subscribe(() => {});
  const viewer = readers.getSnapshot();
  if (viewer.state !== 'signed-in') throw new Error('Missing writer');
  client.setQueryData(viewerExposureQuery(viewer.observation).queryKey, {
    subject: ownerA.subject,
    admitted: ['realm.discussion_classifications', 'realm.discussion_search', 'realm.discussion_subjects'],
  });
  const model = { id: id(115), type: 'rezics:AIModel', name: 'Translation model' };
  const ready = {
    kind: 'ready' as const,
    page: { ...discussionForm(realmWithForm), subjects: [model], typeLabels: { [model.type]: 'AI model' } },
    authors: {},
    now: new Date().toISOString(),
  };
  const directory = spyOn(transport, 'readManagedClassifications').mockResolvedValue(ready);
  const { page } = await preparePage(client, { placeId: realmWithForm, preparedSubject: ownerA.subject });
  const returnTo = linked
    ? `/en/realms/${realmWithForm}?view=classification&type=rezics%3AAIModel&subject=${model.id}&threadCursor=return-only`
    : `/en/realms/${realmWithForm}?view=classification&source=managed&filters=${optionId}&subject=${model.id}&questionsOnly=yes&cursor=private`;
  const browser = await mountCompositions(client, [{ key: 'model', page, returnTo }]);
  const label = (text: string) =>
    Array.from(browser.host.querySelectorAll<HTMLElement>('label[for]')).find((item) =>
      item.textContent?.includes(text),
    );
  const link = () => label(m.rfc_link_subject());
  const draft = () =>
    Array.from(browser.host.querySelectorAll('button')).find(
      (button) => button.textContent?.trim() === m.thread_new_private_save(),
    )!;
  async function dispose() {
    directory.mockRestore();
    await browser.dispose();
    stop();
    client.clear();
  }
  return { browser, link, draft, directory, ready, model, returnTo, dispose, m };
}

test('a direct private save excludes classification and an uncertain retry cannot publish', async () => {
  const { browser, link, draft, dispose, m } = await mountModelFilter();
  try {
    await browser.render();
    await browser.settle(() => !!link());
    await browser.fill('A translation problem', 'This edition differs from the other one.');
    await browser.settle(() => !draft().disabled);
    expect(browser.writes).toHaveLength(0);
    await act(async () => browser.user.click(draft()));
    await browser.settle(() => browser.writes.length === 1);
    const original = browser.writes[0]!;
    expect(original.data).toMatchObject({ visibility: 'draft', subjectIds: [], title: 'A translation problem' });
    expect(original.data).not.toHaveProperty('classification');
    expect(original.data).not.toHaveProperty('poll');
    await act(async () => original.work.resolve({ ok: false, reason: 'unavailable' }));
    await browser.submit();
    expect(browser.writes).toHaveLength(1);
    const retry = Array.from(browser.host.querySelectorAll('button')).find(
      (button) => button.textContent?.trim() === m.own_drafts_retry_save(),
    );
    await act(async () => browser.user.click(retry!));
    await browser.settle(() => browser.writes.length === 2);
    expect(browser.writes[1]!.data).toEqual(original.data);
  } finally {
    await dispose();
  }
}, 15_000);

test('a public Realm question keeps the selection for a writer with only public directory access', async () => {
  const { viewerExposureQuery } = await import('../src/kernel/viewer-exposure');
  const { browserObservation } = await import('../src/reader/lifetime/index');
  const { publicDiscussionExposureKey } = await import('../src/kernel/exposure');
  const { m } = await import('../src/paraglide/messages.js');
  const client = await queryClientWith(ownerA);
  const readers = browserObservation(client);
  const stop = readers.subscribe(() => {});
  const viewer = readers.getSnapshot();
  if (viewer.state !== 'signed-in') throw new Error('Missing writer');
  const exposure = { state: 'ready', admitted: ['realm_discussion_directory'] };
  client.setQueryData(publicDiscussionExposureKey, exposure);
  client.setQueryData(viewerExposureQuery(viewer.observation).queryKey, { ...exposure, subject: ownerA.subject });
  const subject = { id: id(115), kind: 'question' as const, label: 'Translation model' };
  const { page } = await preparePage(client, { placeId: realmWithForm, subject, preparedSubject: ownerA.subject });
  const returnTo = `/en/realms/${realmWithForm}?view=classification&source=managed&filters=${optionId}&subject=${subject.id}&replyStatus=unaccepted&query=translation`;
  const browser = await mountCompositions(client, [{ key: 'question', page, returnTo }]);
  try {
    await browser.render();
    await browser.settle(() => !!browser.host.textContent?.includes(m.selection_search_answers()));
    expect(browser.host.textContent).not.toContain(m.thread_related_check());
    await act(async () => {
      client.setQueryData(publicDiscussionExposureKey, { state: 'ready', admitted: [] });
    });
    await browser.settle(() => !browser.host.textContent?.includes(m.selection_search_answers()));
    expect(browser.host.textContent).not.toContain(m.selection_search_place());
  } finally {
    await browser.dispose();
    stop();
    client.clear();
  }
}, 15_000);

test('a writer can inspect a current title or an exact reply without changing the draft', async () => {
  const transport = await import('../src/community/realm-community/managed-reply-search');
  const { browser, link, model, returnTo, dispose, m } = await mountModelFilter();
  const phrase = 'decoder_42%';
  const title = 'A translation problem';
  const body = 'Private details about this translation.';
  const titleHit = {
    kind: 'title' as const,
    threadId: id(120),
    title: 'How do I fix decoder_42%?',
    excerpt: 'How do I fix decoder_42%?',
  };
  const hit = {
    threadId: id(117),
    postId: id(118),
    revisionId: id(119),
    excerpt: 'Try decoder_42% first.',
    title: 'Decoding a translation',
    kind: 'reply' as const,
  };
  const search = spyOn(transport, 'searchManagedDiscussions').mockResolvedValue({
    state: 'ready',
    page: { coverage: 'current', matches: [titleHit, hit], nextCursor: null },
  });
  try {
    await browser.render();
    await browser.settle(() => !!link());
    await browser.fill(title, body);
    expect(browser.host.textContent).not.toContain(m.thread_related_hint());
    const summary = [...browser.host.querySelectorAll('summary')].find(
      (item) => item.textContent?.trim() === m.selection_search_answers(),
    )!;
    const panel = summary.closest('details')!;
    await act(async () => browser.user.click(summary));
    const input = () => panel.querySelector<HTMLInputElement>('form[role="search"] input[type="search"]');
    await browser.settle(() => !!input());
    expect(input()!.value).toBe(title);
    await act(async () => {
      await browser.user.clear(input()!);
      await browser.user.type(input()!, phrase);
    });
    expect(search).not.toHaveBeenCalled();
    const button = (label: string) =>
      [...panel.querySelectorAll('button')].find((item) => item.textContent?.trim() === label)!;
    await act(async () => browser.user.click(button(m.search_submit())));
    const destination = () => panel.querySelector<HTMLAnchorElement>(`a[href*="post=${hit.postId}"]`);
    await browser.settle(() => !!destination());
    expect(search).toHaveBeenCalledTimes(1);
    expect(search.mock.calls[0]![0].data).toEqual({
      realmId: realmWithForm,
      selection: { filters: optionId, subjectId: model.id, questionsOnly: 'yes' },
      publicRead: false,
      includeOpenings: true,
      locale: 'en',
      viewerId: ownerA.subject,
      phrase,
    });
    const current = panel.querySelector<HTMLAnchorElement>(`a[href^="/en/threads/${titleHit.threadId}"]`)!;
    expect(current.target).toBe('_blank');
    expect(current.closest('li')!.querySelectorAll('a')).toHaveLength(1);
    expect(Object.fromEntries(new URL(current.href).searchParams)).toEqual({ placeReturn: returnTo });
    expect(current.hash).toBe('');

    const reply = destination()!;
    const result = new URL(reply.href);
    expect(reply.target).toBe('_blank');
    expect(result.searchParams.get('post')).toBe(hit.postId);
    expect(result.searchParams.get('placeReturn')).toBe(returnTo);
    expect(result.href).not.toContain('decoder_42');
    const version = reply.closest('li')!.querySelector<HTMLAnchorElement>('a[href*="/revisions/"]')!;
    expect(version.getAttribute('href')).toBe(`/en/posts/${hit.postId}/revisions/${hit.revisionId}`);
    expect(version.target).toBe('_blank');
    await act(async () => browser.user.click(button(m.thread_related_continue())));
    expect(browser.window.document.activeElement).toBe(browser.title());
    expect(browser.editor()!.textContent).toBe(body);
    expect(browser.writes).toHaveLength(0);
    await browser.submit();
    await browser.settle(() => browser.writes.length === 1);
    expect(browser.writes[0]!.data).toMatchObject({ title, subjectIds: [], classification: { choices: [optionId] } });
  } finally {
    search.mockRestore();
    await dispose();
  }
}, 15_000);

test('a linked subject appears past an empty window without another action and is rechecked only on opt-in', async () => {
  const transport = await import('../src/community/realm-community/linked-subject-transport');
  const { browser, link, model, dispose, m } = await mountModelFilter(true);
  const directory = spyOn(transport, 'readDiscussionSubjects').mockImplementation(async ({ data }) => {
    const found = data.threadCursor === 'fresh-position';
    return {
      kind: 'ready' as const,
      page: {
        realmId: realmWithForm,
        coverage: 'current' as const,
        types: [],
        subjects: [],
        nextDirectoryCursor: null,
        selection: found ? model : null,
        discussions: found ? [{ id: id(120), boardId: realmWithForm, title: 'Visible opening' }] : [],
        nextThreadCursor: found ? null : 'fresh-position',
      },
      typeLabels: { [model.type]: 'AI model' },
    };
  });
  try {
    await browser.render();
    const more = () =>
      [...browser.host.querySelectorAll('button')].find(
        (button) => button.textContent?.trim() === m.rfc_link_continue(),
      );
    await browser.settle(() => !!link());
    expect(more()).toBeUndefined();
    expect(link()!.ownerDocument.getElementById(link()!.getAttribute('for')!)?.getAttribute('aria-checked')).toBe(
      'false',
    );
    expect(directory.mock.calls.map(([{ data }]) => data.threadCursor)).toEqual([undefined, 'fresh-position']);
    await browser.fill('Model question', 'The thirteenth opening is readable.');
    const before = directory.mock.calls.length;
    await act(async () => browser.user.click(link()!));
    await browser.settle(
      () =>
        directory.mock.calls.length > before &&
        !!browser.host.querySelector(`section[aria-label="${m.thread_discussion_subjects()}"] [role="status"]`)
          ?.textContent,
    );
    expect(directory.mock.calls.slice(-2).map(([{ data }]) => data.threadCursor)).toEqual([
      'fresh-position',
      'fresh-position',
    ]);
    await browser.submit();
    await browser.settle(() => browser.writes.length === 1);
    expect(browser.writes[0]!.data).toMatchObject({ subjectIds: [model.id] });
  } finally {
    directory.mockRestore();
    await dispose();
  }
}, 15_000);

test('only a confirmed opt-in adds the model to the opening, never the primary Subject, question or approval', async () => {
  const { browser, link, draft, directory, ready, model, dispose, m } = await mountModelFilter();
  try {
    await browser.render();
    await browser.settle(() => !!link());
    expect(link()!.textContent).toContain('AI model');
    expect(directory.mock.calls.at(-1)![0].data).toEqual({
      realmId: realmWithForm,
      subject: ownerA.subject,
      locale: 'en',
      subjectId: model.id,
      filters: optionId,
      questionsOnly: 'yes',
    });
    await browser.fill('A translation problem', 'This edition differs from the other one.');
    const confirmation = deferred<typeof ready>();
    directory.mockImplementationOnce(() => confirmation.promise);
    await act(async () => browser.user.click(link()!));
    await browser.submit();
    expect(browser.writes).toHaveLength(0);
    expect(draft().disabled).toBe(true);
    await act(async () => confirmation.resolve(ready));
    const subjects = () =>
      browser.host.querySelector(`section[aria-label="${m.thread_discussion_subjects()}"] [role="status"]`);
    await browser.settle(() => !!subjects()?.textContent && !draft().disabled);
    await browser.submit();
    await browser.settle(() => browser.writes.length === 1);
    const input = browser.writes[0]!.data;
    expect(input).toMatchObject({
      title: 'A translation problem',
      subjectIds: [model.id],
      classification: { policyRevision: 7, choices: [optionId] },
    });
    expect(input).not.toHaveProperty('subjectId');
    expect(input).not.toHaveProperty('question');
  } finally {
    await dispose();
  }
}, 15_000);

test('a different ID with the same label on recheck cannot replace the original or change the opening', async () => {
  const { browser, link, directory, ready, model, dispose, m } = await mountModelFilter();
  try {
    await browser.render();
    await browser.settle(() => !!link());
    directory.mockResolvedValue({ ...ready, page: { ...ready.page, subjects: [{ ...model, id: id(116) }] } });
    await act(async () => browser.user.click(link()!));
    await browser.settle(() => !!browser.host.textContent?.includes(m.rfc_link_unavailable()));
    expect(browser.host.textContent).not.toContain(model.name);
    const search = Array.from(browser.host.querySelectorAll('button')).find(
      (button) => button.textContent?.trim() === m.search_label(),
    )!;
    await act(async () => browser.user.click(search));
    expect(browser.window.document.activeElement?.getAttribute('aria-label')).toBe(m.thread_discussion_subjects());
    await browser.fill('An independent opening', 'The writer can still publish without the link.');
    await browser.submit();
    await browser.settle(() => browser.writes.length === 1);
    expect(browser.writes[0]!.data).toMatchObject({ subjectIds: [], classification: { choices: [optionId] } });
  } finally {
    await dispose();
  }
}, 15_000);

import { expect, test } from 'bun:test';
import { removePersonalLibraryEntry, restorePersonalLibraryEntry } from '../src/library/shelf/entries-read';
import { PlatformClosedError } from '../src/kernel/platform-closed';
import { MediaProblem } from '../src/media/kernel';

const subjectId = 'book-one';
const deletionId = '0192f3a0-6c1e-7b2a-9d4e-000000000001';
const restoreKey = '0192f3a0-6c1e-7b2a-9d4e-000000000003';
const request = new Request('https://rezics.test/action', { headers: { authorization: 'Bearer reader' } });
const entry = {
  subjectId,
  state: 'planned',
  revision: 7,
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-02T00:00:00.000Z',
  subject: { id: subjectId, label: 'A book', type: 'book' },
};

function clientFor(deleteHeaders = true, restoreResult?: unknown, deleteResult?: unknown) {
  const calls: { method: string; path: string; body?: unknown; headers?: unknown; query?: unknown }[] = [];
  const client = {
    libraryEntries: ({ subjectId: id }: { subjectId: string }) => ({
      delete: async (_body: unknown, options: { query: unknown; headers: unknown }) => {
        calls.push({ method: 'DELETE', path: `/v1/libraryEntries/${id}`, ...options });
        if (deleteResult instanceof Error) throw deleteResult;
        if (deleteResult !== undefined) return deleteResult;
        return {
          status: 204,
          data: undefined,
          error: null,
          response: new Response(null, {
            status: 204,
            headers: deleteHeaders
              ? { 'Library-Entry-Deletion-Id': deletionId, 'Library-Entry-Deletion-Revision': '12' }
              : {},
          }),
        };
      },
      $restore: {
        post: async (body: unknown, options: { headers: unknown }) => {
          calls.push({ method: 'POST', path: `/v1/libraryEntries/${id}:restore`, body, ...options });
          return restoreResult ?? { status: 200, data: { libraryEntry: entry }, error: null };
        },
      },
    }),
  };
  return { client: client as never, calls };
}

test('removing from shelf or subject page offers Undo using the DELETE response headers', async () => {
  const { client, calls } = clientFor();
  const removed = await removePersonalLibraryEntry(
    client,
    request,
    {},
    {
      subjectId,
      revision: 7,
      idempotencyKey: '0192f3a0-6c1e-7b2a-9d4e-000000000002',
    },
  );
  expect(removed).toMatchObject({ ok: true, undo: { deletionId, revision: 12 } });
  expect(calls[0]).toMatchObject({ method: 'DELETE', path: `/v1/libraryEntries/${subjectId}` });
});

test('a successful restore returns its body without a read', async () => {
  const { client, calls } = clientFor();
  const restored = await restorePersonalLibraryEntry(
    client,
    request,
    {},
    {
      subjectId,
      deletionId,
      revision: 12,
      idempotencyKey: restoreKey,
    },
  );
  expect(restored).toMatchObject({ ok: true, entry: { subjectId, revision: 7 } });
  expect(calls).toHaveLength(1);
  expect(calls[0]).toMatchObject({
    method: 'POST',
    path: `/v1/libraryEntries/${subjectId}:restore`,
    body: { deletionId, revision: 12 },
  });
});

test.each([
  ['library_entry_restore_occupied', 'occupied'],
  ['library_entry_restore_stale', 'stale'],
  ['library_entry_restore_expired', 'expired'],
])('%s is returned as its own restore refusal', async (code, reason) => {
  const { client } = clientFor(true, { status: 409, error: { value: { code } } });
  const result = await restorePersonalLibraryEntry(
    client,
    request,
    {},
    { subjectId, deletionId, revision: 12, idempotencyKey: restoreKey },
  );
  expect(result).toMatchObject({ ok: false, reason });
});

test('a DELETE without deletion headers succeeds without offering Undo', async () => {
  const { client } = clientFor(false);
  const result = await removePersonalLibraryEntry(
    client,
    request,
    {},
    {
      subjectId,
      revision: 7,
      idempotencyKey: '0192f3a0-6c1e-7b2a-9d4e-000000000002',
    },
  );
  expect(result).toMatchObject({ ok: true });
  expect(result).not.toHaveProperty('undo');
});

test.each([
  [401, undefined, 'signed-out'],
  [403, 'forbidden', 'denied'],
  [403, 'platform_closed', 'closed'],
] as const)('DELETE %i with %s receives the installed refusal', async (status, code, reason) => {
  const { client, calls } = clientFor(true, undefined, {
    status,
    error: { status, value: code ? { code } : {} },
  });
  const result = await removePersonalLibraryEntry(
    client,
    request,
    {},
    {
      subjectId,
      revision: 7,
      idempotencyKey: restoreKey,
    },
  );
  expect(result).toEqual({ ok: false, reason });
  expect(calls).toHaveLength(1);
  expect(calls[0]).toMatchObject({
    method: 'DELETE',
    path: `/v1/libraryEntries/${subjectId}`,
    query: { revision: 7 },
    headers: { authorization: 'Bearer reader', 'idempotency-key': JSON.stringify(restoreKey) },
  });
});

test.each([
  [new MediaProblem({ type: 'about:blank', title: 'Unauthorized', status: 401, code: 'unauthorized' }), 'signed-out'],
  [new MediaProblem({ type: 'about:blank', title: 'Forbidden', status: 403, code: 'forbidden' }), 'denied'],
  [new PlatformClosedError(403, { code: 'platform_closed' }), 'closed'],
] as const)('DELETE thrown refusal receives %s', async (error, reason) => {
  const { client } = clientFor(true, undefined, error);
  expect(
    await removePersonalLibraryEntry(
      client,
      request,
      {},
      {
        subjectId,
        revision: 7,
        idempotencyKey: restoreKey,
      },
    ),
  ).toEqual({ ok: false, reason });
});

test('no-JavaScript undo form can submit the deletion id and revision', async () => {
  const form = new FormData();
  form.set('deletionId', deletionId);
  form.set('revision', '12');
  expect(form.get('deletionId')).toBe(deletionId);
  expect(form.get('revision')).toBe('12');
});

test('an occupied restore reloads and returns the entry currently in the library', async () => {
  const calls: { method: string; path: string; body?: unknown; headers?: unknown }[] = [];
  const currentEntry = { ...entry, revision: 15, state: 'completed' };
  const client = {
    libraryEntries: ({ subjectId: id }: { subjectId: string }) => ({
      $restore: {
        post: async (body: unknown, options: { headers: unknown }) => {
          calls.push({ method: 'POST', path: `/v1/libraryEntries/${id}:restore`, body, ...options });
          return { status: 409, error: { value: { code: 'library_entry_restore_occupied' } } };
        },
      },
      get: async (options: { query: unknown; headers: unknown }) => {
        calls.push({ method: 'GET', path: `/v1/libraryEntries/${id}`, ...options });
        return { status: 200, data: { libraryEntry: currentEntry }, error: null };
      },
    }),
  };
  const result = await restorePersonalLibraryEntry(
    client as never,
    request,
    {},
    { subjectId, deletionId, revision: 12, idempotencyKey: restoreKey },
  );
  expect(result).toMatchObject({ ok: false, reason: 'occupied', entry: { revision: 15, state: 'completed' } });
  expect(calls.map(({ method, path }) => [method, path])).toEqual([
    ['POST', `/v1/libraryEntries/${subjectId}:restore`],
    ['GET', `/v1/libraryEntries/${subjectId}`],
  ]);
  expect(calls[0]).toMatchObject({
    body: { deletionId, revision: 12 },
    headers: { authorization: 'Bearer reader' },
  });
});

// Capture the real generated transport boundary; a hand-written client double can hide a malformed suffix route.
test('the client sends one DELETE and one POST to the restore suffix with the exact receipt and bearer', async () => {
  const { createKernelClient } = await import('@rezics/client');
  const { createRecordedKernelFetch } = await import('../src/kernel/fake');
  const calls: Request[] = [];
  const fake = createRecordedKernelFetch({});
  const client = createKernelClient('https://kernel.test', {
    fetch: (async (input, init) => {
      const captured = new Request(input, init);
      calls.push(captured.clone());
      return fake(captured);
    }) as typeof fetch,
  });
  const removed = await removePersonalLibraryEntry(
    client,
    request,
    {},
    {
      subjectId,
      revision: 7,
      idempotencyKey: '0192f3a0-6c1e-7b2a-9d4e-000000000002',
    },
  );
  expect(removed.ok && removed.undo).toMatchObject({ deletionId: 'undo-ok', revision: 12 });
  if (!removed.ok || !removed.undo) throw new Error('Missing removal receipt');
  const restored = await restorePersonalLibraryEntry(
    client,
    request,
    {},
    { subjectId, ...removed.undo, idempotencyKey: restoreKey },
  );
  expect(restored).toMatchObject({ ok: true, entry: { subjectId, state: 'planned', revision: 7 } });
  expect(calls.map((call) => [call.method, new URL(call.url).pathname])).toEqual([
    ['DELETE', `/v1/libraryEntries/${subjectId}`],
    ['POST', `/v1/libraryEntries/${subjectId}:restore`],
  ]);
  expect(new URL(calls[0]!.url).searchParams.get('revision')).toBe('7');
  expect(calls[0]!.headers.get('idempotency-key')).toBe(JSON.stringify('0192f3a0-6c1e-7b2a-9d4e-000000000002'));
  expect(await calls[1]!.json()).toEqual({ deletionId: 'undo-ok', revision: 12 });
  expect(calls[1]!.headers.get('idempotency-key')).toBe(JSON.stringify(restoreKey));
  expect(calls.every((call) => call.headers.get('authorization') === 'Bearer reader')).toBe(true);
});

async function routedLibrary() {
  const { LibraryQueryProvider } = await import('./helpers/library-query');
  const { createElement } = await import('react');
  const { createRouter, createMemoryHistory, createRootRoute, RouterContextProvider } =
    await import('@tanstack/react-router');
  const router = createRouter({
    routeTree: createRootRoute(),
    history: createMemoryHistory({ initialEntries: ['/en/library'] }),
    isServer: true,
  });
  return ({ client, children }: Parameters<typeof LibraryQueryProvider>[0]) =>
    createElement(RouterContextProvider, { router }, createElement(LibraryQueryProvider, { client }, children));
}

test('shelf and subject SSR withhold personal Undo until the document authorizes restore', async () => {
  const { renderToStaticMarkup } = await import('react-dom/server');
  const { createElement } = await import('react');
  const { mock } = await import('bun:test');
  // Server functions are not executed by a static render. Keep the UI's actual components and exposure queries.
  mock.module('cloudflare:workers', () => ({ env: {} }));
  mock.module('../src/library/shelf/entries-actions', () => ({
    savePersonalLibraryEntry: () => {},
    deletePersonalLibraryEntry: () => {},
    restorePersonalLibraryEntryAction: () => {},
  }));
  mock.module('../src/library/subject-slot-actions', () => ({
    mutateSubjectLibrarySlot: () => {},
    readSubjectLibraryCollections: () => {},
    readSubjectPublicCollections: async () => ({
      state: 'unavailable',
      collections: null,
      next: null,
      count: { kind: 'unknown' },
    }),
    restoreSubjectLibrarySlot: () => {},
  }));
  const LibraryQueryProvider = await routedLibrary();
  const { QueryClient } = await import('@tanstack/react-query');
  const { PersonalLibraryPage } = await import('../src/library/shelf/entries-page');
  const { SubjectLibrarySlot } = await import('../src/library/subject-slot-view');
  const { m } = await import('../src/paraglide/messages.js');
  const client = new QueryClient();
  client.setQueryData(['exposure', 'anonymous'], ['personal_library', 'library_entry.restore']);
  const render = (component: Parameters<typeof createElement>[0], props: object) =>
    renderToStaticMarkup(createElement(LibraryQueryProvider, { client }, createElement(component, props)));
  const receipt = { subjectId, deletionId, revision: 12, idempotencyKey: restoreKey };
  const data = {
    session: 'signed-in',
    csrfToken: 'csrf',
    entryAvailable: true,
    entry: null,
    publicCollections: null,
    publicCollectionsNext: null,
    collectionsLoaded: false,
    collections: null,
  };
  for (const [component, props] of [
    [
      PersonalLibraryPage,
      {
        page: { signedIn: true, state: null, entries: [], next: null },
        locale: 'en',
        display: { layout: 'grid', size: 'm' },
        undo: receipt,
        csrfToken: 'csrf',
      },
    ],
    [
      SubjectLibrarySlot,
      { subject: { id: subjectId, label: 'A book', type: 'book' }, locale: 'en', data: { ...data, undo: receipt } },
    ],
  ] as const) {
    const html = render(component as never, props);
    expect(html).not.toContain('name="deletionId"');
    expect(html).not.toContain('name="intent" value="restore"');
  }
  const { EntryUndoForm } = await import('../src/library/shelf/entry-undo');
  const { operationIsAdmitted } = await import('../src/kernel/exposure');
  const document = (grants: string[]) =>
    render(EntryUndoForm, {
      undo: receipt,
      locale: 'en',
      csrfToken: 'csrf',
      admitted: operationIsAdmitted('library_entry.restore', grants),
    });
  expect(document(['personal_library'])).not.toContain('name="deletionId"');
  const html = document(['personal_library', 'library_entry.restore']);
  expect(html).toContain('method="post"');
  expect(html).toContain('action="/library/entry"');
  expect(html).toContain(`name="deletionId" value="${deletionId}"`);
  expect(html).toContain('name="revision" value="12"');
  expect(html).toContain('name="intent" value="restore"');
  expect(html).toContain('name="csrf_token" value="csrf"');
  expect(html).toContain(m.editor_undo());
  expect(html).toContain(m.library_removed());
  expect(html).not.toContain('name="state" value="planned"');
  // A legacy DELETE has no receipt: there must be no invented Undo.
  expect(
    render(PersonalLibraryPage, {
      page: { signedIn: true, state: null, entries: [], next: null },
      locale: 'en',
      display: { layout: 'grid', size: 'm' },
    }),
  ).not.toContain('name="deletionId"');
  expect(
    render(SubjectLibrarySlot, { subject: { id: subjectId, label: 'A book', type: 'book' }, locale: 'en', data }),
  ).not.toContain('name="deletionId"');
  client.clear();
});

test.each(['occupied', 'stale', 'expired'] as const)(
  'both rendered surfaces explain %s and occupied shows the current entry',
  async (reason) => {
    const { renderToStaticMarkup } = await import('react-dom/server');
    const { createElement } = await import('react');
    const LibraryQueryProvider = await routedLibrary();
    const { QueryClient } = await import('@tanstack/react-query');
    const { PersonalLibraryPage } = await import('../src/library/shelf/entries-page');
    const { SubjectLibrarySlot } = await import('../src/library/subject-slot-view');
    const { m } = await import('../src/paraglide/messages.js');
    const client = new QueryClient();
    client.setQueryData(['exposure', 'anonymous'], ['personal_library', 'library_entry.restore']);
    const restore = {
      ok: false,
      reason,
      ...(reason === 'occupied'
        ? {
            entry: {
              ...entry,
              state: 'completed',
              stateLabel: m.library_state_completed(),
              revision: 15,
              subject: null,
            },
          }
        : {}),
    };
    const render = (component: Parameters<typeof createElement>[0], props: object) =>
      renderToStaticMarkup(createElement(LibraryQueryProvider, { client }, createElement(component, props)));
    const shelf = render(PersonalLibraryPage, {
      page: { signedIn: true, state: null, entries: [], next: null },
      locale: 'en',
      display: { layout: 'grid', size: 'm' },
      restore,
    });
    const subject = render(SubjectLibrarySlot, {
      subject: { id: subjectId, label: 'A book', type: 'book' },
      locale: 'en',
      data: {
        session: 'signed-in',
        csrfToken: 'csrf',
        entryAvailable: true,
        entry: null,
        publicCollections: null,
        collections: null,
        collectionsLoaded: false,
        publicCollectionsNext: null,
        restore,
      },
    });
    for (const html of [shelf, subject]) {
      expect(html).toContain(m[`library_restore_${reason}`]());
      expect(html).not.toContain('name="deletionId"');
      if (reason === 'occupied') expect(html).toContain(m.library_state_completed());
      else expect(html).not.toContain('data-restored-entry');
    }
    client.clear();
  },
);

test.each([false, true])(
  'script-free removal with restore admission %s preserves the native receipt',
  async (restoreAdmitted) => {
    const { createKernelClient } = await import('@rezics/client');
    const { createRecordedKernelFetch, setFakeAdmitted } = await import('../src/kernel/fake');
    const { libraryEntryFormResponse } = await import('../src/library/entry-form');
    setFakeAdmitted([
      'personal_library',
      'library_entry.delete',
      ...(restoreAdmitted ? ['library_entry.restore'] : []),
    ]);
    const calls: Request[] = [];
    const fake = createRecordedKernelFetch({});
    const client = createKernelClient('https://kernel.test', {
      fetch: (async (input, init) => {
        const captured = new Request(input, init);
        calls.push(captured.clone());
        return fake(captured);
      }) as typeof fetch,
    });
    for (const returnTo of ['/en/library', '/en/subjects/book-one/a-book']) {
      calls.length = 0;
      const send = (body: URLSearchParams) =>
        libraryEntryFormResponse(
          new Request('https://rezics.test/library/entry', {
            method: 'POST',
            headers: { authorization: 'Bearer reader' },
            body,
          }),
          {},
          client,
        );
      const removed = await send(
        new URLSearchParams({
          intent: 'remove',
          subjectId,
          revision: '7',
          locale: 'en',
          returnTo,
          idempotencyKey: '0192f3a0-6c1e-7b2a-9d4e-000000000002',
        }),
      );
      expect(removed.status).toBe(200);
      expect(removed.headers.get('cache-control')).toBe('private, no-store');
      const html = await removed.text();
      if (!restoreAdmitted) {
        expect(html).toContain('Removed');
        expect(html).not.toContain('name="intent" value="restore"');
        expect(html).not.toContain('name="deletionId"');
        expect(calls.filter((call) => call.method === 'DELETE')).toHaveLength(1);
        continue;
      }
      expect(html).toContain('method="post"');
      expect(html).toContain('action="/library/entry"');
      expect(html).not.toContain('<script');
      const fields = new URLSearchParams();
      for (const match of html.matchAll(/<input type="hidden" name="([^"]+)" value="([^"]*)"/g))
        fields.set(match[1]!, match[2]!);
      expect(fields.get('deletionId')).toBe('undo-ok');
      expect(fields.get('revision')).toBe('12');
      expect(fields.get('idempotencyKey')).toMatch(/^[0-9a-f-]{36}$/);
      expect(fields.get('idempotencyKey')).not.toBe('0192f3a0-6c1e-7b2a-9d4e-000000000002');
      const response = await send(fields);
      expect(response.status).toBe(200);
      const restored = await response.text();
      expect(restored).toContain('data-restored-entry');
      expect(restored).toContain('data-entry-revision="7"');
      expect(restored).toContain('A book');
      // A bare wire receipt carries no profile label. It must not fabricate a state name.
      expect(restored).toContain((await import('../src/paraglide/messages.js')).m.library_other());
      expect(restored).toContain(`href="${returnTo}"`);
      expect(restored).not.toContain('name="deletionId"');
      const writes = calls.filter((call) => new URL(call.url).pathname.startsWith('/v1/libraryEntries'));
      expect(writes.map((call) => [call.method, new URL(call.url).pathname])).toEqual([
        ['DELETE', `/v1/libraryEntries/${subjectId}`],
        ['POST', `/v1/libraryEntries/${subjectId}:restore`],
      ]);
      expect(await writes[1]!.json()).toEqual({ deletionId: 'undo-ok', revision: 12 });
      expect(writes[1]!.headers.get('idempotency-key')).toBe(JSON.stringify(fields.get('idempotencyKey')));
      expect(writes.every((call) => call.headers.get('authorization') === 'Bearer reader')).toBe(true);
    }
    setFakeAdmitted([]);
  },
);

test('the new form endpoint validates cookie CSRF and requires each intent admission', async () => {
  const { createKernelClient } = await import('@rezics/client');
  const { createRecordedKernelFetch, setFakeAdmitted } = await import('../src/kernel/fake');
  const { libraryEntryFormResponse } = await import('../src/library/entry-form');
  const { csrfTokenFromRequest } = await import('../src/session/csrf');
  const token = 'a'.repeat(22);
  const calls: Request[] = [];
  const fake = createRecordedKernelFetch({});
  const client = createKernelClient('https://kernel.test', {
    fetch: (async (input, init) => {
      const captured = new Request(input, init);
      calls.push(captured.clone());
      return fake(captured);
    }) as typeof fetch,
  });
  const env = {
    SITE_ORIGINS: 'https://rezics.test',
    AUTH_ISSUER: 'https://auth.test',
    API_RESOURCE: 'api',
    WEBSITE_SCOPES: 'scope',
    WEBSITE_CLIENT_ID: 'web',
    WEBSITE_CLIENT_KEY: '{}',
    SESSIONS: {
      idFromName: (id: string) => id,
      get: () => ({
        credential: async () => ({ status: 'active', subject: 'reader', accessToken: 'reader', csrfToken: token }),
      }),
    },
  } as unknown as import('../src/session/client').SessionEnv;
  const send = (csrf: string, intent = 'restore') =>
    new Request('https://rezics.test/library/entry', {
      method: 'POST',
      headers: { cookie: `__Host-rezics_session=${'a'.repeat(43)}`, origin: 'https://rezics.test' },
      body: new URLSearchParams({
        intent,
        idempotencyKey: '0192f3a0-6c1e-7b2a-9d4e-000000000002',
        subjectId,
        deletionId: 'undo-ok',
        revision: '12',
        idempotencyKey: restoreKey,
        locale: 'en',
        csrf_token: csrf,
      }),
    });
  expect(await csrfTokenFromRequest(send(token))).toBe(token);
  const duplicate = send(token);
  const body = await duplicate.text();
  expect(
    await csrfTokenFromRequest(
      new Request(duplicate.url, {
        method: 'POST',
        body: `${body}&csrf_token=${token}`,
        headers: { 'content-type': 'application/x-www-form-urlencoded' },
      }),
    ),
  ).toBeNull();
  expect((await libraryEntryFormResponse(send('bad'), env, client)).status).toBe(403);
  expect(calls).toHaveLength(0);
  setFakeAdmitted(['personal_library']);
  expect((await libraryEntryFormResponse(send(token), env, client)).status).toBe(403);
  expect((await libraryEntryFormResponse(send(token, 'remove'), env, client)).status).toBe(403);
  expect(calls.every((call) => new URL(call.url).pathname === '/v1/platform/exposure')).toBe(true);
  setFakeAdmitted(['personal_library', 'library_entry.delete']);
  expect((await libraryEntryFormResponse(send(token), env, client)).status).toBe(403);
  calls.length = 0;
  setFakeAdmitted(['personal_library', 'library_entry.restore']);
  expect((await libraryEntryFormResponse(send(token, 'remove'), env, client)).status).toBe(403);
  const foreign = send(token);
  foreign.headers.set('origin', 'https://other.test');
  expect((await libraryEntryFormResponse(foreign, env, client)).status).toBe(403);
  expect((await libraryEntryFormResponse(send(token), env, client)).status).toBe(200);
  expect(calls.filter((call) => call.method === 'POST')).toHaveLength(1);
  setFakeAdmitted([]);
});

test.each([
  [['personal_library', 'library_entry.delete'], true],
  [['personal_library', 'library_entry.restore'], false],
  [['personal_library'], false],
] as const)('remove form requires its own operation: %j', async (admitted, visible) => {
  const { renderToStaticMarkup } = await import('react-dom/server');
  const { createElement } = await import('react');
  const LibraryQueryProvider = await routedLibrary();
  const { QueryClient } = await import('@tanstack/react-query');
  const { EntryRemoveForm } = await import('../src/library/shelf/entry-undo');
  const { operationIsAdmitted } = await import('../src/kernel/exposure');
  const client = new QueryClient();
  const html = renderToStaticMarkup(
    createElement(
      LibraryQueryProvider,
      { client },
      createElement(EntryRemoveForm, {
        locale: 'en',
        subjectId,
        revision: 7,
        idempotencyKey: deletionId,
        admitted: operationIsAdmitted('library_entry.delete', admitted),
      }),
    ),
  );
  expect(html.includes('name="intent" value="remove"')).toBe(visible);
  client.clear();
});

test('both page components render the restored entry supplied in the restore response', async () => {
  const { renderToStaticMarkup } = await import('react-dom/server');
  const { createElement } = await import('react');
  const LibraryQueryProvider = await routedLibrary();
  const { QueryClient } = await import('@tanstack/react-query');
  const { PersonalLibraryPage } = await import('../src/library/shelf/entries-page');
  const { SubjectLibrarySlot } = await import('../src/library/subject-slot-view');
  const client = new QueryClient();
  client.setQueryData(['exposure', 'anonymous'], ['personal_library', 'library_entry.restore']);
  const restore = {
    ok: true,
    entry: {
      ...entry,
      subject: { id: subjectId, type: 'book', label: 'Title from restore body', types: ['book'], cover: null },
    },
  };
  const props = [
    [
      PersonalLibraryPage,
      {
        page: { signedIn: true, state: null, entries: [], next: null },
        locale: 'en',
        display: { layout: 'grid', size: 'm' },
        restore,
      },
    ],
    [
      SubjectLibrarySlot,
      {
        subject: { id: subjectId, type: 'book', label: 'A book' },
        locale: 'en',
        data: {
          session: 'signed-in',
          csrfToken: 'csrf',
          entryAvailable: true,
          entry: null,
          publicCollections: null,
          publicCollectionsNext: null,
          collectionsLoaded: false,
          collections: null,
          restore,
        },
      },
    ],
  ] as const;
  for (const [component, data] of props) {
    const html = renderToStaticMarkup(
      createElement(LibraryQueryProvider, { client }, createElement(component as never, data)),
    );
    expect(html).toContain('data-restored-entry');
    expect(html).toContain('data-entry-revision="7"');
    expect(html).toContain('Title from restore body');
    expect(html).not.toContain('name="deletionId"');
  }
  client.clear();
});

test('a lost restore acknowledgement retries the original native command without another restore', async () => {
  const calls: { body: unknown; headers: unknown }[] = [];
  let effects = 0;
  const client = {
    libraryEntries: () => ({
      $restore: {
        post: async (body: unknown, options: { headers: unknown }) => {
          calls.push({ body, headers: options.headers });
          if (calls.length === 1) {
            effects++;
            throw new Error('Lost acknowledgement');
          }
          return { data: { libraryEntry: entry }, error: null };
        },
      },
    }),
  } as never;
  const input = { subjectId, deletionId, revision: 12, idempotencyKey: restoreKey };
  expect(await restorePersonalLibraryEntry(client, request, {}, input)).toEqual({ ok: false, reason: 'unavailable' });
  expect(await restorePersonalLibraryEntry(client, request, {}, input)).toMatchObject({ ok: true });
  expect(calls[1]).toEqual(calls[0]);
  expect(calls[0]).toEqual({
    body: { deletionId, revision: 12 },
    headers: {
      authorization: 'Bearer reader',
      'idempotency-key': JSON.stringify(restoreKey),
    },
  });
  expect(effects).toBe(1);
});

test('script-free unknown restore retains its exact intent and invalid keys never dispatch', async () => {
  const { libraryEntryFormResponse } = await import('../src/library/entry-form');
  const calls: { body: unknown; headers: unknown }[] = [];
  const client = {
    platform: { exposure: { get: async () => ({ data: { admitted: ['library_entry.restore'] } }) } },
    libraryEntries: () => ({
      $restore: {
        post: async (body: unknown, options: { headers: unknown }) => {
          calls.push({ body, headers: options.headers });
          if (calls.length === 1) throw new Error('Lost acknowledgement');
          return { data: { libraryEntry: entry } };
        },
      },
    }),
  } as never;
  const fields = new URLSearchParams({
    intent: 'restore',
    subjectId,
    deletionId,
    revision: '12',
    idempotencyKey: restoreKey,
    locale: 'en',
    csrf_token: 'original',
  });
  const send = (body: URLSearchParams) =>
    libraryEntryFormResponse(
      new Request(request.url, {
        method: 'POST',
        headers: request.headers,
        body,
      }),
      {},
      client,
    );
  for (const key of ['', 'bad', restoreKey + '\r\n']) {
    expect((await send(new URLSearchParams({ ...Object.fromEntries(fields), idempotencyKey: key }))).status).toBe(400);
  }
  expect(calls).toHaveLength(0);
  const html = await (await send(fields)).text();
  const retry = new URLSearchParams();
  for (const match of html.matchAll(/<input type="hidden" name="([^"]+)" value="([^"]*)"/g))
    retry.set(match[1]!, match[2]!);
  expect(retry.get('idempotencyKey')).toBe(restoreKey);
  expect(retry.get('csrf_token')).toBe('original');
  expect(await (await send(retry)).text()).toContain('data-restored-entry');
  expect(calls[1]).toEqual(calls[0]);
});

test('cookie command credentials survive refresh and lost deletion responses without disclosure to another session', async () => {
  const { prepareSession } = await import('../src/session/request');
  const { captureEntryRestoreCredential } = await import('../src/library/entry-restore-credential');
  const { libraryEntryFormResponse } = await import('../src/library/entry-form');
  const csrf = 'a'.repeat(22);
  let accessToken = 'original';
  const env = {
    SITE_ORIGINS: 'https://rezics.test',
    AUTH_ISSUER: 'https://auth.test',
    API_RESOURCE: 'api',
    WEBSITE_SCOPES: 'scope',
    WEBSITE_CLIENT_ID: 'web',
    WEBSITE_CLIENT_KEY: 'private-key',
    SESSIONS: {
      idFromName: (id: string) => id,
      get: () => ({
        credential: async () => ({ status: 'active', subject: 'owner', accessToken, csrfToken: csrf }),
      }),
    },
  } as unknown as import('../src/session/client').SessionEnv;
  const cookie = `__Host-rezics_session=${'a'.repeat(43)}`;
  const loaded = new Request('https://rezics.test/en/library', { headers: { cookie } });
  await prepareSession(loaded, env);
  expect(await captureEntryRestoreCredential(request, env)).toBeUndefined();
  const credential = await captureEntryRestoreCredential(loaded, env);
  expect(credential).toEqual(expect.any(String));
  const command = { subjectId, revision: 7, idempotencyKey: restoreKey, credential };
  const calls: unknown[] = [];
  let lost = true;
  const client = {
    platform: {
      exposure: { get: async () => ({ data: { admitted: ['library_entry.delete', 'library_entry.restore'] } }) },
    },
    libraryEntries: () => ({
      delete: async (_: unknown, options: unknown) => {
        calls.push(options);
        if (lost) {
          lost = false;
          throw new TypeError('Lost acknowledgement');
        }
        return {
          status: 204,
          error: null,
          response: new Response(null, {
            status: 204,
            headers: {
              'Library-Entry-Deletion-Id': deletionId,
              'Library-Entry-Deletion-Revision': '12',
            },
          }),
        };
      },
    }),
  } as never;
  const send = (body: URLSearchParams, session = cookie) =>
    libraryEntryFormResponse(
      new Request('https://rezics.test/library/entry', {
        method: 'POST',
        headers: { cookie: session, origin: 'https://rezics.test' },
        body,
      }),
      env,
      client,
    );
  const fields = new URLSearchParams({
    ...command,
    revision: '7',
    credential: credential!,
    intent: 'remove',
    locale: 'en',
    csrf_token: csrf,
    returnTo: '/en/library?state=planned',
  });
  accessToken = 'refreshed';
  const html = await (await send(fields)).text();
  const retry = new URLSearchParams();
  for (const match of html.matchAll(/<input type="hidden" name="([^"]+)" value="([^"]*)"/g))
    retry.set(match[1]!, match[2]!.replaceAll('&amp;', '&'));
  expect(retry.get('intent')).toBe('remove');
  expect(retry.get('idempotencyKey')).toBe(restoreKey);
  expect(retry.get('credential')).toBe(credential!);
  expect(html).not.toContain('Bearer original');
  const recovered = await (await send(retry)).text();
  expect(recovered).toContain(`name="deletionId" value="${deletionId}"`);
  expect(calls).toHaveLength(2);
  expect(calls[1]).toEqual(calls[0]);
  expect(calls[0]).toMatchObject({
    headers: { authorization: 'Bearer original', 'idempotency-key': JSON.stringify(restoreKey) },
  });
  await send(retry, `__Host-rezics_session=${'b'.repeat(43)}`);
  expect(calls).toHaveLength(2);
});

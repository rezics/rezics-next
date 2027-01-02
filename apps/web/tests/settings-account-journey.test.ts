import { SignInPrompt } from '../src/threads/write-prompts';
import { AccountsQueryProvider as QueryClientProvider } from './fixtures/accounts-composition';
import { expect, mock, test } from 'bun:test';
import { Window } from 'happy-dom';
import { settingsPreferencePage } from '../src/kernel/fake/settings-notifications';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { QueryClient } from '@tanstack/react-query';
import { createMemoryHistory, createRootRoute, createRouter, RouterProvider } from '@tanstack/react-router';
import { AccountSafetyCard } from '../src/settings/account-safety';
import { accountDataHref, accountSafetyLinks, securityHrefFromIssuer } from '../src/settings/account-safety-links';
import { SectionsNavigation, selectedSettingsSection, settingsSections } from '../src/settings/sections-navigation';
import { csrfTokenFromRequest, csrfTokenMatches, isAllowedSiteOrigin, newCsrfToken } from '../src/session/csrf';
import { createKernelClient } from '@rezics/client';
import { websiteEntryReturn } from '../src/session/return-target';
import type { SessionEnv } from '../src/session/client';
import { loadSettingsPage, type NotificationWriteResult } from '../src/settings/preferences';
import { createBrowserSettingsAmbient } from '../src/settings/adapters/ambient';
import { performanceAmbientTree } from './performance-ambient';

const settingsAmbient = createBrowserSettingsAmbient();

const hrefs = (html: string) => [...html.matchAll(/<a\b[^>]*href="([^"]*)"/g)].map((match) => match[1]!);
const account = (securityHref: string | null, csrfToken: string | null = newCsrfToken()) =>
  renderToStaticMarkup(
    performanceAmbientTree(
      createElement(AccountSafetyCard, { state: 'signed-in', securityHref, csrfToken, onReload() {} }),
    ),
  );

test('Phone and desktop users can navigate directly to every available settings section with truthful loading and admission states', () => {
  const sections = settingsSections({ notifications: true, verification: true });
  const html = renderToStaticMarkup(performanceAmbientTree(createElement(SectionsNavigation, { sections })));
  expect(hrefs(html)).toEqual([
    '#reading',
    '#shelf',
    '#display',
    '#feeds',
    '#search',
    '#notifications',
    '#watches',
    '#profile',
    '#public-activity',
    '#privacy',
    '#account',
    '#publishing',
    '#verification',
  ]);
  expect(html.match(/<ul aria-label=/g)).toHaveLength(4);
  expect(html.match(/aria-current="location"/g)).toHaveLength(1);
  expect(html).not.toContain(' hidden=""');
  for (const section of sections) {
    expect(selectedSettingsSection(sections, section.id, true)).toBe(section);
    const target = `/fr/settings#${section.id}`;
    expect(websiteEntryReturn(target)).toBe(target);
  }
  expect(selectedSettingsSection(sections, 'contribution-progress', false).id).toBe('account');
  expect(selectedSettingsSection(sections, 'trash', false).id).toBe('account');
  expect(selectedSettingsSection(sections, 'trash?ticket=private', false).id).toBe('reading');
  expect(selectedSettingsSection(sections, 'muted-discussions', false).id).toBe('watches');
  expect(selectedSettingsSection(sections, '', true).id).toBe('account');
  expect(selectedSettingsSection(sections, 'unknown', false).id).toBe('reading');
  expect(html).not.toContain('role="tab"');
  expect(html).not.toContain('role="menu"');
  const closed = settingsSections({
    notifications: false,
    verification: false,
    readingState: 'closed',
  });
  const pending = renderToStaticMarkup(
    performanceAmbientTree(createElement(SectionsNavigation, { sections: closed, admission: 'unknown' })),
  );
  expect(hrefs(pending)).toEqual([
    '#reading',
    '#shelf',
    '#display',
    '#feeds',
    '#search',
    '#watches',
    '#profile',
    '#public-activity',
    '#privacy',
    '#account',
    '#publishing',
  ]);
  expect(selectedSettingsSection(closed, 'privacy', false).id).toBe('privacy');
  for (const id of ['notifications', 'verification']) {
    expect(selectedSettingsSection(closed, id, false).id).toBe('reading');
  }
  expect(pending).toContain('role="status"');
  expect(closed[0]?.status).toBeTruthy();
  for (const readingState of ['preparing', 'unavailable'] as const) {
    const available = settingsSections({ notifications: false, verification: false, readingState });
    expect(available[0]?.status).toBeTruthy();
    expect(available[0]?.status).not.toBe(closed[0]?.status);
    expect(
      hrefs(renderToStaticMarkup(performanceAmbientTree(createElement(SectionsNavigation, { sections: available })))),
    ).toContain('#account');
  }
});

test('Account safety opens only the guides and fixed issuer destinations, without starting a device request', () => {
  const security = securityHrefFromIssuer('https://accounts.example.test:8443/oidc');
  expect(security).toBe('https://accounts.example.test:8443/security');
  expect(accountDataHref(security)).toBe('https://accounts.example.test:8443/data');
  const html = account(security);
  expect(hrefs(html)).toEqual([
    'https://accounts.example.test:8443/security',
    'https://accounts.example.test:8443/',
    'https://accounts.example.test:8443/developers',
    'https://handbook.rezics.dev/engineering/examples/agents/personal/',
    'https://handbook.rezics.dev/engineering/examples/agents/approval/',
    'https://accounts.example.test:8443/security#devices',
    'https://accounts.example.test:8443/account/delete',
  ]);
  expect([...html.matchAll(/<form\b[^>]*action="([^"]*)"/g)].map((match) => match[1])).toEqual(['/auth/sign-out']);
  expect(html).not.toContain('role="alert"');
  expect(html).not.toContain('account:delete');
  expect(html).not.toContain('access_token');
});

test.each([
  undefined,
  '',
  'not a URL',
  '//untrusted.example',
  'http://auth.example.test',
  'javascript:alert(1)',
  'ftp://auth.example.test',
  'https://user:password@auth.example.test',
  'https://auth.example.test?return_to=https://untrusted.example',
  'https://auth.example.test#fragment',
])('unusable issuer %s leaves security and deletion unavailable', (issuer) => {
  const security = securityHrefFromIssuer(issuer);
  expect(security).toBeNull();
  expect(accountDataHref(security)).toBeNull();
  const html = account(security);
  expect(hrefs(html)).toEqual([]);
  expect(html).toContain('role="status"');
  expect(html).toContain('action="/auth/sign-out"');
});

test('only the configured security page can supply the deletion origin; the BFF loopback exception stays local', () => {
  expect(accountSafetyLinks('https://accounts.example.test/security?return_to=https://untrusted.example')).toBeNull();
  expect(accountSafetyLinks('https://accounts.example.test/other')).toBeNull();
  expect(hrefs(account('https://accounts.example.test/security?account_id=someone'))).toEqual([]);
  expect(hrefs(account('https://accounts.example.test/security#devices'))).toEqual([]);
  expect(accountDataHref('https://accounts.example.test/security?account_id=someone')).toBeNull();
  expect(accountDataHref('https://accounts.example.test/other')).toBeNull();
  expect(accountSafetyLinks('http://auth.example.test/security')).toBeNull();
  expect(accountSafetyLinks('/security')).toBeNull();
  for (const host of ['localhost', '127.0.0.1', '[::1]']) {
    const security = securityHrefFromIssuer(`http://${host}:3001/auth`);
    expect(accountSafetyLinks(security)?.deletion).toBe(`http://${host}:3001/account/delete`);
  }
  expect(securityHrefFromIssuer('http://localhost.untrusted.example')).toBeNull();
});

test('Sign out remains a CSRF-protected POST and unavailable Auth configuration is visible without an invented destination', async () => {
  const token = newCsrfToken();
  const html = account(null, token);
  expect(html).toContain('method="post"');
  expect(html).toContain('action="/auth/sign-out"');
  expect(html).toContain(`name="csrf_token" value="${token}"`);
  expect(hrefs(html)).toEqual([]);
  const request = new Request('https://web.example.test/auth/sign-out', {
    method: 'POST',
    headers: { origin: 'https://web.example.test' },
    body: new URLSearchParams({ csrf_token: token }),
  });
  expect(csrfTokenMatches(token, await csrfTokenFromRequest(request))).toBe(true);
  expect(csrfTokenMatches(token, null)).toBe(false);
  expect(csrfTokenMatches(token, newCsrfToken())).toBe(false);
  expect(isAllowedSiteOrigin(request, request.headers.get('origin'), 'https://web.example.test')).toBe(true);
  expect(isAllowedSiteOrigin(request, 'https://untrusted.example', 'https://web.example.test')).toBe(false);
  const missingCsrf = account('https://accounts.example.test/security', null);
  expect(missingCsrf).toMatch(/<button[^>]*disabled=""[^>]*type="submit"|<button[^>]*type="submit"[^>]*disabled=""/);
  expect(missingCsrf).toContain('aria-describedby=');
  // A missing website CSRF token cannot disable navigation to Auth's own fresh-auth flows.
  expect(hrefs(missingCsrf)).toEqual(hrefs(account('https://accounts.example.test/security')));
});

test('signed-out entry uses the existing sign-in and return-to flow without exposing account actions', () => {
  const html = renderToStaticMarkup(
    performanceAmbientTree(
      createElement(AccountSafetyCard, { state: 'signed-out', SignInPrompt, returnTo: '/fr/settings#account' }),
    ),
  );
  expect(hrefs(html)).toEqual(['/auth/sign-in?return_to=%2Ffr%2Fsettings%23account']);
  expect(html).not.toContain('<form');
  expect(html).not.toContain('/account/delete');
});

test('the signed-out Settings account journey renders its real main content and sign-in continuation in the normal page composition, with no personal controls or fabricated session', async () => {
  // This reviews the fallback composition, not access to the guarded production route.
  mock.module('cloudflare:workers', () => ({ env: {} }));
  const [{ AppShell }, { DefaultReaderProvider }, { SettingsPageView }, { settingsContent }, { m }] = await Promise.all(
    [
      import('../src/shell/shell'),
      import('../src/shell/default-reader'),
      import('../src/settings/settings-page'),
      import('../src/settings/adapters/presentation'),
      import('../src/paraglide/messages.js'),
    ],
  );
  const queryClient = new QueryClient();
  const root = createRootRoute({
    component: () =>
      createElement(AppShell, {
        children: createElement(SettingsPageView, {
          page: { signedIn: false },
          csrfToken: null,
          content: settingsContent,
        }),
      }),
  });
  const router = createRouter({
    routeTree: root,
    history: createMemoryHistory({ initialEntries: ['/en/settings#account'] }),
  });
  try {
    await router.load();
    const html = renderToStaticMarkup(
      performanceAmbientTree(
        createElement(
          QueryClientProvider,
          { client: queryClient },
          createElement(DefaultReaderProvider, { children: createElement(RouterProvider, { router }) }),
        ),
      ),
    );
    expect(html.match(/<main\b/g)).toHaveLength(1);
    const main = html.match(/<main\b[^>]*>[\s\S]*?<\/main>/)?.[0];
    expect(main).toBeDefined();
    expect(main).toContain('id="main-content"');
    expect(main).toContain('tabindex="-1"');
    expect(main).not.toMatch(/<main[^>]*(?:hidden|aria-busy="true")/);
    expect(main).toMatch(new RegExp(`<h1\\b[^>]*>${m.settings_heading()}</h1>`));
    expect(main).toContain(m.settings_account_heading());
    expect(main).toContain(m.settings_account_sign_in_text());
    const markup = new Window();
    try {
      const root = markup.document.createElement('div');
      root.innerHTML = main!;
      const account = root.querySelector('h2#settings-account-heading')!.closest('section')!;
      expect(hrefs(account.outerHTML)).toEqual(['/auth/sign-in?return_to=%2Fen%2Fsettings%23account']);
      expect(root.querySelectorAll('a[href^="/auth/"]')).toHaveLength(1);
      expect(root.querySelectorAll('#search [role="switch"]')).toHaveLength(1);
      for (const control of root.querySelectorAll('[role="radio"], [role="radiogroup"], [role="switch"]')) {
        expect(control.closest('#search, #display [data-slot="editor-preferences"]')).not.toBeNull();
      }
    } finally {
      await markup.happyDOM.close();
    }
    for (const privateSection of [
      'reading',
      'notifications',
      'privacy',
      'verification',
      'profile',
      'public-activity',
    ]) {
      expect(main).not.toContain(`id="${privateSection}"`);
    }
    expect(main).not.toMatch(/<nav\b|<form\b|name="csrf_token"/);
    expect(html).not.toContain('/auth/sign-out');
    expect(html).not.toContain('/account/delete');
    expect(queryClient.getQueryData(['session'])).toBeUndefined();
    expect(queryClient.isFetching()).toBe(0);
  } finally {
    queryClient.clear();
  }
});

test('an unknown hydration session cannot mount a prepared account preference form, even with a seeded session cache', async () => {
  mock.module('cloudflare:workers', () => ({ env: {} }));
  const [{ SettingsPageView }, { settingsContent }, { sessionQuery }, { m }] = await Promise.all([
    import('../src/settings/settings-page'),
    import('../src/settings/adapters/presentation'),
    import('../src/session/query'),
    import('../src/paraglide/messages.js'),
  ]);
  const queryClient = new QueryClient();
  queryClient.setQueryData(sessionQuery.queryKey, { state: 'signed-in', subject: 'alice', csrfToken: 'current-alice' });
  const root = createRootRoute({
    component: () =>
      createElement(SettingsPageView, {
        page: {
          signedIn: true,
          accountId: 'alice',
          preferences: { spoilerLevel: 2, suitability: 'show', version: 77 },
          notifications: { reply: false, mention: true },
          csrfToken: 'loader-alice',
          securityHref: 'https://accounts.example.test/security',
        },
        csrfToken: 'current-alice',
        content: settingsContent,
      }),
  });
  const router = createRouter({ routeTree: root, history: createMemoryHistory({ initialEntries: ['/en/settings'] }) });
  try {
    await router.load();
    const html = renderToStaticMarkup(
      performanceAmbientTree(
        createElement(QueryClientProvider, { client: queryClient }, createElement(RouterProvider, { router })),
      ),
    );
    expect(html).toContain(m.settings_heading());
    expect(html).toContain(m.settings_sections_loading());
    expect(html).toContain(m.settings_display_heading());
    expect(html).not.toContain(m.settings_account_sign_in_text());
    expect(html).not.toMatch(/id="(?:reading|notifications|account)"|name="(?:expectedVersion|csrf_token)"/);
    expect(html).not.toContain('loader-alice');
    expect(html).not.toContain('current-alice');
    expect(queryClient.isFetching()).toBe(0);
  } finally {
    queryClient.clear();
  }
});

function accountSession(session: { credential: () => Promise<unknown>; signedIn?: () => Promise<unknown> }) {
  return {
    SITE_ORIGINS: 'https://site.example.test',
    AUTH_ISSUER: 'https://auth.example.test',
    API_RESOURCE: 'https://api.rezics.test',
    WEBSITE_SCOPES: 'openid account:read',
    WEBSITE_CLIENT_ID: 'settings-viewer',
    WEBSITE_CLIENT_KEY: 'unused-by-this-read',
    SESSIONS: { idFromName: (name: string) => name, get: () => session },
  } as unknown as Partial<SessionEnv>;
}

test('the account file contains only selected owner values and is withheld after session replacement', async () => {
  mock.module('cloudflare:workers', () => ({ env: {} }));
  const { loadAccountExport } = await import('../src/settings/account-export-data');
  const { default: preferences } = await import('../src/kernel/recorded/settings-preferences.json');
  const csrfToken = newCsrfToken();
  const accountId = 'immutable-account';
  const credential = { status: 'active', subject: accountId, accessToken: 'private-viewer-token', csrfToken };
  let current = { signedIn: true, subject: accountId, csrfToken };
  const env = accountSession({ credential: async () => credential, signedIn: async () => current });
  const paths: string[] = [];
  const request = () =>
    new Request('https://site.example.test/en/settings', {
      method: 'POST',
      headers: {
        cookie: `__Host-rezics_session=${'a'.repeat(43)}`,
        origin: 'https://site.example.test',
        'X-CSRF-Token': csrfToken,
      },
    });
  const read = (expected: string, status = 200) =>
    loadAccountExport(request(), env, { accountId: expected, categories: ['preferences'] }, (authorization) =>
      createKernelClient('https://kernel.example.test', {
        headers: { authorization },
        fetch: (async (input, init) => {
          const call = new Request(input, init);
          paths.push(new URL(call.url).pathname);
          expect(call.headers.get('authorization')).toBe('Bearer private-viewer-token');
          expect(init).toMatchObject({ cache: 'no-store', redirect: 'manual' });
          return Response.json({ ...preferences, accessToken: credential.accessToken, csrfToken }, { status });
        }) as typeof fetch,
      }),
    );
  expect(await read('another-account')).toEqual({ state: 'denied' });
  expect(paths).toEqual([]);
  const result = await read(accountId);
  if (result.state !== 'ready') throw new Error('Missing account file');
  expect(JSON.parse(result.json)).toEqual({
    format: 'rezics-account',
    version: 1,
    accountId,
    exportedAt: expect.any(String),
    privacy: 'private',
    fullExport: false,
    categories: ['preferences'],
    data: {
      preferences: {
        version: preferences.version,
        spoilerLevel: preferences.spoilerLevel,
        suitability: preferences.suitability,
        shelf: preferences.shelf,
        editor: preferences.editor,
        sidebar: preferences.sidebar,
        notifications: preferences.notifications,
      },
    },
  });
  expect(paths).toEqual(['/v1/accounts/immutable-account/preferences']);
  expect(await read(accountId, 202)).toEqual({ state: 'unavailable', categories: ['preferences'] });
  current = { ...current, csrfToken: newCsrfToken() };
  expect(await read(accountId)).toEqual({ state: 'denied' });
});

test('watch parts resume only unfinished kinds and never put native cursors or commands in the file', async () => {
  mock.module('cloudflare:workers', () => ({ env: {} }));
  const { parseAccountExport } = await import('../src/settings/account-export');
  const { loadAccountExport } = await import('../src/settings/account-export-data');
  const { default: preferences } = await import('../src/kernel/recorded/settings-preferences.json');
  const accountId = '01900000-0000-7000-8000-000000000001';
  const csrfToken = newCsrfToken();
  const credential = { status: 'active', subject: accountId, accessToken: 'private-owner', csrfToken };
  let current = { signedIn: true, subject: accountId, csrfToken };
  const env = accountSession({ credential: async () => credential, signedIn: async () => current });
  const reads: Array<[string, string | null]> = [];
  let preferenceReads = 0;
  let mode = 'normal';
  const client = (authorization: string) =>
    createKernelClient('https://kernel.example.test', {
      headers: { authorization },
      fetch: (async (input, init) => {
        const request = new Request(input, init);
        const url = new URL(request.url);
        expect(request.headers.get('authorization')).toBe('Bearer private-owner');
        if (url.pathname.endsWith('/preferences')) {
          preferenceReads++;
          return Response.json(preferences);
        }
        expect(url.pathname).toBe(`/v1/accounts/${accountId}/watches`);
        expect(url.searchParams.get('limit')).toBe('20');
        const kind = url.searchParams.get('kind')!;
        const cursor = url.searchParams.get('cursor');
        reads.push([kind, cursor]);
        if (mode === 'failure') return Response.json({ code: 'dependency_unavailable' }, { status: 503 });
        if (mode === 'stale') return Response.json({ code: 'invalid_cursor' }, { status: 400 });
        const page = cursor ? Number(cursor.slice('private-page-'.length)) : 0;
        const more = kind === 'thread' && page < 5;
        const items = Array.from({ length: more ? 20 : kind === 'thread' ? 1 : 0 }, (_, index) => {
          const id = '01900000-0000-7000-8000-' + String(10 + page * 20 + index).padStart(12, '0');
          return {
            id,
            kind,
            revision: 1,
            createdAt: '2026-11-03T10:00:00.000Z',
            state: 'unavailable',
            command: { watchId: id, kind, expectedRevision: 1 },
          };
        });
        return Response.json({
          viewer: { state: 'current', accountId },
          actions: { remove: 'available' },
          items,
          next: mode === 'loop' ? cursor : more ? `private-page-${page + 1}` : null,
        });
      }) as typeof fetch,
    });
  const run = (input: unknown, token = csrfToken) =>
    loadAccountExport(
      new Request('https://site.example.test/en/settings', {
        method: 'POST',
        headers: {
          cookie: `__Host-rezics_session=${'a'.repeat(43)}`,
          origin: 'https://site.example.test',
          'X-CSRF-Token': token,
        },
      }),
      env,
      parseAccountExport(input),
      client,
    );

  const first = await run({ accountId, categories: ['preferences', 'watches'] });
  if (first.state !== 'ready' || !first.next) throw new Error('Missing continuation');
  expect(first.next).toEqual({ part: 2, thread: 'private-page-5', publication: null });
  expect(reads).toHaveLength(6);
  expect(JSON.parse(first.json).data.watches.thread.items).toHaveLength(100);
  expect(JSON.parse(first.json).data.watches.thread.truncated).toBe(true);
  expect(first.json).not.toMatch(/private-page-|private-owner|command|csrfToken/);
  const resume = { accountId, categories: ['watches'], continuation: first.next };
  expect(() => parseAccountExport({ ...resume, categories: ['preferences', 'watches'] })).toThrow();
  for (const thread of [null, '', 'a'.repeat(4097)]) {
    expect(() => parseAccountExport({ ...resume, continuation: { ...first.next, thread } })).toThrow();
  }
  expect(await run(resume, newCsrfToken())).toEqual({ state: 'denied' });
  expect(await run({ ...resume, accountId: 'another' })).toEqual({ state: 'denied' });
  expect(reads).toHaveLength(6);

  mode = 'failure';
  expect(await run(resume)).toEqual({ state: 'unavailable', categories: ['watches'] });
  mode = 'normal';
  const last = await run(resume);
  if (last.state !== 'ready') throw new Error('Missing last part');
  expect(last.next).toBeNull();
  expect(reads.slice(6)).toEqual([
    ['thread', 'private-page-5'],
    ['thread', 'private-page-5'],
  ]);
  expect(preferenceReads).toBe(1);
  expect(last.json).not.toMatch(/private-page-|private-owner|command|csrfToken/);
  expect(JSON.parse(last.json)).toMatchObject({ part: 2, categories: ['watches'] });
  expect(JSON.parse(last.json).data).toEqual({
    watches: {
      thread: {
        items: [{ subscriptionId: expect.any(String), createdAt: expect.any(String), target: null }],
        truncated: false,
      },
    },
  });
  mode = 'stale';
  expect(await run(resume)).toEqual({ state: 'invalid_cursor' });
  mode = 'loop';
  expect(await run(resume)).toEqual({ state: 'invalid_cursor' });
  mode = 'normal';
  current = { ...current, csrfToken: newCsrfToken() };
  expect(await run(resume)).toEqual({ state: 'denied' });
});

test('the prepared preference loader carries only an established native account identity, including failures', async () => {
  let sessionUnavailable = false;
  let preferencesUnavailable = false;
  const paths: string[] = [];
  const client = createKernelClient('https://kernel.example.test', {
    fetch: (async (input, init) => {
      const request = new Request(input, init);
      paths.push(new URL(request.url).pathname);
      expect(request.headers.get('authorization')).toBe('Bearer current-viewer');
      if (preferencesUnavailable) throw new Error('Preferences unavailable');
      return Response.json({ spoilerLevel: 1, suitability: 'blur', version: 7 });
    }) as typeof fetch,
  });
  const env = accountSession({
    async credential() {
      if (sessionUnavailable) throw new Error('Session unavailable');
      return { status: 'active', subject: 'immutable-account', accessToken: 'current-viewer', csrfToken: 'current' };
    },
  });
  const request = () =>
    new Request('https://site.example.test/en/settings', {
      headers: { cookie: `__Host-rezics_session=${'a'.repeat(43)}` },
    });
  expect(await loadSettingsPage(client, request(), env)).toMatchObject({
    signedIn: true,
    accountId: 'immutable-account',
    preferences: { version: 7 },
  });
  preferencesUnavailable = true;
  expect(await loadSettingsPage(client, request(), env)).toMatchObject({
    signedIn: true,
    accountId: 'immutable-account',
    state: 'unavailable',
  });
  sessionUnavailable = true;
  expect(await loadSettingsPage(client, request(), env)).toMatchObject({ accountId: null, state: 'unavailable' });
  expect(paths).toEqual(['/v1/accounts/immutable-account/preferences', '/v1/accounts/immutable-account/preferences']);
});

test('account transitions fence late preference receipts, recovery reads and saves from retired sections', async () => {
  mock.module('cloudflare:workers', () => ({ env: {} }));
  const [{ accountPreferenceIO }, { NotificationEditor }, { readReading }, { sessionQuery }] = await Promise.all([
    import('../src/settings/settings-page'),
    import('../src/settings/notification-recovery'),
    import('../src/settings/reading-preferences'),
    import('../src/session/query'),
  ]);
  const client = new QueryClient();
  const confirmed: number[] = [];
  const writes: string[] = [];
  let mounted = true;
  const credential = () => {
    const session = client.getQueryData(sessionQuery.queryKey);
    return mounted && session?.state === 'signed-in' && session.subject === 'alice' ? session.csrfToken : null;
  };
  client.setQueryData(sessionQuery.queryKey, { state: 'signed-in', subject: 'alice', csrfToken: 'alice-current' });
  const receipt = Promise.withResolvers<NotificationWriteResult>();
  const readback = Promise.withResolvers<import('../src/settings/preferences').SettingsPage>();
  const io = accountPreferenceIO('alice', credential, (version) => confirmed.push(version), {
    read: () => readback.promise,
    saveReading: async (_input, token) => {
      writes.push(token);
      return { ok: true, preferences: { spoilerLevel: 2, suitability: 'show', version: 78 } };
    },
    saveNotifications: async (_input, token) => {
      writes.push(token);
      return receipt.promise;
    },
  });
  try {
    const old = new NotificationEditor(
      settingsPreferencePage({ reply: true, mention: true }, 77),
      io.notifications,
      settingsAmbient,
      false,
      () => 77,
      () => mounted,
    );
    const saving = old.edit('reply', false, 77);
    const reloading = readReading(io.reading, 77, settingsAmbient.timer);
    client.setQueryData(sessionQuery.queryKey, { state: 'signed-in', subject: 'bob', csrfToken: 'bob-current' });
    mounted = false;
    const notifications = { reply: false, mention: true };
    receipt.resolve({ ok: true, notifications, version: 78, page: settingsPreferencePage(notifications, 78) });
    // A read that finishes with another account's data cannot become Alice's recovery baseline.
    readback.resolve({
      signedIn: true,
      accountId: 'bob',
      preferences: { spoilerLevel: 0, suitability: 'blur', version: 100 },
      securityHref: null,
    });
    await saving;
    expect(old.snapshot().draft).toEqual({});
    expect(old.snapshot().currentAdvice).toBeNull();
    expect(await reloading).toEqual({ ok: false, reason: 'unavailable' });
    io.notifications.confirmed(999);
    expect(confirmed).toEqual([]);
    await old.restore(77);
    expect(
      await io.reading.save({ expectedVersion: 77, spoilerLevel: 2, idempotencyKey: crypto.randomUUID() }),
    ).toEqual({
      ok: false,
      reason: 'forbidden',
    });
    expect(writes).toEqual(['alice-current']);
    // Returning to the original subject does not revive an unmounted section's callbacks.
    client.setQueryData(sessionQuery.queryKey, { state: 'signed-in', subject: 'alice', csrfToken: 'alice-new' });
    io.notifications.confirmed(1_000);
    expect(confirmed).toEqual([]);
  } finally {
    client.clear();
  }
});

test('same-account recovery uses the current token and rejects unowned prepared readbacks without resetting the draft', async () => {
  mock.module('cloudflare:workers', () => ({ env: {} }));
  const [{ accountPreferenceIO }, { NotificationEditor }] = await Promise.all([
    import('../src/settings/settings-page'),
    import('../src/settings/notification-recovery'),
  ]);
  let token: string | null = 'current-token';
  let owner: string | null = 'alice';
  const tokens: string[] = [];
  const versions: number[] = [];
  const io = accountPreferenceIO(
    'alice',
    () => token,
    (version) => versions.push(version),
    {
      read: async () => ({
        signedIn: true,
        accountId: owner,
        preferences: { spoilerLevel: 1, suitability: 'blur', version: 8 },
        notifications: { reply: true, mention: true },
        page: settingsPreferencePage({ reply: true, mention: true }, 8),
        securityHref: null,
      }),
      saveReading: async () => ({ ok: false, reason: 'conflict' }),
      saveNotifications: async (_input, csrfToken) => {
        tokens.push(csrfToken);
        return { ok: false, reason: 'conflict' };
      },
    },
  );
  const editor = new NotificationEditor(
    settingsPreferencePage({ reply: true, mention: true }, 7),
    io.notifications,
    settingsAmbient,
  );
  await editor.edit('reply', false, 7);
  token = 'rotated-current-token';
  await editor.reload();
  expect(editor.snapshot()).toMatchObject({ phase: 'review', draft: { reply: false }, known: { version: 8 } });
  editor.useCurrent();
  expect(editor.snapshot()).toMatchObject({ phase: 'idle', draft: { reply: true } });
  await editor.edit('reply', false, 8);
  expect(tokens).toEqual(['current-token', 'rotated-current-token']);
  owner = null;
  await editor.reload();
  expect(editor.snapshot()).toMatchObject({ phase: 'failed', draft: { reply: false }, known: { version: 8 } });
  expect(versions).toEqual([8]);
  token = null;
  await editor.restore(8);
  expect(tokens).toHaveLength(2);
});

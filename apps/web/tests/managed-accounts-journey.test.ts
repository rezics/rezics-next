import { afterAll, beforeAll, expect, test } from 'bun:test';
import { createKernelClient } from '@rezics/client';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { installManagedModuleMocks } from './fixtures/managed-module-mocks';

// Paraglide reads the locale from the document URL only when a window exists before its runtime loads.
const { Window } = await import('happy-dom');
const window = new Window({ url: 'https://site.test/en/settings' });
const globals = {
  window,
  document: window.document,
  navigator: window.navigator,
  location: window.location,
  HTMLElement: window.HTMLElement,
  Element: window.Element,
  Node: window.Node,
  Document: window.Document,
  DocumentFragment: window.DocumentFragment,
  MutationObserver: window.MutationObserver,
  getComputedStyle: window.getComputedStyle.bind(window),
};
const previous = new Map(Object.keys(globals).map((key) => [key, Object.getOwnPropertyDescriptor(globalThis, key)]));
// Each file owns its globals while its tests run; test files load together in one process.
const install = () => {
  for (const [key, value] of Object.entries(globals))
    Object.defineProperty(globalThis, key, { configurable: true, writable: true, value });
};
install();
// The shared module mocks load before the settings modules, so no cached import keeps a different environment.
installManagedModuleMocks();
beforeAll(install);
const { failure, issuerPage, loadDetail, loadInventory, readCursors } = await import('../src/accounts/management/data');
const { AccountManagementPage, ManagedAccountsPage } = await import('../src/accounts/management/pages');
const { inventoryExample, detailExample, organization, human, automation, publisher } =
  await import('../src/accounts/management/story-api');
const { getLocale, locales, overwriteGetLocale } = await import('../src/paraglide/runtime.js');
const { m } = await import('../src/paraglide/messages.js');
const { isSignedInPath } = await import('../src/session/guard');
const { managedAccountHref } = await import('../src/settings/managed-accounts-read');
const { managedAccountsBackHref } = await import('../src/settings/managed-account-detail-read');

afterAll(() => {
  for (const [key, descriptor] of previous) {
    if (descriptor) Object.defineProperty(globalThis, key, descriptor);
    else Reflect.deleteProperty(globalThis, key);
  }
});

test('Settings directory/detail return preserves the locale and unrelated repeated query operands', () => {
  for (const locale of locales) {
    const directory = `/${locale}/settings?panel=compact&filter=a%2Bb&filter=c%26d#account`;
    const target = managedAccountHref(directory, organization.id);
    expect(managedAccountsBackHref(target)).toBe(directory);
    expect(managedAccountsBackHref(`${target.replace('#account', '')}&managedAccount=${human.id}#account`)).toBe(
      directory,
    );
  }
});

// Focused transport tests. Native and real served journey review runs at integration, not in this fixture.
test('management adapters use generated native paths and the current caller credential without a target identity override', async () => {
  const requests: Request[] = [];
  const client = createKernelClient('https://kernel.example.test', {
    fetch: (async (input, init) => {
      const request = new Request(input, init);
      requests.push(request);
      return Response.json(
        new URL(request.url).pathname.endsWith('/management') ? detailExample(organization.id) : inventoryExample(),
      );
    }) as typeof fetch,
  });
  const inventory = await loadInventory(client, 'Bearer current-viewer', {
    organizationsCursor: 'org-page',
    operatorsCursor: 'operator-page',
  });
  const detail = await loadDetail(client, 'Bearer current-viewer', organization.id, { membersCursor: 'member-page' });
  expect(inventory.state).toBe('ready');
  expect(detail.state).toBe('ready');
  expect(requests.map((request) => new URL(request.url).pathname)).toEqual([
    '/v1/me/managedAccounts',
    `/v1/accounts/${organization.id}/management`,
  ]);
  expect(new URL(requests[0]!.url).searchParams.get('organizationsCursor')).toBe('org-page');
  expect(new URL(requests[1]!.url).searchParams.get('membersCursor')).toBe('member-page');
  for (const request of requests) {
    expect(request.headers.get('authorization')).toBe('Bearer current-viewer');
    expect(request.method).toBe('GET');
    expect(request.body).toBeNull();
    expect(new URL(request.url).searchParams.has('requested_by')).toBe(false);
  }
});

test('membership reads stop at current rows, a wait, a changed viewer or the fourth window without moving responsibilities', async () => {
  const { loadManagedAccountDetail } = await import('../src/settings/adapters/accounts');
  const requests: URLSearchParams[] = [];
  let mode: 'current' | 'limit' | 'changed' | 'wait' | 'denied' | 'cycle' = 'current';
  const client = createKernelClient('https://kernel.example.test', {
    fetch: (async (input, init) => {
      const url = new URL(new Request(input, init).url);
      requests.push(url.searchParams);
      if (url.pathname.endsWith('/management')) {
        const value = detailExample(organization.id);
        if (!url.searchParams.has('membersCursor'))
          value.members = { state: 'ready', items: [], next: 'current holders' };
        else if (mode === 'denied') {
          value.members = { state: 'denied', items: [], next: null };
          value.responsibilities = null;
        }
        return Response.json(value);
      }
      const value = inventoryExample();
      if (mode === 'changed' && requests.length === 2) value.viewer = { state: 'current', account: automation };
      if (mode !== 'current' || requests.length === 1)
        value.organizations = {
          state: 'ready',
          items: [],
          next: mode === 'cycle' ? 'repeated' : String(requests.length),
        };
      return Response.json(value, { headers: mode === 'wait' ? { 'Retry-After': '30' } : {} });
    }) as typeof fetch,
  });
  for (const [scenario, count, expected] of [
    ['current', 2, 'ready'],
    ['limit', 4, 'ready'],
    ['changed', 2, 'unavailable'],
    ['wait', 1, 'ready'],
    ['cycle', 2, 'unavailable'],
  ] as const) {
    mode = scenario;
    requests.length = 0;
    const result = await loadInventory(
      client,
      'Bearer viewer',
      { operatorsCursor: 'operator page' },
      undefined,
      human.id,
    );
    expect(result.state).toBe(expected);
    expect(requests).toHaveLength(count);
    expect(requests.every((query) => query.get('operatorsCursor') === 'operator page')).toBe(true);
    if (result.state === 'ready')
      expect(result.value.organizations.next).toBe(mode === 'current' ? null : String(count));
  }
  mode = 'current';
  requests.length = 0;
  expect(await loadDetail(client, 'Bearer viewer', organization.id, {})).toMatchObject({
    state: 'ready',
    value: { members: detailExample(organization.id).members },
  });
  expect(requests.map((query) => query.get('membersCursor'))).toEqual([null, 'current holders']);
  mode = 'denied';
  requests.length = 0;
  const input = { viewerId: human.id, accountId: organization.id };
  expect(await loadManagedAccountDetail(client, 'Bearer viewer', input)).toMatchObject({
    ok: true,
    value: { members: { state: 'denied', items: [] }, responsibilities: null },
  });
  expect(requests.map((query) => query.get('membersCursor'))).toEqual([null, 'current holders']);
  requests.length = 0;
  await loadManagedAccountDetail(client, 'Bearer viewer', {
    ...input,
    section: 'responsibilities',
    cursor: 'operator page',
  });
  expect(requests.map((query) => Object.fromEntries(query))).toEqual([{ operatorsCursor: 'operator page' }]);
});

test('returning from detail restores only directory coordinates and keeps them out of the target read', async () => {
  const requests: Request[] = [];
  const client = createKernelClient('https://kernel.example.test', {
    fetch: (async (input, init) => {
      requests.push(new Request(input, init));
      return Response.json(detailExample(organization.id));
    }) as typeof fetch,
  });
  const cursors = readCursors({
    fromOrganizations: 'group +/&',
    fromOperators: 'software =?',
    membersCursor: 'roster',
    operatorsCursor: 'target',
    returnTo: 'https://example.test',
  });
  const page = await loadDetail(client, 'Bearer fixture', organization.id, cursors);
  expect(Object.fromEntries(new URL(requests[0]!.url).searchParams)).toEqual({
    membersCursor: 'roster',
    operatorsCursor: 'target',
  });
  const html = renderToStaticMarkup(
    createElement(AccountManagementPage, {
      page: { ...page, issuer: null, organizationsAvailable: false },
      cursors,
      retry() {},
    }),
  );
  expect(html).toContain(
    `href="/${getLocale()}/accounts?organizationsCursor=group+%2B%2F%26&amp;operatorsCursor=software+%3D%3F"`,
  );
  expect(html).toContain(
    `href="/${getLocale()}/accounts/${publisher.id}?fromOrganizations=group+%2B%2F%26&amp;fromOperators=software+%3D%3F"`,
  );
  expect(html).not.toContain('managedAccountVisit');
  expect(html).not.toContain('returnTo');
  expect(readCursors({ fromOrganizations: 'x'.repeat(4097), fromOperators: [] })).toEqual({});
});

test('denial and unavailable reads never become an empty successful inventory', async () => {
  for (const [status, expected] of [
    [403, 'denied'],
    [503, 'unavailable'],
    [401, 'signed-out'],
    [404, 'missing'],
  ] as const) {
    const client = createKernelClient('https://kernel.example.test', {
      fetch: (async () => Response.json({ code: 'forbidden' }, { status })) as typeof fetch,
    });
    expect(await loadInventory(client, 'Bearer current-viewer', {})).toEqual({ state: expected });
  }
  expect(failure(503, { code: 'membership_inverse_incomplete' })).toEqual({ state: 'preparing' });
});

test('issuer links retain the two supported page profiles and account routes are private in every launch locale', () => {
  expect(issuerPage('https://auth.example.test', '/organizations/new')).toBe(
    'https://auth.example.test/organizations/new',
  );
  expect(issuerPage('https://auth.example.test', '/account/delete')).toBe('https://auth.example.test/account/delete');
  expect(issuerPage('javascript:alert(1)', '/account/delete')).toBeNull();
  expect(issuerPage('https://secret@auth.example.test', '/account/delete')).toBeNull();
  for (const locale of ['en', 'zh-Hant', 'zh-Hans', 'ja', 'ko', 'de', 'fr', 'es']) {
    expect(isSignedInPath(`/${locale}/accounts`)).toBe(true);
    expect(isSignedInPath(`/${locale}/accounts/${organization.id}`)).toBe(true);
    expect(isSignedInPath(`/${locale}/organizations/${organization.id}`)).toBe(true);
  }
  expect(readCursors({ operatorsCursor: 'next', membersCursor: 'x'.repeat(4097), requested_by: 'foreign' })).toEqual({
    operatorsCursor: 'next',
  });
});

test('Legacy account and organization management reaches the current selected Settings target without inferring permission or another fetch', async () => {
  const previousLocale = getLocale;
  const requests: Request[] = [];
  const targets = [
    detailExample(human.id),
    detailExample(automation.id),
    detailExample(organization.id),
    {
      ...detailExample(organization.id),
      role: 'member' as const,
      members: { state: 'denied' as const, items: [], next: null },
      responsibilities: null,
    },
  ];
  try {
    for (const value of targets) {
      const client = createKernelClient('https://kernel.example.test', {
        fetch: (async (input, init) => {
          requests.push(new Request(input, init));
          return Response.json(value);
        }) as typeof fetch,
      });
      const page = await loadDetail(client, 'Bearer current-viewer', value.account.id, {});
      const requestCount = requests.length;
      for (const locale of locales) {
        overwriteGetLocale(() => locale);
        const html = renderToStaticMarkup(
          createElement(AccountManagementPage, {
            page: { ...page, issuer: 'https://auth.example.test', organizationsAvailable: null },
            retry() {},
          }),
        );
        // Exactly one selector, with no permission, operation or caller context attached.
        expect(html.match(/href="[^"]*\?managedAccount=[^"]*"/g)).toEqual([
          `href="/${locale}/settings?managedAccount=${encodeURIComponent(value.account.id)}#account"`,
        ]);
        expect(html).toContain(m.managed_options());
        expect(html).toContain(m.managed_operation_status());
        expect(html.includes('https://auth.example.test/account/delete')).toBe(value.self);
        if (value.members.state === 'denied') expect(html).toContain(m.managed_holders_denied());
        expect(html).not.toContain('current-viewer');
        expect(requests).toHaveLength(requestCount);
      }
      const request = requests.at(-1)!;
      expect(request.method).toBe('GET');
      expect(request.url).toBe(`https://kernel.example.test/v1/accounts/${value.account.id}/management`);
      expect(request.body).toBeNull();
    }
    for (const status of [401, 403, 404, 503]) {
      const client = createKernelClient('https://kernel.example.test', {
        // Even a response carrying fixture identity must not yield a target after a denied read.
        fetch: (async () =>
          Response.json({ ...detailExample(organization.id), code: 'forbidden' }, { status })) as typeof fetch,
      });
      const page = await loadDetail(client, 'Bearer current-viewer', organization.id, {});
      for (const locale of locales) {
        overwriteGetLocale(() => locale);
        const html = renderToStaticMarkup(createElement(AccountManagementPage, { page, retry() {} }));
        expect(html).not.toContain('managedAccount=');
        expect(html).not.toContain(organization.id);
        expect(html).not.toContain(m.managed_options());
      }
    }
  } finally {
    overwriteGetLocale(previousLocale);
  }
});

test('current native inventory and detail DTOs retain viewer and navigation and expose only native-admitted management entries', async () => {
  const { loadManagedAccounts } = await import('../src/settings/managed-accounts-read');
  const { loadManagedAccountDetail } = await import('../src/settings/adapters/accounts');
  const { projectManagedAuthNavigation } = await import('../src/accounts/management/auth-navigation');
  const value = inventoryExample();
  value.viewer = { state: 'current', account: human };
  value.organizations.items[0]!.navigation = { state: 'admitted' };
  value.responsibilities.items[0]!.navigation = { state: 'unavailable' };
  value.responsibilities.items[1]!.navigation = { state: 'concealed' };
  const detail = detailExample(organization.id);
  detail.responsibilities!.items[0]!.navigation = { state: 'unavailable' };
  const client = createKernelClient('https://kernel.example.test', {
    fetch: (async (input) => Response.json(String(input).endsWith('/management') ? detail : value)) as typeof fetch,
  });
  const inventory = await loadManagedAccounts(client, 'Bearer fixture', human.id, {});
  expect(inventory.ok).toBe(true);
  if (!inventory.ok) throw new Error('native inventory rejected');
  expect(inventory.page.viewer).toEqual(value.viewer);
  expect(inventory.page.responsibilities.items[0]!.navigation).toEqual({ state: 'unavailable' });
  const selected = await loadManagedAccountDetail(client, 'Bearer fixture', {
    viewerId: human.id,
    accountId: organization.id,
  });
  expect(selected.ok).toBe(true);
  if (!selected.ok) throw new Error('native detail rejected');
  expect(selected.value.responsibilities).toEqual(detail.responsibilities);
  const html = renderToStaticMarkup(
    createElement(ManagedAccountsPage, {
      page: { state: 'ready', value, issuer: 'http://127.0.0.1:4200', organizationsAvailable: true },
      retry() {},
    }),
  );
  expect(html).toContain(`/${getLocale()}/organizations/${organization.id}`);
  expect(html).not.toContain(`/${getLocale()}/accounts/${automation.id}`);
  expect(html).toContain('http://127.0.0.1:4200/automated/new');
  expect(html).toContain('http://127.0.0.1:4200/automated/open');
  const software = detailExample(publisher.id);
  const authNavigation = projectManagedAuthNavigation(
    {
      state: 'ready',
      operations: [
        {
          operationId: 'auth.operator.transfer',
          action: 'account:manage',
          resource: { route: 0, id: organization.id },
        },
      ],
    },
    software,
    human.id,
    { AUTH_ISSUER: 'http://127.0.0.1:4200', AUTH_MANAGEMENT_PAGE_ROUTES: '["/operators/transfer"]' },
  );
  const target = renderToStaticMarkup(
    createElement(AccountManagementPage, {
      page: {
        state: 'ready',
        value: software,
        issuer: 'http://127.0.0.1:4200',
        organizationsAvailable: null,
        authNavigation,
      },
      retry() {},
    }),
  );
  expect(target).toContain(`http://127.0.0.1:4200/operators/transfer?accountId=${publisher.id}`);
  expect(target).not.toContain('account:read');
});

test('an organization owner needs the exact native management action on that organization to open its console', async () => {
  const { projectManagedAuthNavigation } = await import('../src/accounts/management/auth-navigation');
  const env = { AUTH_ISSUER: 'https://auth.test', AUTH_MANAGEMENT_PAGE_ROUTES: '["/developers"]' };
  const entry = {
    operationId: 'auth.organization.apps',
    action: 'account:manage',
    resource: { id: organization.id, route: 0 },
  };
  const owner = detailExample(organization.id);
  const project = (operations: unknown[], detail = owner, deployment = env) =>
    projectManagedAuthNavigation({ state: 'ready', operations }, detail, human.id, deployment).actions.apps;
  expect(project([entry])).toEqual({
    state: 'available',
    href: `https://auth.test/developers?organization_id=${organization.id}`,
  });
  expect(project([entry], { ...owner, role: 'member' }).state).toBe('denied');
  expect(project([entry], owner, { ...env, AUTH_MANAGEMENT_PAGE_ROUTES: '[]' }).state).toBe('unavailable');
  for (const operations of [
    [],
    [entry, entry],
    [{ ...entry, action: 'organization:membership' }],
    [{ ...entry, operationId: 'auth.operator.transfer' }],
    [{ ...entry, resource: { id: human.id, route: 0 } }],
    [{ ...entry, resource: { id: organization.id, route: 1 } }],
  ])
    expect(project(operations).state).not.toBe('available');
});

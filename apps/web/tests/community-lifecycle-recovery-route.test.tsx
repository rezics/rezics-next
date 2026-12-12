import { afterAll, afterEach, expect, mock, spyOn, test } from 'bun:test';
import { dirname } from 'node:path';
import { getByRole, queryByRole } from '@testing-library/dom';
import { act } from 'react';
import * as start from '../.storybook/react-start';
import type { ContainerTarget, LifecycleRead } from '../src/community/container-lifecycle';

mock.module('@tanstack/react-start', () => start);
mock.module('@tanstack/react-start/server', () => start);
mock.module('cloudflare:workers', () => ({ env: {} }));

const { Window } = await import(
  Bun.resolveSync('happy-dom', dirname(Bun.resolveSync('@puckeditor/core', import.meta.dir)))
);
const browser = new Window({ url: 'https://site.test/en/' });
const globals = {
  window: browser,
  document: browser.document,
  navigator: browser.navigator,
  HTMLElement: browser.HTMLElement,
  HTMLButtonElement: browser.HTMLButtonElement,
  Element: browser.Element,
  Node: browser.Node,
  Document: browser.Document,
  DocumentFragment: browser.DocumentFragment,
  MutationObserver: browser.MutationObserver,
  ResizeObserver: browser.ResizeObserver,
  scrollTo: browser.scrollTo.bind(browser),
  getComputedStyle: browser.getComputedStyle.bind(browser),
  requestAnimationFrame: browser.requestAnimationFrame.bind(browser),
  cancelAnimationFrame: browser.cancelAnimationFrame.bind(browser),
  IS_REACT_ACT_ENVIRONMENT: true,
};
const previous = new Map(Object.keys(globals).map((key) => [key, Object.getOwnPropertyDescriptor(globalThis, key)]));
for (const [key, value] of Object.entries(globals))
  Object.defineProperty(globalThis, key, { configurable: true, writable: true, value });

const { createRoot } = await import('react-dom/client');
const { QueryClient, QueryClientProvider } = await import('@tanstack/react-query');
const { createMemoryHistory, createRootRouteWithContext, createRouter, Outlet, RouterProvider } =
  await import('@tanstack/react-router');
const { Route } = await import('../src/routes/my/communities.$kind.$id.recovery');
const actions = await import('../src/community/container-lifecycle-recovery-actions');
const { sessionQuery } = await import('../src/session/query');
const { isSignedInPath, requireSignedIn } = await import('../src/session/guard');
const { m } = await import('../src/paraglide/messages.js');
const { deLocalizeUrl, localizeUrl, setLocale } = await import('../src/paraglide/runtime.js');

const realm = { kind: 'realm', id: '0192f3a0-6c1e-7b2a-9d4e-000000000002' } as const;
const head = '0192f3a0-6c1e-7b2a-9d4e-000000000003';
const version = '9007199254740993';
const nextVersion = '9007199254740994';
const owner = { state: 'signed-in', subject: 'account-a', csrfToken: 'csrf-a' } as const;
const other = { state: 'signed-in', subject: 'account-b', csrfToken: 'csrf-b' } as const;
const denied = { kind: 'unavailable' } as const;

const read = spyOn(actions, 'readContainerRecovery');
const restore = spyOn(actions, 'restoreContainerRecovery');
const destination = spyOn(actions, 'readContainerRecoveryDestination');

function removed(target: ContainerTarget, mayRestore = true): LifecycleRead {
  return {
    kind: 'ready',
    snapshot: {
      target,
      head,
      version,
      state: 'removed',
      contextId: null,
      actions: mayRestore ? ['restore'] : [],
    },
  };
}

async function settle() {
  await act(async () => {
    await new Promise<void>((resolve) => setTimeout(resolve, 0));
  });
}

async function until(condition: () => boolean) {
  for (let turn = 0; turn < 40; turn++) {
    if (condition()) return;
    await settle();
  }
  expect(condition()).toBe(true);
}

async function mount(target: ContainerTarget) {
  setLocale('en', { reload: false });
  const href = `/en/my/communities/${target.kind}/${target.id}/recovery`;
  browser.history.replaceState({}, '', href);
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  client.setQueryData(sessionQuery.queryKey, owner);
  const rootRoute = createRootRouteWithContext<{
    queryClient: InstanceType<typeof QueryClient>;
    credentialMode: 'session';
  }>()({ component: Outlet });
  const path = '/my/communities/$kind/$id/recovery';
  Route.update({ id: path, path, getParentRoute: () => rootRoute } as never);
  const router = createRouter({
    routeTree: rootRoute.addChildren([Route]),
    context: { queryClient: client, credentialMode: 'session' },
    history: createMemoryHistory({ initialEntries: [href] }),
    rewrite: { input: ({ url }) => deLocalizeUrl(url).href, output: ({ url }) => localizeUrl(url).href },
    defaultPendingMinMs: 0,
  });
  await router.load();
  // The private route guard runs on the cold load. Lifecycle advice begins only after the browser mount.
  expect(read).not.toHaveBeenCalled();
  const host = document.createElement('main');
  document.body.append(host);
  const root = createRoot(host);
  await act(async () => {
    root.render(
      <QueryClientProvider client={client}>
        <RouterProvider router={router} />
      </QueryClientProvider>,
    );
  });
  return {
    host,
    client,
    async close() {
      await act(async () => root.unmount());
      client.clear();
      host.remove();
    },
  };
}

afterEach(() => {
  read.mockReset();
  restore.mockReset();
  destination.mockReset();
});

afterAll(() => {
  read.mockRestore();
  restore.mockRestore();
  destination.mockRestore();
  browser.happyDOM.abort();
  for (const [key, descriptor] of previous) {
    if (descriptor) Object.defineProperty(globalThis, key, descriptor);
    else Reflect.deleteProperty(globalThis, key);
  }
});

test('a signed-out visit returns to the exact localized recovery address after sign-in', async () => {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  client.setQueryData(sessionQuery.queryKey, { state: 'signed-out', csrfToken: null });
  const href = `/zh-Hant/my/communities/realm/${realm.id}/recovery`;
  try {
    expect(isSignedInPath(href)).toBe(true);
    expect(Route.options.beforeLoad).toBe(requireSignedIn);
    await expect(
      requireSignedIn({ context: { queryClient: client }, location: { publicHref: href } }),
    ).rejects.toMatchObject({ options: { href: `/auth/sign-in?return_to=${encodeURIComponent(href)}` } });
    expect(read).not.toHaveBeenCalled();
  } finally {
    client.clear();
  }
});

test('only a Realm has a recovery address', () => {
  const loader = Route.options.loader;
  if (typeof loader !== 'function') throw new Error('Missing recovery loader');
  expect(() => loader({ params: { kind: 'space', id: realm.id } } as never)).toThrow();
});

test('a fresh signed-in visit restores the exact Realm version and receives the verified page link', async () => {
  const target = realm;
  const href = `/en/realms/${realm.id}`;
  read.mockResolvedValue(removed(target));
  restore.mockImplementation(async () => {
    read.mockResolvedValue({
      kind: 'ready',
      snapshot: { target, head, version: nextVersion, state: 'active', contextId: null, actions: [] },
    });
    return { kind: 'confirmed', target, action: 'restore', head, contextId: null };
  });
  destination.mockResolvedValue({ kind: 'available', target, contextId: null, href });
  const page = await mount(target);
  try {
    const restoreButton = () => queryByRole(page.host, 'button', { name: m.container_lifecycle_restore() });
    await until(() => !!restoreButton());
    expect(getByRole(page.host, 'heading', { name: m.rw_claims_recovery() })).toBeTruthy();
    expect(page.host.textContent).toContain(m.container_lifecycle_removed_state());
    expect(page.host.textContent).toContain(realm.id);
    expect(getByRole(page.host, 'link', { name: m.realms_heading() }).getAttribute('href')).toBe('/en/realms');
    expect(read.mock.calls[0]?.[0]).toMatchObject({ data: { target, expectedReader: owner.subject } });
    expect(new Headers(read.mock.calls[0]?.[0].headers).get('X-CSRF-Token')).toBe(owner.csrfToken);
    expect(destination).not.toHaveBeenCalled();
    await act(async () => restoreButton()!.click());
    expect(restore).not.toHaveBeenCalled();
    const cancel = getByRole(page.host, 'button', { name: m.container_lifecycle_cancel() });
    expect(document.activeElement).toBe(cancel);
    expect(restoreButton()).toBeNull();
    await act(async () => cancel.click());
    expect(document.activeElement).toBe(restoreButton());
    await act(async () => restoreButton()!.click());
    await act(async () => getByRole(page.host, 'button', { name: m.container_lifecycle_confirm() }).click());
    await until(() => !!queryByRole(page.host, 'link', { name: m.container_lifecycle_open() }));
    expect(restore).toHaveBeenCalledTimes(1);
    expect(page.host.textContent).toContain(m.container_lifecycle_restored());
    expect(queryByRole(page.host, 'button', { name: m.container_lifecycle_review() })).toBeNull();
    expect(restore.mock.calls[0]?.[0]).toMatchObject({
      data: {
        expectedReader: owner.subject,
        intent: {
          target,
          action: 'restore',
          expectedHead: head,
          expectedVersion: version,
          idempotencyKey: expect.any(String),
          contextId: null,
        },
      },
    });
    expect(new Headers(restore.mock.calls[0]?.[0].headers).get('X-CSRF-Token')).toBe(owner.csrfToken);
    expect(destination.mock.calls[0]?.[0]).toMatchObject({
      data: { target, restored: { head, version: nextVersion }, expectedReader: owner.subject },
    });
    expect(getByRole(page.host, 'link', { name: m.container_lifecycle_open() }).getAttribute('href')).toBe(href);
  } finally {
    await page.close();
  }
});

for (const [label, result] of [
  ['denied', denied],
  ['expired', removed(realm, false)],
  [
    'unexpected removal advice',
    {
      kind: 'ready',
      snapshot: { target: realm, head, version, contextId: null, state: 'active', actions: ['remove'] },
    },
  ],
] as const) {
  test(`a ${label} cold visit offers no restore or destination`, async () => {
    read.mockResolvedValue(result);
    const page = await mount(realm);
    try {
      await until(() => read.mock.calls.length > 0);
      await settle();
      expect(queryByRole(page.host, 'button', { name: m.container_lifecycle_restore() })).toBeNull();
      expect(queryByRole(page.host, 'link', { name: m.container_lifecycle_open() })).toBeNull();
      expect(restore).not.toHaveBeenCalled();
      expect(destination).not.toHaveBeenCalled();
      if (label === 'expired') expect(page.host.textContent).toContain(m.container_lifecycle_read_only());
      else {
        expect(page.host.textContent).not.toContain(m.container_lifecycle_removed_state());
        expect(page.host.textContent).not.toContain(realm.id);
        expect(page.host.textContent).toContain(m.rw_claims_recovery_unavailable());
      }
      expect(queryByRole(page.host, 'button', { name: m.container_lifecycle_remove() })).toBeNull();
    } finally {
      await page.close();
    }
  });
}

test('a deferred lifecycle read from the previous account cannot publish restore advice', async () => {
  let settleOldRead!: (result: LifecycleRead) => void;
  const previousRead = new Promise<LifecycleRead>((resolve) => (settleOldRead = resolve));
  read.mockImplementation(({ data }) =>
    data.expectedReader === owner.subject ? previousRead : Promise.resolve(denied),
  );
  const page = await mount(realm);
  try {
    await until(() => read.mock.calls.length > 0);
    await act(async () => {
      page.client.setQueryData(sessionQuery.queryKey, other);
    });
    await until(() => read.mock.calls.some(([call]) => call.data.expectedReader === other.subject));
    await act(async () => settleOldRead(removed(realm)));
    expect(queryByRole(page.host, 'button', { name: m.container_lifecycle_restore() })).toBeNull();
    expect(page.host.textContent).not.toContain(m.container_lifecycle_removed_state());
    expect(restore).not.toHaveBeenCalled();
    expect(destination).not.toHaveBeenCalled();
  } finally {
    settleOldRead(denied);
    await page.close();
  }
});

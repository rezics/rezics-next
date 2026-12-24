import { expect, test } from 'bun:test';
import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  isRedirect,
  RouterProvider,
} from '@tanstack/react-router';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { UnavailableAccountAction } from '../src/shell/top-bar';
import { loadPrivatePage, SessionUnavailablePrompt } from '../src/session/private-page';
import { requirePrivatePageAccess } from '../src/session/guard';
import { SessionUnavailableError } from '../src/session/unavailable';
import { m } from '../src/paraglide/messages.js';

test('a private read that loses session authority becomes a typed shared failure', async () => {
  const access = { state: 'signed-in' as const, signInHref: '/auth/sign-in?return_to=%2Fen%2Flibrary' };
  await expect(
    loadPrivatePage(access, () => Promise.reject({ problem: { code: 'session_unavailable' } })),
  ).rejects.toBeInstanceOf(SessionUnavailableError);
  await expect(loadPrivatePage(access, () => Promise.reject(new Error('reader bug')))).rejects.toThrow('reader bug');
});

test('known signed-out private visitors keep the established sign-in redirect', async () => {
  const path = '/en/library?tab=recent';
  const signInHref = `/auth/sign-in?return_to=${encodeURIComponent(path)}`;
  const queryClient = {
    ensureQueryData: async () => ({ state: 'signed-out', csrfToken: null }),
    getQueryState: () => ({
      status: 'success',
      fetchStatus: 'idle',
      isInvalidated: false,
      data: { state: 'signed-out', csrfToken: null },
    }),
  };
  let failure: unknown;
  try {
    await requirePrivatePageAccess({
      context: { queryClient } as never,
      location: { publicHref: path },
    });
  } catch (error) {
    failure = error;
  }
  expect(isRedirect(failure)).toBe(true);
  expect(failure).toMatchObject({ options: { href: signInHref, statusCode: 302, reloadDocument: true } });
});

test('failed or retired session observations cannot admit a private route', async () => {
  const staleReader = { state: 'signed-in', subject: 'reader-1', csrfToken: 'token-1' };
  for (const queryState of [
    { status: 'error', fetchStatus: 'idle', isInvalidated: false, data: staleReader },
    { status: 'success', fetchStatus: 'fetching', isInvalidated: false, data: staleReader },
    { status: 'success', fetchStatus: 'idle', isInvalidated: true, data: staleReader },
  ]) {
    const queryClient = {
      ensureQueryData: async () => staleReader,
      getQueryState: () => queryState,
    };
    await expect(
      requirePrivatePageAccess({ context: { queryClient } as never, location: { publicHref: '/en/library' } }),
    ).rejects.toBeInstanceOf(SessionUnavailableError);
  }
});

test('the shell names the sign-in link when the account is unavailable', () => {
  const account = renderToStaticMarkup(
    createElement(UnavailableAccountAction, { signIn: '/auth/sign-in?return_to=%2Fen%2Flibrary' }),
  );
  expect(account).toContain('role="status"');
  expect(account).toContain(m.shell_account_unavailable());
  expect(account).toContain('href="/auth/sign-in?return_to=%2Fen%2Flibrary"');
  expect(account).toContain(`aria-label="${m.account_sign_in()}"`);
});

test('private session recovery offers Home and sign-in without replaying a private search or fragment', async () => {
  const parent = createRootRoute();
  const route = createRoute({
    getParentRoute: () => parent,
    path: '/en/settings',
    component: () => <SessionUnavailablePrompt />,
  });
  const router = createRouter({
    routeTree: parent.addChildren([route]),
    history: createMemoryHistory({ initialEntries: ['/en/settings?managedAccount=private-account#credentials'] }),
  });
  await router.load();
  const html = renderToStaticMarkup(<RouterProvider router={router} />);
  expect(html).toContain(m.dependency_unavailable_heading());
  expect(html).toContain('href="/en"');
  expect(html).toContain('href="/auth/sign-in?return_to=%2Fen%2Fsettings"');
  expect(html).toContain('href="/en/settings"');
  expect(html).not.toContain('private-account');
  expect(html).not.toContain('#credentials');
});

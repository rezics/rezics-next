import { useLayoutEffect, useMemo, useState } from 'react';
import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  Outlet,
  RouterProvider,
} from '@tanstack/react-router';
import { Route, SignInPage } from '../../../routes/login';
import { observeLocaleComponent } from '../../../locale-observation';
import { AuthShell } from '../../../frame';
import type { LoginReturnHistory } from '../../../login-return';
import { m } from '../../../paraglide/messages.js';
import { button, fill, waitFor } from '../../support/auth-story';

export default {
  title: 'Account/Sign In/Sign-in Return',
  id: 'pages-account-sign-in-return',
};

type Mode = 'dispatched' | 'read-failure' | 'keyboard';
// Mounted route fixtures. They demonstrate presentation; browser/native acceptance is deferred.
function Page({ mode, records }: { mode: Mode; records?: LoginReturnHistory }) {
  const [installed, setInstalled] = useState(false);
  const router = useMemo(() => {
    const parent = createRootRoute({
      component: () => (
        <AuthShell>
          <Outlet />
        </AuthShell>
      ),
    });
    const login = createRoute({
      getParentRoute: () => parent,
      path: '/login',
      component: observeLocaleComponent(
        records ? () => <SignInPage initialHistory={records} /> : Route.options.component!,
      ),
    });
    return createRouter({
      history: createMemoryHistory({ initialEntries: ['/login?return_to=%2Fsecurity'] }),
      routeTree: parent.addChildren([login]),
    });
  }, [records]);
  useLayoutEffect(() => {
    const original = globalThis.fetch;
    let reads = 0;
    globalThis.fetch = (async (input, init) => {
      if (input === '/signin/page') {
        if (++reads > 1 && mode === 'read-failure') return Response.json({ error: 'unavailable' }, { status: 503 });
        return Response.json({
          methods: { password: true, passkey: false },
          viewer:
            mode === 'keyboard'
              ? { kind: 'signed-in', account_id: 'story', email: 'reader@example.test' }
              : { kind: 'signed-out' },
          continuation: { href: '/security', requires_sign_in: false },
        });
      }
      if (input === '/signin') {
        if (records) return Response.json({ error: 'invalid_credentials' }, { status: 401 });
        queueMicrotask(() => window.dispatchEvent(new Event('pagehide')));
        return new Promise<Response>(() => {});
      }
      return original(input, init);
    }) as typeof fetch;
    setInstalled(true);
    return () => {
      globalThis.fetch = original;
    };
  }, [mode, records]);
  return installed ? <RouterProvider router={router} /> : null;
}
const interrupt = async (canvas: HTMLElement) => {
  await waitFor(() => canvas.querySelector('#login-password'));
  fill(canvas.querySelector<HTMLInputElement>('#login-email')!, 'reader@example.test');
  fill(canvas.querySelector<HTMLInputElement>('#login-password')!, 'story-password');
  await waitFor(() => canvas.querySelector<HTMLInputElement>('#login-password')?.value === 'story-password');
  button(canvas, m.auth_login_heading())!.click();
  await waitFor(() => canvas.textContent?.includes(m.auth_login_return_heading()));
};
export const PagehideAfterDispatch = {
  render: () => <Page mode="dispatched" />,
  play: async ({ canvasElement }: { canvasElement: HTMLElement }) => interrupt(canvasElement),
};
export const RepeatedNativeReadFailure = {
  render: () => <Page mode="read-failure" />,
  play: async ({ canvasElement }: { canvasElement: HTMLElement }) => {
    await interrupt(canvasElement);
    window.dispatchEvent(new PageTransitionEvent('pageshow', { persisted: true }));
    (await waitFor(() => button(canvasElement, m.auth_login_page_retry())))!.click();
    await waitFor(() => button(canvasElement, m.auth_login_page_retry()));
  },
};
export const KeyboardMethodSwitching = {
  render: () => <Page mode="keyboard" />,
  play: async ({ canvasElement }: { canvasElement: HTMLElement }) => {
    const change = (await waitFor(() => button(canvasElement, m.auth_login_switch_account())))!;
    change.focus();
    change.click();
    const email = (await waitFor(() => canvasElement.querySelector<HTMLInputElement>('#login-email')))!;
    email.focus();
    fill(email, 'reader@example.test');
    canvasElement.querySelector<HTMLInputElement>('#login-password')!.focus();
    button(canvasElement, m.auth_login_heading())!.focus();
  },
};

function historical(...records: LoginReturnHistory) {
  return { render: () => <Page mode="dispatched" records={records} /> };
}
export const ExplicitButtonBeforeDispatch = historical({ method: 'passkey', phase: 'options' });
export const BrowserAutofillBeforeDispatch = historical({ method: 'autofill', phase: 'prompt' });
export const SuccessBeforeReadRetirement = historical({ method: 'passkey', phase: 'acknowledged' });
export const LongLocaleUnresolvedHistory = {
  name: 'Unknown password outcome and refused passkey',
  ...historical({ method: 'password', phase: 'unknown' }, { method: 'passkey', phase: 'refused' }),
};

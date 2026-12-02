import { useLayoutEffect, useMemo, useState } from 'react';
import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  Outlet,
  RouterProvider,
} from '@tanstack/react-router';
import { Route } from '../../../routes/login';
import { Route as RecoveryRoute } from '../../../routes/recovery';
import { AuthShell } from '../../../frame';
import { m } from '../../../paraglide/messages.js';
import { authLocale, reviewParameters, button, fill, waitFor } from '../../support/auth-story';
import '../../../styles.css';

export default {
  title: 'Account/Sign In/Sign-in Page',
  id: 'pages-account-sign-in',
  parameters: reviewParameters,
  decorators: [authLocale],
};

type Mode =
  | 'current'
  | 'switching'
  | 'pending'
  | 'changed'
  | 'unavailable'
  | 'uncertain'
  | 'signed-out'
  | 'retry'
  | 'authenticator'
  | 'refused'
  | 'long-copy';
// Presentation fixtures for the real route, not native/browser acceptance evidence.
function Page({ mode }: { mode: Mode }) {
  const [installed, setInstalled] = useState(false);
  const router = useMemo(() => {
    const parent = createRootRoute({
      component: () => (
        <AuthShell>
          <Outlet />
        </AuthShell>
      ),
    });
    const login = createRoute({ getParentRoute: () => parent, path: '/login', component: Route.options.component! });
    const recovery = createRoute({
      getParentRoute: () => parent,
      path: '/recovery',
      component: RecoveryRoute.options.component!,
    });
    return createRouter({
      history: createMemoryHistory({ initialEntries: ['/login?return_to=%2Fsecurity'] }),
      routeTree: parent.addChildren([login, recovery]),
    });
  }, []);
  useLayoutEffect(() => {
    const original = globalThis.fetch;
    let reads = 0;
    globalThis.fetch = (async (input, init) => {
      if (input === '/signin/page') {
        reads++;
        if (mode === 'unavailable' || (mode === 'retry' && reads === 1))
          return Response.json({ error: 'unavailable' }, { status: 503 });
        return Response.json({
          methods: { password: true, passkey: false },
          viewer:
            mode === 'signed-out'
              ? { kind: 'signed-out' }
              : {
                  kind: 'signed-in',
                  account_id: reads > 1 && mode === 'changed' ? 'story-b' : 'story-a',
                  email:
                    mode === 'long-copy'
                      ? 'international-reading-community.account-with-a-long-name@shared-library.example.test'
                      : reads > 1 && mode === 'changed'
                        ? 'second@example.test'
                        : 'reader@example.test',
                },
          continuation: { href: '/security', requires_sign_in: false },
        });
      }
      if (input === '/recovery/page') {
        return Response.json({
          stage: 'start',
          viewer: { kind: 'signed-out' },
          methods: { email: true, password: true, passkey: false },
          requirements: { email_max_length: 254, password_min_length: 8, password_max_length: 128 },
          continuation: 'sign-in',
          actions: { start: true, complete: false, authenticate: false },
        });
      }
      if (input === '/signin') {
        if (mode === 'authenticator')
          return Response.json({ status: 'second_factor_required', challenge_id: 'C'.repeat(43) }, { status: 202 });
        if (mode === 'refused') return Response.json({ error: 'authentication_denied' }, { status: 401 });
        if (mode === 'pending') return new Promise<Response>(() => {});
        throw new TypeError('Story: acknowledgement unavailable');
      }
      return original(input, init);
    }) as typeof fetch;
    setInstalled(true);
    return () => {
      globalThis.fetch = original;
    };
  }, [mode]);
  return installed ? <RouterProvider router={router} /> : null;
}

const switchAccount = async (canvas: HTMLElement) => {
  (await waitFor(() => button(canvas, m.auth_login_switch_account())))!.click();
  await waitFor(() => canvas.textContent?.includes(m.auth_login_switching()));
  if (button(canvas, m.auth_login_continue())) throw new Error('Old Continue must be retired');
};
const submit = async (canvas: HTMLElement) => {
  await switchAccount(canvas);
  fill(canvas.querySelector<HTMLInputElement>('#login-email')!, 'another@example.test');
  fill(canvas.querySelector<HTMLInputElement>('#login-password')!, 'story-password');
  await waitFor(() => canvas.querySelector<HTMLInputElement>('#login-password')?.value === 'story-password');
  button(canvas, m.auth_login_heading())!.click();
};
export const CurrentAccount = { render: () => <Page mode="current" /> };
export const Switching = {
  render: () => <Page mode="switching" />,
  play: async ({ canvasElement }: { canvasElement: HTMLElement }) => switchAccount(canvasElement),
};
export const Pending = {
  render: () => <Page mode="pending" />,
  play: async ({ canvasElement }: { canvasElement: HTMLElement }) => {
    await submit(canvasElement);
    await waitFor(() => canvasElement.textContent?.includes(m.auth_login_pending_password()));
    if (!button(canvasElement, m.auth_login_review_session())?.disabled)
      throw new Error('Review conflicts with pending sign-in');
  },
};
export const ChangedViewer = {
  render: () => <Page mode="changed" />,
  play: async ({ canvasElement }: { canvasElement: HTMLElement }) => {
    (await waitFor(() => button(canvasElement, m.auth_login_review_session())))!.click();
    await waitFor(() => canvasElement.textContent?.includes(m.auth_login_viewer_changed()));
    if (canvasElement.textContent?.includes('reader@example.test'))
      throw new Error('Old private label survived review');
  },
};
export const Unavailable = { render: () => <Page mode="unavailable" /> };
export const UncertainReview = {
  render: () => <Page mode="uncertain" />,
  play: async ({ canvasElement }: { canvasElement: HTMLElement }) => {
    await submit(canvasElement);
    await waitFor(() => canvasElement.textContent?.includes(m.auth_login_uncertain()));
    button(canvasElement, m.auth_login_review_session())!.click();
    await waitFor(() => canvasElement.textContent?.includes(m.auth_login_reviewed()));
    if (!canvasElement.textContent?.includes(m.auth_login_uncertain()))
      throw new Error('Review cannot attribute success');
  },
};

export const SignedOut = {
  render: () => <Page mode="signed-out" />,
  play: async ({ canvasElement }: { canvasElement: HTMLElement }) => {
    await waitFor(() => canvasElement.querySelector('#login-password'));
    if (button(canvasElement, m.auth_login_continue())) throw new Error('Signed-out advice has no current account');
    const links = canvasElement.querySelector('nav');
    if (!links?.querySelector('a[href="/recovery"]')) throw new Error('Recovery must remain visible');
  },
};
export const UnavailableThenRetry = {
  render: () => <Page mode="retry" />,
  play: async ({ canvasElement }: { canvasElement: HTMLElement }) => {
    (await waitFor(() => button(canvasElement, m.auth_login_page_retry()))).click();
    await waitFor(() => button(canvasElement, m.auth_login_continue()));
    if (canvasElement.querySelector('#login-password')) throw new Error('Read Retry must not start authentication');
  },
};
export const CredentialRefusal = {
  render: () => <Page mode="refused" />,
  play: async ({ canvasElement }: { canvasElement: HTMLElement }) => {
    await submit(canvasElement);
    await waitFor(() => canvasElement.querySelector('[role="alert"]'));
    if (canvasElement.querySelector<HTMLInputElement>('#login-password')?.value)
      throw new Error('Refusal must clear the password');
    if (canvasElement.querySelector<HTMLInputElement>('#login-email')?.value !== 'another@example.test')
      throw new Error('Refusal keeps the entered email for correction');
  },
};
export const LongLocaleAccountChoice = {
  name: 'Long account email',
  render: () => <Page mode="long-copy" />,
};

export const DepartureChoice = {
  render: () => <Page mode="signed-out" />,
  play: async ({ canvasElement }: { canvasElement: HTMLElement }) => {
    const email = await waitFor(() => canvasElement.querySelector<HTMLInputElement>('#login-email'));
    fill(email, 'reader@example.test');
    await waitFor(() => email.value === 'reader@example.test');
    canvasElement.querySelector<HTMLAnchorElement>('a[href="/recovery"]')!.click();
    await waitFor(() => canvasElement.ownerDocument.querySelector('[role="alertdialog"][data-open]'));
  },
};

export const AuthenticatorChallenge = {
  render: () => <Page mode="authenticator" />,
  play: async ({ canvasElement }: { canvasElement: HTMLElement }) => {
    await submit(canvasElement);
    await waitFor(() => canvasElement.querySelector('[data-auth-factor-challenge] input'));
    if (canvasElement.querySelector('#login-password')) throw new Error('Password remained after the first factor');
  },
};
export const BackupCodeChallenge = {
  render: () => <Page mode="authenticator" />,
  play: async ({ canvasElement }: { canvasElement: HTMLElement }) => {
    await AuthenticatorChallenge.play({ canvasElement });
    (await waitFor(() => button(canvasElement, m.auth_factor_use_backup()))).click();
    await waitFor(() => button(canvasElement, m.auth_factor_use_authenticator()));
  },
};

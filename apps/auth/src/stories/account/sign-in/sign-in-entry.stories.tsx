import { useLayoutEffect, useMemo, useState } from 'react';
import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  Outlet,
  RouterProvider,
} from '@tanstack/react-router';
import { storyWebsite, websiteQuery } from '../../support/website-entry';
import { RecoverySignInNavigation } from '../../../recovery-link';
import { Route } from '../../../routes/login';
import { installSignupFixture } from '../sign-up/route-fixture';
import { Route as SignupRoute } from '../../../routes/signup';
import { Route as RecoveryRoute } from '../../../routes/recovery';
import { observeLocaleComponent } from '../../../locale-observation';
import { AuthShell } from '../../../frame';
import { m } from '../../../paraglide/messages.js';
import { accountChoice, button, fill, readerAccount, waitFor } from '../../support/auth-story';
import { recoveryStartAdvice, recoveryKeyResponse } from '../../support/recovery';

export default {
  title: 'Account/Sign In/Sign-in Page',
  id: 'pages-account-sign-in',
};

type Mode =
  | 'providers'
  | 'unlinked'
  | 'saved'
  | 'list-failed'
  | 'retained'
  | 'interrupted'
  | 'passkey'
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
  const query = mode === 'unlinked' ? '?social=signin' : mode === 'saved' ? websiteQuery : '?return_to=%2Fsecurity';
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
      component: observeLocaleComponent(Route.options.component!),
    });
    const signup = createRoute({
      getParentRoute: () => parent,
      path: '/signup',
      component: observeLocaleComponent(SignupRoute.options.component!),
    });
    const recovery = createRoute({
      getParentRoute: () => parent,
      path: '/recovery',
      component: observeLocaleComponent(RecoveryRoute.options.component!),
    });
    return createRouter({
      history: createMemoryHistory({ initialEntries: ['/login' + query] }),
      routeTree: parent.addChildren(mode === 'unlinked' ? [login, recovery, signup] : [login, recovery]),
    });
  }, [query, mode]);
  useLayoutEffect(() => {
    const original = globalThis.fetch;
    let reads = 0;
    const withProviders = mode === 'providers' || mode === 'unlinked';
    if (mode === 'unlinked')
      window.sessionStorage.setItem(
        'auth.social.attempt',
        JSON.stringify({
          flow: 'F'.repeat(43),
          action: 'signin',
          provider: 'github',
          query: websiteQuery,
          expires: Date.now() + 60000,
        }),
      );
    const chooser = ['saved', 'retained', 'list-failed', 'interrupted'].includes(mode);
    const accounts = [
      {
        id: 'first',
        ...readerAccount,
        profile: { name: mode === 'retained' ? null : 'Mina Park', preferred_username: 'minapark' },
      },
      ...['east', 'west'].map((region) => ({
        id: region,
        account_id: 'story-' + region,
        email:
          mode === 'saved'
            ? `alex@${region}.example.test`
            : `international-reading-community.editor@${region}.example.test`,
        profile: {
          name: mode === 'retained' ? 'Alex Chen · International Reading Community' : 'Alex Chen',
          preferred_username: 'alex-' + region,
        },
      })),
      {
        id: 'last',
        account_id: '58b9c810-e071-4d2f-a876-f77005630104',
        email: null,
        profile: mode === 'saved' ? { name: 'Ren Ito', preferred_username: 'ren-ito' } : undefined,
      },
    ];
    let current: (typeof accounts)[number] | null = mode === 'retained' ? null : accounts[0]!;
    globalThis.fetch = (async (input, init) => {
      if (input === '/signin/social/finish' && mode === 'unlinked')
        return Response.json(
          { error: 'not_linked', provider: 'github', email: 'reader@example.test' },
          { status: 404 },
        );
      if (input === '/signin/social/start') return Response.json({ error: 'unavailable' }, { status: 503 });
      if (input === '/signin/passkey/options') return new Response(null, { status: 503 });
      if (mode === 'list-failed' && input === '/signin/accounts' && reads === 1)
        return new Response(null, { status: 503 });
      if (chooser && input === '/signin/accounts') {
        const { action, target } = JSON.parse(String(init?.body));
        if (action === 'list')
          return Response.json({
            current: current?.id ?? null,
            account: current?.account_id ?? null,
            profile: current?.profile,
            others: accounts.filter((row) => row !== current),
          });
        if (action === 'add') {
          current = null;
          return Response.json({});
        }
        const next = accounts.find((row) => row.id === target);
        if (!next || next === current) return new Response(null, { status: 400 });
        if (action === 'select') current = next;
        if (action === 'forget') accounts.splice(accounts.indexOf(next), 1);
        if (mode === 'interrupted') throw new TypeError('Lost browser account response');
        return Response.json({});
      }
      if (input === '/signin/page') {
        if (chooser) {
          reads++;
          return Response.json(
            {
              methods: { password: true, passkey: false },
              viewer: current
                ? { kind: 'signed-in', account_id: current.account_id, email: current.email }
                : { kind: 'signed-out' },
              continuation: { href: mode === 'saved' ? '/authorize' + query : '/security', requires_sign_in: false },
            },
            { headers: { 'X-Rezics-Account-Chooser': '1' } },
          );
        }
        reads++;
        if (mode === 'unavailable' || (mode === 'retry' && reads === 1))
          return Response.json({ error: 'unavailable' }, { status: 503 });
        return Response.json(
          {
            methods: { password: true, passkey: mode === 'passkey' },
            viewer:
              withProviders || mode === 'signed-out' || mode === 'passkey'
                ? { kind: 'signed-out' }
                : {
                    kind: 'signed-in',
                    account_id: reads > 1 && mode === 'changed' ? 'story-b' : readerAccount.account_id,
                    email:
                      mode === 'long-copy'
                        ? 'international-reading-community.account-with-a-long-name@shared-library.example.test'
                        : reads > 1 && mode === 'changed'
                          ? 'second@example.test'
                          : readerAccount.email,
                  },
            continuation: { href: '/security', requires_sign_in: false },
          },
          { headers: withProviders ? { 'X-Rezics-Social-Providers': 'google,github,microsoft,discord,x' } : {} },
        );
      }
      if (input === '/recovery/page') return Response.json(recoveryStartAdvice);
      if (String(input).startsWith('/recovery/passkey/')) return recoveryKeyResponse(String(input));
      if (input === '/recovery/start') return Response.json({ success: true });
      if (input === '/signin') {
        if (mode === 'authenticator')
          return Response.json({ status: 'second_factor_required', challenge_id: 'C'.repeat(43) }, { status: 202 });
        if (mode === 'refused') return Response.json({ error: 'authentication_denied' }, { status: 401 });
        if (mode === 'pending') return new Promise<Response>(() => {});
        throw new TypeError('Story: acknowledgement unavailable');
      }
      return original(input, init);
    }) as typeof fetch;
    const releaseSignup =
      mode === 'unlinked'
        ? installSignupFixture('ready', {
            adviceReads: 0,
            verificationReady: false,
            registrations: [],
            signIns: 0,
          })
        : undefined;
    setInstalled(true);
    return () => {
      releaseSignup?.();
      globalThis.fetch = original;
      if (mode === 'unlinked') {
        window.sessionStorage.removeItem('auth.social.attempt');
        window.sessionStorage.removeItem('auth.social.link');
      }
    };
  }, [mode, query]);
  return installed ? (
    <RecoverySignInNavigation value={storyWebsite}>
      <RouterProvider router={router} />
    </RecoverySignInNavigation>
  ) : null;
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
export const SavedAccounts = { render: () => <Page mode="saved" /> };
export const InterruptedSelection = {
  render: () => <Page mode="interrupted" />,
  play: async ({ canvasElement }: { canvasElement: HTMLElement }) => {
    (
      await waitFor(() => accountChoice(canvasElement, 'international-reading-community.editor@west.example.test'))
    ).click();
    await waitFor(() => canvasElement.textContent?.includes(m.auth_login_saved_unknown()));
  },
};
export const NoActiveAccount = { render: () => <Page mode="retained" /> };
export const SavedAccountsUnavailable = { render: () => <Page mode="list-failed" /> };
export const ManageSavedAccounts = {
  render: () => <Page mode="saved" />,
  play: async ({ canvasElement }: { canvasElement: HTMLElement }) => {
    await waitFor(() => accountChoice(canvasElement, 'alex@east.example.test'));
    button(canvasElement, m.auth_login_manage())!.click();
    await waitFor(() => button(canvasElement, m.auth_factor_done()));
    if (accountChoice(canvasElement, 'alex@east.example.test'))
      throw new Error('Account selection remained active during sign-out management');
  },
};
export const DifferentAccount = {
  render: () => <Page mode="saved" />,
  play: async ({ canvasElement }: { canvasElement: HTMLElement }) => {
    await waitFor(() => button(canvasElement, m.auth_login_add_account())?.hasAttribute('aria-expanded'));
    button(canvasElement, m.auth_login_add_account())!.click();
    const dialog = await waitFor(() => canvasElement.ownerDocument.querySelector<HTMLElement>('[role="dialog"]'));
    await waitFor(() => button(dialog, m.auth_login_add_account()));
    if (!button(dialog, m.auth_login_replace())) throw new Error('Missing replacement option');
  },
};
export const PasskeyOptionsUnavailable = { render: () => <Page mode="passkey" /> };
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
    (await waitFor(() => button(canvasElement, m.auth_login_review_session()))).click();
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

export const SignInProviders = { render: () => <Page mode="providers" /> };
export const UnlinkedProvider = { render: () => <Page mode="unlinked" /> };
export const SignedOut = {
  render: () => <Page mode="signed-out" />,
  play: async ({ canvasElement }: { canvasElement: HTMLElement }) => {
    await waitFor(() => canvasElement.querySelector('#login-password'));
    if (button(canvasElement, m.auth_login_continue())) throw new Error('Signed-out advice has no current account');
    if (!canvasElement.querySelector('form a[href="/recovery"]')) throw new Error('Missing password recovery link');
  },
};
export const UnavailableThenRetry = {
  render: () => <Page mode="retry" />,
  play: async ({ canvasElement }: { canvasElement: HTMLElement }) => {
    (await waitFor(() => button(canvasElement, m.auth_login_page_retry()))).click();
    await waitFor(() => button(canvasElement, m.auth_login_continue()));
    if (canvasElement.querySelector('#login-password')) throw new Error('Read Retry must not start authentication');
    if (canvasElement.textContent?.includes(m.auth_login_viewer_changed()))
      throw new Error('An initial read failure has no previous viewer to compare');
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

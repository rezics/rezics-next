import { useLayoutEffect, useMemo, useState } from 'react';
import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  Outlet,
  RouterProvider,
} from '@tanstack/react-router';
import { observeLocaleComponent } from '../../../locale-observation';
import { AuthShell } from '../../../frame';
import { Route } from '../../../routes/recovery';
import { RecoverySignInNavigation } from '../../../recovery-link';
import { RECOVERY_COMPLETE_NOTICE_KEY } from '../../../api';
import { m } from '../../../paraglide/messages.js';
import { button, fill, waitFor } from '../../support/auth-story';
import { recoveryStartAdvice, recoveryKeyResponse } from '../../support/recovery';
import { storyWebsite } from '../../support/website-entry';

const storyWebsiteOrigin = storyWebsite.websiteOrigin;

export default {
  title: 'Account/Recovery/Recovery Return',
  id: 'pages-account-recovery-return',
};

type WebsiteMode = 'website-return' | 'website-new-browser' | 'website-retry';
type Mode =
  | 'inbox'
  | 'start-acknowledged'
  | 'start-unknown'
  | 'complete-unknown'
  | 'unavailable'
  | 'pending'
  | 'fresh-pending'
  | 'retry-pending'
  | WebsiteMode;
const syntheticMailFragment = '#account_id=story&token=story-token';

// Real route with bounded presentation fixtures. These are not native acceptance results.
function Page({ mode }: { mode: Mode }) {
  const [installed, setInstalled] = useState(false);
  const [destination, setDestination] = useState<string>();
  const [failure, setFailure] = useState<unknown>();
  const website = mode.startsWith('website-');
  const navigation = useMemo(
    () => ({
      websiteOrigin: storyWebsiteOrigin,
      assign(href: string) {
        // Web's recovery-sign-in suite owns the real transaction and return cookie.
        if (href !== storyWebsiteOrigin + '/auth/sign-in?resume_recovery=1') {
          setFailure(new Error('Recovery sent a different Website sign-in URL'));
          return;
        }
        setDestination(mode === 'website-new-browser' ? '/' : '/en/settings');
      },
    }),
    [mode],
  );
  const router = useMemo(() => {
    const root = createRootRoute({
      component: () => (
        <AuthShell>
          <Outlet />
        </AuthShell>
      ),
    });
    const recovery = createRoute({
      getParentRoute: () => root,
      path: '/recovery',
      component: observeLocaleComponent(Route.options.component!),
    });
    return createRouter({
      history: createMemoryHistory({ initialEntries: ['/recovery'] }),
      routeTree: root.addChildren([recovery]),
    });
  }, []);
  useLayoutEffect(() => {
    const originalFetch = globalThis.fetch;
    const originalUrl = window.location.href;
    const originalNotice = website ? window.sessionStorage.getItem(RECOVERY_COMPLETE_NOTICE_KEY) : null;
    const openRecovery = () => {
      if (mode === 'start-acknowledged' || mode === 'start-unknown' || mode === 'inbox') {
        setInstalled(true);
        return;
      }
      // Use the exact query from a synthetic Website recovery email.
      window.history.replaceState(
        window.history.state,
        '',
        `${window.location.pathname}${website ? '?continue=website' : window.location.search}${syntheticMailFragment}`,
      );
      setInstalled(true);
    };
    let reads = 0;
    let interruptInbox = false;
    let originalSubmission: string | undefined;
    globalThis.fetch = (async (input, init) => {
      if (input === '/recovery/page') {
        reads++;
        if (interruptInbox) {
          interruptInbox = false;
          return new Response('', { status: 503 });
        }
        if (reads === 2 && mode === 'retry-pending') return new Response('', { status: 503 });
        if (reads > 2 && (mode === 'fresh-pending' || mode === 'retry-pending')) return new Promise<Response>(() => {});
        if (reads > 1 && mode === 'unavailable') return new Response('', { status: 503 });
        if (reads > 1 && mode === 'pending') return new Promise<Response>(() => {});
        const stage = JSON.parse(String(init?.body)).stage;
        return Response.json({
          ...recoveryStartAdvice,
          stage,
          actions: { start: stage === 'start', complete: stage === 'complete', authenticate: false },
        });
      }
      if (String(input).startsWith('/recovery/passkey/')) {
        interruptInbox = mode === 'inbox' && input === '/recovery/passkey/start';
        return recoveryKeyResponse(String(input));
      }
      if (input === '/recovery/start' && mode === 'start-acknowledged') return Response.json({ success: true });
      if (input === '/recovery/complete' && website) {
        if (mode === 'website-retry') {
          const submission = String(init?.body);
          if (originalSubmission === undefined) {
            originalSubmission = submission;
            return Response.json({ error: 'authentication_denied' }, { status: 503 });
          }
          if (submission !== originalSubmission) {
            setFailure(new Error('The recovery retry changed the original completion request'));
            return Response.json({ error: 'authentication_denied' }, { status: 400 });
          }
        }
        return Response.json({ success: true });
      }
      if (input === '/recovery/start' || input === '/recovery/complete')
        throw new TypeError('Story: acknowledgement unavailable');
      return originalFetch(input, init);
    }) as typeof fetch;
    const restore = () => router.history.replace('/recovery');
    window.addEventListener('recovery-story-return', restore);
    openRecovery();
    return () => {
      globalThis.fetch = originalFetch;
      window.removeEventListener('recovery-story-return', restore);
      window.history.replaceState(window.history.state, '', originalUrl);
      if (website) {
        if (originalNotice === null) window.sessionStorage.removeItem(RECOVERY_COMPLETE_NOTICE_KEY);
        else window.sessionStorage.setItem(RECOVERY_COMPLETE_NOTICE_KEY, originalNotice);
      }
    };
  }, [mode, router, website]);
  if (failure) throw failure;
  if (destination)
    return (
      <output data-website-return={destination}>
        {mode === 'website-retry' ? 'Recovery retry acknowledged. ' : ''}
        New Website sign-in started. Continue to {destination === '/' ? 'the Website home page' : destination} after
        sign-in.
      </output>
    );
  if (!installed) return null;
  const route = <RouterProvider router={router} />;
  return website ? <RecoverySignInNavigation value={navigation}>{route}</RecoverySignInNavigation> : route;
}
const returned = async (canvas: HTMLElement) => {
  const input = await waitFor(() =>
    canvas.querySelector<HTMLInputElement>('input[name="email"], input[name="new_password"]'),
  );
  fill(input, input.name === 'email' ? 'reader@example.test' : 'story private password');
  await waitFor(() => input.value.length > 0);
  button(canvas, input.name === 'email' ? m.auth_recovery_start_submit() : m.auth_recovery_complete_submit())!.click();
  await waitFor(
    () =>
      canvas.textContent?.includes(m.auth_recovery_start_success()) ||
      canvas.textContent?.includes(
        input.name === 'email' ? m.auth_recovery_start_unknown() : m.auth_recovery_unknown(),
      ),
  );
  window.dispatchEvent(new Event('recovery-story-return'));
  await waitFor(() => canvas.textContent?.includes(m.auth_recovery_return_heading()));
  if (canvas.querySelector('form input')) throw new Error('Returned history must not restore credentials');
};
const story = (mode: Mode) => ({
  render: () => <Page mode={mode} />,
  play: async ({ canvasElement }: { canvasElement: HTMLElement }) => returned(canvasElement),
});
export const RequestLink = { render: () => <Page mode="start-acknowledged" /> };
export const ChooseMethod = { render: () => <Page mode="start-unknown" /> };
export const CheckInbox = {
  render: () => <Page mode="inbox" />,
  play: async ({ canvasElement }: { canvasElement: HTMLElement }) => {
    const open = await waitFor(() => button(canvasElement, m.auth_kit_recover()));
    open.click();
    const email = await waitFor(() => canvasElement.querySelector<HTMLInputElement>('#kit-email'));
    fill(email, 'reader@example.test');
    fill(canvasElement.querySelector<HTMLInputElement>('#kit-key')!, 'x'.repeat(43));
    (
      await waitFor(() => {
        const next = button(canvasElement, m.auth_login_continue());
        return next && !next.disabled && next;
      })
    ).click();
    const code = await waitFor(() => canvasElement.querySelector<HTMLInputElement>('#account-mail-code'));
    window.dispatchEvent(new Event('focus'));
    const retry = await waitFor(() => button(canvasElement, m.auth_login_retry()));
    if (!code.matches(':disabled')) throw new Error('Do not accept a code before fresh recovery advice.');
    retry.focus();
    retry.click();
    await waitFor(() => code.isConnected && !code.matches(':disabled'));
    if (!canvasElement.textContent?.includes('reader@example.test'))
      throw new Error('Lost the mailbox after returning.');
  },
};
export const ResetPassword = { render: () => <Page mode="complete-unknown" /> };
export const StartAcknowledged = story('start-acknowledged');
export const StartUnknown = story('start-unknown');
export const CompletionUnknown = story('complete-unknown');
export const AdviceUnavailable = story('unavailable');
export const AdvicePending = story('pending');

const keyboardPending = (mode: 'fresh-pending' | 'retry-pending') => ({
  render: () => <Page mode={mode} />,
  play: async ({ canvasElement }: { canvasElement: HTMLElement }) => {
    await returned(canvasElement);
    const control = await waitFor(() => {
      const candidate = button(
        canvasElement,
        mode === 'fresh-pending' ? m.auth_recovery_new_link() : m.auth_login_retry(),
      );
      return candidate && !candidate.disabled ? candidate : null;
    });
    control!.focus();
    control!.click();
    await waitFor(() => control!.getAttribute('aria-busy') === 'true');
    if (!control!.isConnected || document.activeElement !== control)
      throw new Error('Pending keyboard recovery must keep its requesting control focused');
  },
});
export const KeyboardFreshPending = keyboardPending('fresh-pending');
export const KeyboardRetryPending = keyboardPending('retry-pending');

const websiteStory = (mode: WebsiteMode) => ({
  render: () => <Page mode={mode} />,
  play: async ({ canvasElement }: { canvasElement: HTMLElement }) => {
    const password = await waitFor(() => canvasElement.querySelector<HTMLInputElement>('input[name="new_password"]'));
    if (window.location.hash || window.location.search !== '?continue=website')
      throw new Error('Recovery should scrub the synthetic proof and retain only the Website marker');
    if (
      canvasElement.querySelector('main a')?.getAttribute('href') !==
      storyWebsiteOrigin + '/auth/sign-in?resume_recovery=1'
    )
      throw new Error('Returning to sign-in should start a fresh Website transaction.');
    const submit = await waitFor(() => {
      const control = button(canvasElement, m.auth_recovery_complete_submit());
      return control && !control.disabled ? control : null;
    });
    fill(password, 'story private password');
    await waitFor(() => password.value.length > 0);
    submit.click();

    if (mode === 'website-retry') {
      await waitFor(() => canvasElement.textContent?.includes(m.auth_recovery_unknown()));
      if (!password.readOnly || canvasElement.querySelector('[data-website-return]'))
        throw new Error('An unacknowledged recovery must retain the exact retry before returning to Website');
      button(canvasElement, m.auth_recovery_retry_exact())!.click();
    }

    await waitFor(() => canvasElement.querySelector('[data-website-return]'));
  },
});

export const WebsiteReturn = websiteStory('website-return');
export const WebsiteReturnNewBrowser = websiteStory('website-new-browser');
export const WebsiteReturnRetry = websiteStory('website-retry');

export const KeyboardFreshStart = {
  render: () => <Page mode="complete-unknown" />,
  play: async ({ canvasElement }: { canvasElement: HTMLElement }) => {
    await returned(canvasElement);
    const trigger = await waitFor(() => {
      const control = button(canvasElement, m.auth_recovery_new_link());
      return control && !control.disabled ? control : null;
    });
    trigger.focus();
    trigger.click();
    const email = await waitFor(() => canvasElement.querySelector<HTMLInputElement>('input[name="email"]'));
    if (email.value || email !== document.activeElement)
      throw new Error('Fresh recovery must focus an empty email field after the trigger is removed.');
  },
};

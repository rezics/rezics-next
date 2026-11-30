import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  Outlet,
  RouterProvider,
} from '@tanstack/react-router';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { AuthPage, AuthShell } from '../../../frame';
import { m } from '../../../paraglide/messages.js';
import { RouteFailureError, RouteMissing, RouteRecoveryProvider } from '../../../route-failure-view';
import { authLocale, button, reviewParameters, waitFor } from '../../accounts-operations/story';

export default {
  title: 'Account/Account Site/Route Recovery',
  id: 'account-site-route-recovery',
  parameters: reviewParameters,
  decorators: [authLocale],
};

type Scenario = 'load-failed' | 'retry-pending' | 'retry-failed' | 'missing' | 'retry-interrupted' | 'recovered';

function CurrentPage() {
  const field = useRef<HTMLInputElement>(null);
  useLayoutEffect(() => {
    field.current?.focus();
  }, []);
  return (
    <AuthPage heading={m.auth_login_heading()}>
      <form onSubmit={(event) => event.preventDefault()}>
        <label>
          {m.auth_login_email()}
          <input ref={field} type="email" autoComplete="email" />
        </label>
      </form>
    </AuthPage>
  );
}

function RecoveryPage({ scenario }: { scenario: Scenario }) {
  const [router] = useState(() => {
    let reads = 0;
    const root = createRootRoute({
      component: () => <Outlet />,
      shellComponent: ({ children }) => (
        <AuthShell>
          <RouteRecoveryProvider>{children}</RouteRecoveryProvider>
        </AuthShell>
      ),
      notFoundComponent: RouteMissing,
    });
    const page = createRoute({
      getParentRoute: () => root,
      path: '/read',
      loader: async () => {
        reads += 1;
        if (reads === 1 || scenario === 'retry-failed') throw new Error('Story read unavailable');
        if (scenario !== 'recovered') await new Promise<void>(() => {});
        return null;
      },
      component: CurrentPage,
    });
    return createRouter({
      history: createMemoryHistory({ initialEntries: [scenario === 'missing' ? '/missing' : '/read'] }),
      routeTree: root.addChildren([page]),
      defaultErrorComponent: RouteFailureError,
    });
  });
  useEffect(() => () => router.history.destroy(), [router]);
  return <RouterProvider router={router} />;
}

function story(scenario: Scenario) {
  return {
    render: () => <RecoveryPage scenario={scenario} />,
    play: async ({ canvasElement }: { canvasElement: HTMLElement }) => {
      const retry = await waitFor(() => button(canvasElement, m.auth_route_failure_retry()));
      if (scenario === 'load-failed' || scenario === 'missing') return;
      retry.click();
      if (scenario === 'retry-interrupted') {
        await waitFor(() => canvasElement.querySelector('.auth-route-failure[aria-busy="true"]'));
        window.dispatchEvent(new PageTransitionEvent('pagehide', { persisted: true }));
        await waitFor(() => canvasElement.textContent?.includes(m.auth_route_failure_interrupted()));
        window.dispatchEvent(new PageTransitionEvent('pageshow', { persisted: true }));
      }
      if (scenario === 'retry-pending')
        await waitFor(() => canvasElement.querySelector('.auth-route-failure[aria-busy="true"]'));
      if (scenario === 'retry-failed')
        await waitFor(() => canvasElement.textContent?.includes(m.auth_route_failure_retry_failed()));
      if (scenario === 'recovered')
        await waitFor(() => document.activeElement === canvasElement.querySelector('input[type="email"]'));
    },
  };
}

export const LoadFailed = story('load-failed');
export const RetryPending = story('retry-pending');
export const RetryFailed = story('retry-failed');
export const PageNotFound = story('missing');
export const RetryInterrupted = story('retry-interrupted');
export const Recovered = story('recovered');

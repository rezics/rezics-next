import { createRootRoute, HeadContent, Outlet, Scripts } from '@tanstack/react-router';
import { createIsomorphicFn } from '@tanstack/react-start';
import { env } from 'cloudflare:workers';
import type { ReactNode } from 'react';
import { useLayoutEffect } from 'react';
import { getLocale } from '../paraglide/runtime.js';
import { AuthShell } from '../frame';
import { RecoverySignInNavigation } from '../recovery-link';
import { websiteOrigins } from '../recovery-navigation';
import { RouteFailureError, RouteMissing, RouteRecoveryProvider } from '../route-failure-view';
import '../styles.css';

const registeredWebsites = createIsomorphicFn()
  .server(() =>
    websiteOrigins((env as { SITE_ORIGINS?: string }).SITE_ORIGINS || import.meta.env.PUBLIC_ORIGIN).join(','),
  )
  .client(() => document.documentElement.dataset.websiteOrigins ?? '');

export const Route = createRootRoute({
  component: () => <Outlet />,
  shellComponent: Root,
  errorComponent: RouteFailureError,
  notFoundComponent: RouteMissing,
});

function Root({ children }: { children: ReactNode }) {
  const origins = registeredWebsites();
  useLayoutEffect(() => {
    document.documentElement.dataset.hydrated = '';
  }, []);
  return (
    <html lang={getLocale()} data-website-origins={origins}>
      <head>
        <meta charSet="utf-8" />
        <meta name="viewport" content="width=device-width, initial-scale=1" />
        <meta name="robots" content="noindex, nofollow" />
        <link rel="icon" href={import.meta.env.BASE_URL + 'rezics-mark.svg'} type="image/svg+xml" />
        <HeadContent />
      </head>
      <body>
        <AuthShell>
          <RecoverySignInNavigation value={{ websiteOrigins: origins, assign: (href) => window.location.assign(href) }}>
            <RouteRecoveryProvider>{children}</RouteRecoveryProvider>
          </RecoverySignInNavigation>
        </AuthShell>
        <Scripts />
      </body>
    </html>
  );
}

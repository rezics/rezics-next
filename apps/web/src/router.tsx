import { createIsomorphicFn } from '@tanstack/react-start';
import { getRequest } from '@tanstack/react-start/server';
import { requestNonce } from './security/nonce.ts';
import { BuyerHistoryVisit } from './checkout/buyer-history-visit';
import { checkoutCurrentVisit } from './session/index';
import { createRouter } from '@tanstack/react-router';
import { parseSearch, stringifySearch } from './router-search';
import { anonymousReadMode } from './kernel/credential';
import { createDefaultReaderQueryClient } from './shell/default-reader';
import { setupRouterSsrQueryIntegration } from '@tanstack/react-router-ssr-query';
import { ClosedErrorPage } from './shell/closed';
import { NotFoundPage } from './shell/shell';
import { createReadingHistory } from './shell/reading-history';
import { PendingPage } from './shell/pending';
import { routeTree } from './routeTree.gen';
import { deLocalizeUrl, localizeUrl } from './paraglide/runtime.js';
import { applyDependencyErrorComponents, type DependencyRouteNode } from './shell/dependency-recovery/route-error';

function createPublicRouteMatcher() {
  return createRouter({
    routeTree,
    isServer: true,
    context: { queryClient: createDefaultReaderQueryClient(), credentialMode: anonymousReadMode },
  }).getMatchedRoutes;
}

let matchPublicRoute: ReturnType<typeof createPublicRouteMatcher> | undefined;

export function isPublicCacheRequest(request: Request): boolean {
  matchPublicRoute ??= createPublicRouteMatcher();
  const pathname = deLocalizeUrl(new URL(request.url)).pathname;
  try {
    const [branch, params, matched] = matchPublicRoute(pathname);
    return !!matched && !params['**'] && branch.some((route) => route.options.staticData?.publicCache === true);
  } catch (error) {
    if (error instanceof URIError) return false;
    throw error;
  }
}

const nonce = createIsomorphicFn()
  .server(() => requestNonce(getRequest()))
  .client(() => document.querySelector<HTMLMetaElement>('meta[property="csp-nonce"]')?.content);

export function getRouter() {
  applyDependencyErrorComponents(routeTree as unknown as DependencyRouteNode);
  const cspNonce = nonce();
  const queryClient = createDefaultReaderQueryClient();
  const router = createRouter({
    ...(typeof window === 'undefined' ? {} : { history: createReadingHistory(window) }),
    context: {
      queryClient,
      credentialMode: anonymousReadMode,
      buyerHistory: new BuyerHistoryVisit(checkoutCurrentVisit(queryClient)),
    },
    defaultPreload: 'intent',
    defaultPreloadStaleTime: 0,
    defaultPendingComponent: PendingPage,
    defaultErrorComponent: ClosedErrorPage,
    defaultNotFoundComponent: NotFoundPage,
    routeTree,
    parseSearch,
    stringifySearch,
    ssr: cspNonce ? { nonce: cspNonce } : {},
    rewrite: { input: ({ url }) => deLocalizeUrl(url).href, output: ({ url }) => localizeUrl(url).href },
  });
  setupRouterSsrQueryIntegration({ router, queryClient });
  return router;
}
declare module '@tanstack/react-router' {
  interface StaticDataRouteOption {
    publicCache?: boolean;
    sessionReread?: boolean;
  }
  interface Register {
    router: ReturnType<typeof getRouter>;
  }
}

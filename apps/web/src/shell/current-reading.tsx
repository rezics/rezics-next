import { Asset, Outlet, useRouter, useRouterState, useTags } from '@tanstack/react-router';
import { useLoadingFeedback } from '@rezics/ui/loading-feedback';
import type { ReactNode } from 'react';
import { m } from '../paraglide/messages.js';
import { isPlatformClosedError } from '../kernel/platform-closed';
import { isPreparingReadError } from '../session/unavailable';
import { PendingPage, pendingLayout } from './pending';
import { ReadingUpdateContext, useReadingContinuity } from './reading-continuity';

export { createDefaultReaderQueryClient, DefaultReaderProvider } from './default-reader';

type ReadingMatch = { status: string; isFetching?: boolean | string; _notFound?: boolean };
type ReadingRoute = { pathname: string; isLoading: boolean; matches: readonly ReadingMatch[] };

/** These default readers publish metadata and native continuation controls from their current route read. */
export function ownsCurrentPublicReading(pathname: string): boolean {
  const path = pathname.replace(/^\/(?:en|zh-Hant|zh-Hans|ja|ko|de|fr|es)(?=\/|$)/, '');
  return (
    path === '' ||
    path === '/' ||
    /^\/(?:blogs|pages|subjects|zones)(?:\/|$)/.test(path) ||
    /^\/@/.test(path) ||
    (/^\/collections\/[^/]+(?:\/members\/[^/]+)?\/?$/.test(path) && !/^\/collections\/(?:new|mine)\/?$/.test(path)) ||
    path === '/search/list'
  );
}

/** A failed or out-of-scope reading cannot supply the current public metadata. */
export function publicReadingWithdrawn(route: ReadingRoute): boolean {
  return (
    ownsCurrentPublicReading(route.pathname) &&
    (route.isLoading ||
      route.matches.some((match) => match.status !== 'success' || !!match.isFetching || match._notFound))
  );
}

function readingPending({ isLoading, matches }: Pick<ReadingRoute, 'isLoading' | 'matches'>): boolean {
  if (isLoading) return true;
  for (const match of matches) {
    // Hydration can retain pending descendants below a settled route boundary.
    if (match._notFound || match.status === 'notFound' || match.status === 'error') return false;
    if (match.status === 'pending' || match.isFetching) return true;
  }
  return false;
}

function useWithdrawnPublicReading(retaining: boolean) {
  return useRouterState({
    select: (state) =>
      !retaining &&
      publicReadingWithdrawn({
        pathname: state.resolvedLocation?.pathname ?? state.location.pathname,
        isLoading: state.isLoading,
        matches: state.matches,
      }),
  });
}

/** Keep accepted routes mounted while their same-scope replacement is pending. */
export function CurrentReadingOutlet({ children }: { children?: ReactNode }) {
  const router = useRouter();
  const continuity = useReadingContinuity();
  useLoadingFeedback(continuity === 'owned', 'cover');
  const layout = useRouterState({
    select: (state) =>
      continuity === 'replace'
        ? pendingLayout(router.getMatchedRoutes(state.location.pathname)[0].map((route) => ({ routeId: route.id })))
        : undefined,
  });
  if (layout) return <PendingPage layout={layout} />;
  return <ReadingUpdateContext value={continuity === 'retain'}>{children ?? <Outlet />}</ReadingUpdateContext>;
}

type Tag = ReturnType<typeof useTags>[number];

/** Infrastructure tags survive; retired titles, descriptions, cards, structured data and preloads do not. */
export function currentReadingTags(tags: readonly Tag[], withdrawn: boolean): Tag[] {
  if (!withdrawn) return [...tags];
  return tags.filter((tag) => {
    if (tag.tag === 'meta')
      return tag.attrs?.charSet !== undefined || tag.attrs?.name === 'viewport' || tag.attrs?.property === 'csp-nonce';
    if (tag.tag === 'title') return false;
    if (tag.tag === 'script') return tag.attrs?.type !== 'application/ld+json';
    if (tag.tag === 'link') return ['stylesheet', 'modulepreload', 'icon'].includes(String(tag.attrs?.rel));
    return true;
  });
}

/** Use the router's public tag/asset APIs so styles, preload policy and CSP retain their existing owner. */
export function CurrentReadingHead() {
  const tags = useTags();
  const router = useRouter();
  const continuity = useReadingContinuity();
  const withdrawn = useWithdrawnPublicReading(continuity === 'retain');
  const pending = useRouterState({ select: readingPending });
  const missing = useRouterState({
    select: (state) => state.matches.some((match) => match.status === 'notFound' || match._notFound),
  });
  const preparing = useRouterState({
    select: (state) => state.matches.some((match) => match.status === 'error' && isPreparingReadError(match.error)),
  });
  const failed: unknown = useRouterState({
    select: (state) => state.matches.find((match) => match.status === 'error')?.error,
  });
  const denied =
    failed && typeof failed === 'object' && 'status' in failed && (failed.status === 401 || failed.status === 403);
  const heading = pending
    ? m.route_loading_page()
    : missing
      ? m.not_found_heading()
      : isPlatformClosedError(failed)
        ? m.platform_closed_heading()
        : preparing
          ? m.public_read_preparing()
          : denied
            ? m.public_read_denied()
            : m.dependency_unavailable_heading();
  return (
    <>
      {currentReadingTags(tags, withdrawn).map((tag) => (
        <Asset
          {...tag}
          key={`tsr-meta-${JSON.stringify(tag)}`}
          {...(router.options.ssr?.nonce ? { nonce: router.options.ssr.nonce } : {})}
        />
      ))}
      {withdrawn && (
        <>
          <title>{heading}</title>
          <meta name="robots" content="noindex" />
        </>
      )}
    </>
  );
}

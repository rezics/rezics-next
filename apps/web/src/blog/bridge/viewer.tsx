import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useLocation, useRouter } from '@tanstack/react-router';
import { Fragment, useLayoutEffect, useMemo, useSyncExternalStore, type ReactNode } from 'react';
import { buttonVariants } from '@rezics/ui/shadcn/button';
import { m } from '../../paraglide/messages.js';
import { ClosedErrorPage } from '../../shell/closed';
import { getLocale } from '../../paraglide/runtime.js';
import {
  browserObservation,
  browserSessionOwner,
  sessionCsrfToken,
  SessionRecoveryPage,
  useSession,
} from '../../session';
import { RouteLoading } from '../../shell/pending';
import { NotFoundPage, RouteState } from '../../shell/route-state';
import { BlogReader } from '../reader';
import { concealed, readingQuery, validAddress, type ReadingVisit } from './routes';
import { websiteBlogClient } from './transport';
import type { BlogPrivateProps, BlogReaderProps } from './types';

function useBlogViewer() {
  const locale = getLocale();
  const session = useSession();
  const client = useQueryClient();
  const observer = browserObservation(client);
  const identity = useSyncExternalStore(observer.subscribe, observer.getSnapshot, observer.getServerSnapshot);
  const reader =
    identity.state === 'signed-in' && identity.observation.subject === session.subject ? identity.observation : null;
  const subject = reader?.subject ?? null;
  const router = useRouter();
  const route = useLocation({ select: (address) => address.pathname + address.searchStr });
  const binding = useMemo(() => {
    let active = true;
    const current = () =>
      active &&
      getLocale() === locale &&
      observer.getSnapshot() === identity &&
      (!subject || browserSessionOwner.getSnapshot().client === client);
    return {
      api: websiteBlogClient(locale, subject, current, sessionCsrfToken),
      current,
      mount() {
        active = true;
        const stop = router.subscribe('onBeforeNavigate', ({ toLocation }) => {
          // A desk tab or comment anchor stays in the same workspace.
          if (toLocation.pathname + toLocation.searchStr !== route) active = false;
        });
        return () => {
          active = false;
          stop();
        };
      },
    };
  }, [client, identity, locale, observer, route, router, subject]);
  useLayoutEffect(() => binding.mount(), [binding]);
  const state = session.state === 'signed-in' && !reader ? 'unknown' : session.state;
  return {
    key: JSON.stringify([route, locale, state, subject, reader?.id]),
    listingRoute: {
      owner: JSON.stringify([locale, state, subject, reader?.id]),
      move: (href: string, replace: boolean) => {
        if (binding.current()) void router.navigate({ href, replace });
      },
    },
    viewer: { locale, subject, state, api: binding.api },
  };
}

export function BlogPrivate({ children }: { children: (props: BlogPrivateProps) => ReactNode }) {
  const {
    viewer: { locale, subject, state, api },
    key,
  } = useBlogViewer();
  const pathname = useLocation({ select: (address) => address.publicHref.split(/[?#]/, 1)[0]! });
  if (state === 'unknown') return <RouteLoading />;
  if (state !== 'signed-in' || !subject) return <SessionRecoveryPage pathname={pathname} locale={locale} />;
  return <Fragment key={key}>{children({ locale, subject, api })}</Fragment>;
}

/** Anonymous HTML and route metadata never acquire a private reader's projection. */
export function ReadingView({ address, initial }: { address: ReadingVisit; initial?: BlogReaderProps['data'] }) {
  const { viewer, key, listingRoute } = useBlogViewer();
  const { visit, search } = address;
  const personal = useQuery({
    queryKey: ['page', 'private-reading', key, address],
    queryFn: ({ signal }) => viewer.api.read(readingQuery(address), signal),
    enabled: !initial && validAddress(address) && viewer.state === 'signed-in' && !!viewer.subject,
    retry: false,
    gcTime: 0,
  });
  if (!initial && (!validAddress(address) || viewer.state !== 'signed-in')) return <NotFoundPage />;
  const article = initial ?? personal.data;
  if (!initial && viewer.state === 'signed-in') {
    if (personal.isPending || personal.isFetching) return <RouteLoading />;
    if (personal.isError && rejectedWindow(personal.error)) return <ListingError error={personal.error} />;
    if (personal.isError && !concealed(personal.error))
      return <RouteState kind="unavailable" onRetry={() => void personal.refetch()} />;
    if (personal.isError) return <NotFoundPage />;
  }
  if (!article || (visit === 'blog' && !article.page.blogEnabled)) return <NotFoundPage />;
  return <BlogReader key={key} {...viewer} visit={visit} search={search} data={article} listingRoute={listingRoute} />;
}

function rejectedWindow(error: unknown) {
  return error && typeof error === 'object' && 'status' in error && (error.status === 400 || error.status === 409);
}

export function ListingError({ error, reset }: { error: unknown; reset?: () => void }) {
  const href = useLocation({ select: (location) => location.publicHref });
  if (!rejectedWindow(error)) return <ClosedErrorPage error={error} {...(reset && { reset })} />;
  const url = new URL(href, 'https://rezics.invalid');
  const restart = url.searchParams.has('cursor');
  if (restart) url.searchParams.delete('cursor');
  else url.search = '';
  return (
    <RouteState
      heading={m.blog_bridge_expired()}
      message={m.blog_bridge_expired()}
      recovery={
        <a href={url.pathname + url.search} className={buttonVariants({ className: 'ui-control' })}>
          {restart ? m.blog_bridge_first() : m.blog_bridge_clear()}
        </a>
      }
    />
  );
}

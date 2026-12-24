import { readAgentPage } from '../features/pages/agent-actions';
import { PublicRealmsRoute } from '../accounts/public-profile/realm-windows/route';
import { PublicAccountState } from '../accounts/public-profile/view';
import { useProfileCollectionReturn } from '../accounts/public-profile/collection-windows/return';
import { useEffect } from 'react';
import { useQueryClient, useSuspenseQuery } from '@tanstack/react-query';
import { createFileRoute, notFound, redirect, useLocation, useRouter } from '@tanstack/react-router';
import { createIsomorphicFn } from '@tanstack/react-start';
import { env } from 'cloudflare:workers';
import { agentPageHead, agentPagePaths, agentPathView, agentViewAvailable } from '../features/pages/agent-page';
import { canonicalRedirect, keepSearch } from '../subject/subject-href';
import { agentPath } from '../features/pages/agent';
import { agentViewQuery } from '../features/pages/agent-queries';
import { useProfileReading } from '../accounts/public-profile/reader-presentation/adapter';
import { SubjectLink, subjectPageMessages, viewTabLabels } from '../features/pages/route-support';
import { AccountCollectionWindowsScope, useAccountCollectionWindows } from '../accounts/public-profile/page-binding';
import { PublicProfilePage } from '../accounts/public-profile/page';
import { publicAccountProfileBinding } from './accounts/-public-profile-binding';
import { m } from '../paraglide/messages.js';
import { getLocale } from '../paraglide/runtime.js';
import { validatePublicOrigin } from '../shell/origin';
import { projectShareCardPage } from '../media/share-card-page';
import { profileActivityAddress } from '../accounts/public-profile/activity-search/model';
import {
  forwardContributionWindow,
  retireContributionWindow,
} from '../accounts/public-profile/contribution-windows/state';

const publicOrigin = createIsomorphicFn()
  .server(() => validatePublicOrigin((env as { PUBLIC_ORIGIN?: string }).PUBLIC_ORIGIN))
  .client(() =>
    validatePublicOrigin(new URL(document.querySelector<HTMLLinkElement>('link[rel="canonical"]')!.href).origin),
  );

const viewLabel = {
  realms: () => m.public_account_realms(),
  overview: () => m.subject_overview(),
  gallery: () => m.subject_gallery(),
  requirements: () => m.subject_requirements(),
  releases: () => m.subject_releases(),
  editions: () => m.subject_editions(),
  contents: () => m.subject_contents(),
  characters: () => m.subject_characters(),
  appearances: () => m.subject_appearances(),
  credits: () => m.subject_credits(),
  works: () => m.subject_works(),
  relations: () => m.subject_relations(),
  posts: () => m.subject_posts(),
  reviews: () => m.subject_reviews(),
  discussion: () => m.subject_discussion(),
  lists: () => m.subject_lists(),
  collections: () => m.subject_collections(),
  details: () => m.subject_details(),
};

type AccountViewSearch = {
  cursor?: string;
  q?: string | string[];
  activity?: string | string[];
  order?: 'oldest';
  searchCursor?: string | string[];
};

function activityField(value: unknown): string | string[] | undefined {
  if (typeof value === 'string') return value.slice(0, 4097);
  if (Array.isArray(value) && value.length > 1 && value.every((item) => typeof item === 'string'))
    return value.slice(0, 2).map((item) => item.slice(0, 4097));
}

function accountViewCursor(view: string, search: string, cursor: string | undefined) {
  return (view === 'posts' || view === 'discussion') && profileActivityAddress(view, search).active
    ? undefined
    : cursor;
}

export const Route = createFileRoute('/@{$handle}_/$view')({
  staticData: { publicCache: true, readingWindowSearch: /^(cursor|order|q|activity|searchCursor)$/ },
  gcTime: 0,
  // Collections retains its visit above cursor-keyed pages; Realms owns its separate remount host.
  remountDeps: ({ params, search }) =>
    params.view === 'collections' ? null : params.view === 'realms' ? search.cursor : undefined,
  shouldReload: ({ params }) => (params.view === 'realms' ? true : undefined),
  validateSearch: (search: Record<string, unknown>): AccountViewSearch => ({
    ...(search.order === 'oldest' ? { order: 'oldest' as const } : {}),
    ...(typeof search.cursor === 'string' && search.cursor.length <= 4096 ? { cursor: search.cursor } : {}),
    ...Object.fromEntries(
      (['q', 'activity', 'searchCursor'] as const).flatMap((name) => {
        const value = activityField(search[name]);
        return value === undefined ? [] : [[name, value]];
      }),
    ),
  }),
  loaderDeps: ({ search }): AccountViewSearch => ({
    ...(search.order ? { order: search.order } : {}),
    ...(search.cursor === undefined ? {} : { cursor: search.cursor }),
    ...(search.q === undefined ? {} : { q: search.q }),
    ...(search.activity === undefined ? {} : { activity: search.activity }),
    ...(search.searchCursor === undefined ? {} : { searchCursor: search.searchCursor }),
  }),
  // Realms replaces its native loader page; other named views keep their existing query cache.
  loader: async ({ params, deps: suppliedDeps, location, context }) => {
    const deps = suppliedDeps as AccountViewSearch;
    const view = agentPathView(params.view);
    if (!view) throw notFound();
    const locale = getLocale();
    const address = new URL(location.publicHref, 'https://route.local');
    const search = view === 'realms' ? address.search : location.searchStr;
    const hash = view === 'realms' ? address.hash : location.hash;
    const cursor = accountViewCursor(view, search, deps.cursor);
    const query = agentViewQuery(params.handle, locale, view, cursor, search);
    const page =
      view === 'realms'
        ? await readAgentPage({ data: { handle: params.handle, locale, view, cursor, search } })
        : await context.queryClient.fetchQuery({ ...query, staleTime: 0 }).catch((error: unknown) => {
            context.queryClient.removeQueries({ queryKey: query.queryKey });
            throw error;
          });
    if (page.kind === 'redirect') {
      if (typeof window !== 'undefined' && (view === 'posts' || view === 'reviews' || view === 'discussion'))
        retireContributionWindow(window);
      throw redirect({
        href: keepSearch(page.redirectTo, '', hash),
        statusCode: 302,
        headers: { 'Cache-Control': 'private, no-store' },
      });
    }
    if (page.kind === 'state') return { ...page, querySearch: location.searchStr, address: location.publicHref };
    if (view !== 'realms' && !agentViewAvailable(page.tabs, view) && !page.overview.views?.includes(view))
      throw redirect(canonicalRedirect(agentPath(locale, page.handle), search, hash, 302));
    const canonicalAccount = page.page.account;
    const canonicalHandle = canonicalAccount?.handle;
    if (!canonicalAccount || !canonicalHandle) throw notFound();
    if (canonicalHandle !== params.handle) {
      const target = canonicalRedirect(agentPath(locale, canonicalHandle, view), search, hash, 308);
      if (typeof window !== 'undefined' && (view === 'posts' || view === 'reviews' || view === 'discussion'))
        forwardContributionWindow({
          owner: { accountId: canonicalAccount.id, view, locale, published: true, oldest: deps.order === 'oldest' },
          cursor: cursor ?? null,
          fromHref: `${location.pathname}${location.searchStr}${location.hash}`,
          toHref: target.href,
        });
      throw redirect(target);
    }
    return {
      ...page,
      querySearch: location.searchStr,
      address: location.publicHref,
      shareCard: page.overview.subject
        ? projectShareCardPage({ kind: 'page', page: page.overview }, { id: page.overview.subject, locale })
        : undefined,
      paths: agentPagePaths(canonicalHandle, view),
    };
  },
  head: ({ loaderData }) =>
    loaderData?.kind === 'page'
      ? agentPageHead(
          { ...loaderData.overview, account: loaderData.page.account! },
          getLocale(),
          publicOrigin(),
          loaderData.paths,
          loaderData.view,
          loaderData.cursor,
          loaderData.shareCard,
        )
      : { meta: [{ title: m.public_account_heading() }, { name: 'robots', content: 'noindex, nofollow' }] },
  component: AgentViewRoute,
});

function AgentViewRoute() {
  const data = Route.useLoaderData();
  const { view: rawView } = Route.useParams();
  const view = agentPathView(rawView);
  if (!view || view === 'overview') throw notFound();
  const { cursor } = Route.useSearch();
  if (view === 'realms') return <PublicRealmsRoute source={data} locale={getLocale()} cursor={cursor} />;
  return <NamedAccountViewRoute view={view} />;
}

function NamedAccountViewRoute({
  view,
}: {
  view: Exclude<ReturnType<typeof agentPathView>, undefined | 'realms' | 'overview'>;
}) {
  const { handle, view: rawView } = Route.useParams();
  const { cursor: suppliedCursor } = Route.useSearch();
  const locale = getLocale();
  const router = useRouter();
  const location = useLocation();
  const loaded = Route.useLoaderData();
  const address = new URL(loaded.address, 'https://rezics.invalid');
  const searchStr = loaded.querySearch;
  const cursor = accountViewCursor(view, searchStr, suppliedCursor);
  const queryClient = useQueryClient();
  const query = agentViewQuery(handle, locale, view, cursor, searchStr);
  const { data, dataUpdatedAt } = useSuspenseQuery({
    ...query,
    ...(view === 'collections'
      ? { refetchOnMount: false, refetchOnWindowFocus: false, refetchOnReconnect: false }
      : {}),
  });
  const queryIdentity = JSON.stringify(query.queryKey);
  const withdrawal = useProfileCollectionReturn(queryIdentity);
  useEffect(() => {
    if (!['collections', 'discussion', 'posts', 'reviews'].includes(view)) return;
    // Cursor coordinates survive; predecessor response bodies do not become a second page cache.
    return () => {
      queryClient.removeQueries({ queryKey: JSON.parse(queryIdentity), exact: true });
    };
  }, [queryClient, queryIdentity, view]);
  const reading = useProfileReading({
    handle,
    locale,
    path: { kind: 'view', view: rawView },
    enabled: !withdrawal && data.kind === 'page',
    owner: data,
  });
  const windows = useAccountCollectionWindows({
    ...(!withdrawal && data.kind === 'page' ? { page: data.page } : {}),
    failure: data.kind === 'state' ? data.state : undefined,
    owner: handle,
    revision: dataUpdatedAt,
    view,
    locale,
    cursor: cursor ?? null,
    search: address.search,
    hash: address.hash,
    navigate: (href) => {
      router.history.push(`${address.pathname}${href}`);
    },
    retry: () => {
      void router.invalidate();
    },
  });
  if (withdrawal) return <PublicAccountState page {...withdrawal} />;
  if (data.kind === 'redirect') {
    throw redirect({ href: data.redirectTo, statusCode: 302, headers: { 'Cache-Control': 'private, no-store' } });
  }
  if (data.kind === 'state')
    return <PublicAccountState page state={data.state} retry={windows?.retry ?? (() => void router.invalidate())} />;
  return (
    <AccountCollectionWindowsScope value={windows}>
      <PublicProfilePage
        key={cursor ?? 'first'}
        profile={publicAccountProfileBinding}
        page={data.page}
        sourceQueryKey={query.queryKey}
        verification={data.verification}
        cursor={data.cursor ?? null}
        locale={locale}
        {...(view === 'posts' || view === 'reviews' || view === 'discussion'
          ? {
              contributionWindowRoute: {
                pathname: location.pathname,
                search: location.searchStr,
                hash: location.hash,
                retry: () => void router.invalidate(),
                activitySearch: view === 'posts' || view === 'discussion',
              },
            }
          : {})}
        messages={subjectPageMessages()}
        reading={reading}
        relations={data.relations}
        {...(data.operator ? { operator: data.operator } : {})}
        link={SubjectLink}
        view={view}
        tabs={data.tabs}
        overviewViews={data.overview.views}
        tabLabels={viewTabLabels()}
        base={`/${encodeURIComponent(locale)}/@${encodeURIComponent(handle)}`}
        heading={{
          title: data.title,
          label: viewLabel[view](),
          href: `/${encodeURIComponent(locale)}/@${encodeURIComponent(handle)}`,
        }}
        publicRealms={data.publicRealms}
        renderJsonLd={false}
      />
    </AccountCollectionWindowsScope>
  );
}

import { readRealmLink } from '../../community/admissions/route-read';
import { RealmEntry } from '../../community/admissions/entry';
import type { CommunityRoutePage } from '../../community/current-route-page';
import { RealmLinkNotFound } from '../../community/realm-link-recovery';
import { realmReadingSearch } from '../../community/realm-reading-return';
import { realmCataloguePageSearch } from '../../community/realm-catalogue-entry';
import { createFileRoute, redirect, useRouter } from '@tanstack/react-router';
import { useQuery } from '@tanstack/react-query';
import { useMemo } from 'react';
import { useSession } from '../../session/query';
import { personalRead } from '../../session/reading-policy';
import { usePinRefresh } from '../../community/realm-community/pin-refresh';
import { useCurrentCommunityRoutePage } from '../../community/current-route-page';
import { realmPageQuery, RealmPageLifetimeHost } from '../../community';
import { RealmPage } from '../../session/community-application';
import { getLocale } from '../../paraglide/runtime.js';
import { ClosedErrorPage } from '../../shell/closed';
import { realmPageHead } from '../../community/realm-head';
import { readRealmById } from '../../community/realm-management/route-read';

export const Route = createFileRoute('/realms/$id')({
  staticData: { publicCache: true },
  validateSearch: realmCataloguePageSearch,
  loaderDeps: ({ search }) => realmReadingSearch(search),
  loader: ({ params, context, abortController, location }) =>
    readRealmLink(
      context.queryClient,
      context.credentialMode,
      { kind: 'realm', id: params.id },
      abortController.signal,
      (credentialMode) =>
        readRealmById(
          { client: context.queryClient, credentialMode, signal: abortController.signal },
          params.id,
          (address) => {
            const fragment = new URL(location.publicHref, 'https://rezics.invalid').hash;
            throw redirect({
              href: `/${getLocale()}/realms/by-address/${encodeURIComponent(address)}${location.searchStr}${fragment}`,
              statusCode: 307,
              ...(credentialMode === 'session' ? { headers: { 'Cache-Control': 'private, no-store' } } : {}),
            });
          },
        ),
    ),
  head: ({ loaderData, params }) =>
    realmPageHead(
      loaderData && 'page' in loaderData && loaderData.admission.credentialMode === 'anonymous'
        ? loaderData.page
        : undefined,
      getLocale(),
      `/realms/${encodeURIComponent(params.id)}`,
    ),
  errorComponent: ClosedErrorPage,
  notFoundComponent: RealmLinkNotFound,
  component: RealmRoute,
});

function RealmRoute() {
  const initial = Route.useLoaderData();
  return 'page' in initial ? <Home initial={initial} /> : <RealmEntry initial={initial} />;
}

function Home({ initial }: { initial: CommunityRoutePage }) {
  const { id } = Route.useParams();
  const router = useRouter();
  const locale = getLocale();
  const { state } = useSession();
  const { credentialMode } = initial.admission;
  const request = useMemo(
    () => ({ target: { kind: 'realm' as const, id }, locale, credentialMode }),
    [id, locale, credentialMode],
  );
  const personal = personalRead.enabled && state === 'signed-in' && credentialMode === 'anonymous';
  const sessionPage = useQuery({ ...realmPageQuery(id, locale, 'session'), enabled: personal, retry: false });
  const located = sessionPage.isSuccess ? sessionPage.data.located : undefined;
  const current = useCurrentCommunityRoutePage({
    initial,
    request,
    personal,
    result: located?.kind === 'page' ? { page: located.page, admission: sessionPage.data!.admission } : undefined,
    fetching: sessionPage.isPending || sessionPage.isFetching,
    refetch: sessionPage.refetch,
  });
  const pinRead = usePinRefresh(current.admission, () =>
    personal ? sessionPage.refetch({ throwOnError: true }) : router.invalidate({ sync: true }),
  );
  return (
    <RealmPageLifetimeHost
      page={current.page}
      admission={current.admission}
      target={current.request.target}
      locale={locale}
      credentialMode={current.request.credentialMode}
    >
      <RealmPage
        page={current.page}
        realmTabs
        membershipCheck={current.membershipCheck}
        onCheckMembership={() => (personal ? sessionPage.refetch({ throwOnError: true }) : router.invalidate())}
        pinRead={pinRead}
      />
    </RealmPageLifetimeHost>
  );
}

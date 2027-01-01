import { readRealmLink } from '../../../community/admissions/route-read';
import { RealmEntry } from '../../../community/admissions/entry';
import type { CommunityRoutePage } from '../../../community/current-route-page';
import { RealmLinkNotFound } from '../../../community/realm-link-recovery';
import { realmReadingSearch } from '../../../community/realm-reading-return';
import { realmCataloguePageSearch } from '../../../community/realm-catalogue-entry';
import { createFileRoute, useRouter } from '@tanstack/react-router';
import { useQuery } from '@tanstack/react-query';
import { useMemo } from 'react';
import { usePinRefresh } from '../../../community/realm-community/pin-refresh';
import { useCurrentCommunityRoutePage } from '../../../community/current-route-page';
import { personalRead } from '../../../session/reading-policy';
import { useSession } from '../../../session/index';
import { addressedRealmQuery, RealmPageLifetimeHost } from '../../../community';
import { getLocale } from '../../../paraglide/runtime.js';
import { RealmPage } from '../../../session/community-application';
import { readNamedRealm } from '../../../community/realm-management/route-read';
import { ClosedErrorPage } from '../../../shell/closed';
import { realmPageHead } from '../../../community/realm-head';

export const Route = createFileRoute('/realms/by-address/$address')({
  staticData: { publicCache: true },
  validateSearch: realmCataloguePageSearch,
  loaderDeps: ({ search }) => realmReadingSearch(search),
  loader: ({ params, context, abortController }) =>
    readRealmLink(
      context.queryClient,
      context.credentialMode,
      { kind: 'address', address: params.address },
      abortController.signal,
      (credentialMode) =>
        readNamedRealm({ client: context.queryClient, credentialMode, signal: abortController.signal }, params.address),
    ),
  head: ({ loaderData, params }) =>
    realmPageHead(
      loaderData && 'page' in loaderData && loaderData.admission.credentialMode === 'anonymous'
        ? loaderData.page
        : undefined,
      getLocale(),
      `/realms/by-address/${encodeURIComponent((loaderData && 'page' in loaderData ? loaderData.page.realm.address : undefined) ?? params.address.toLowerCase())}`,
    ),
  errorComponent: ClosedErrorPage,
  notFoundComponent: RealmLinkNotFound,
  component: AddressedRealmRoute,
});

function AddressedRealmRoute() {
  const initial = Route.useLoaderData();
  return 'page' in initial ? <Home initial={initial} /> : <RealmEntry initial={initial} />;
}

function Home({ initial }: { initial: CommunityRoutePage }) {
  const { address } = Route.useParams();
  const router = useRouter();
  const locale = getLocale();
  const { state } = useSession();
  const { credentialMode } = initial.admission;
  const request = useMemo(
    () => ({ target: { kind: 'address' as const, address }, locale, credentialMode }),
    [address, locale, credentialMode],
  );
  const personal = personalRead.enabled && state === 'signed-in' && credentialMode === 'anonymous';
  const sessionPage = useQuery({ ...addressedRealmQuery(address, locale, 'session'), enabled: personal, retry: false });
  const current = useCurrentCommunityRoutePage({
    initial,
    request,
    personal,
    result: sessionPage.isSuccess ? sessionPage.data : undefined,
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

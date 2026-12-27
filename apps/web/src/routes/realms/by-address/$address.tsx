import { CommunityRouteNotFound, readCommunityRoute } from '../../../community/protected-route';
import { realmReadingSearch } from '../../../community/realm-reading-return';
import { realmCataloguePageSearch } from '../../../community/realm-catalogue-entry';
import { createFileRoute, Link, useRouter } from '@tanstack/react-router';
import { useQuery } from '@tanstack/react-query';
import { useMemo } from 'react';
import { Compass } from 'lucide-react';
import { buttonVariants } from '@rezics/ui/shadcn/button';
import { m } from '../../../paraglide/messages.js';
import { RouteState, routeStateControl } from '../../../shell/route-state';
import { CommunityReaderStatus, useCurrentCommunityRoutePage } from '../../../community/current-route-page';
import { personalRead } from '../../../session/reading-policy';
import { useSession } from '../../../session/index';
import { addressedRealmQuery } from '../../../community/realm-queries';
import { getLocale } from '../../../paraglide/runtime.js';
import { RealmPage } from '../../../session/community-application';
import { RealmPageLifetimeHost } from '../../../community/realm-page-lifetime';
import { readNamedRealm } from '../../../community/realm-management/route-read';
import { ClosedErrorPage } from '../../../shell/closed';
import { realmPageHead } from '../../../community/realm-head';

export const Route = createFileRoute('/realms/by-address/$address')({
  staticData: { publicCache: true },
  validateSearch: realmCataloguePageSearch,
  loaderDeps: ({ search }) => realmReadingSearch(search),
  loader: ({ params, context, abortController }) =>
    readCommunityRoute(context.queryClient, context.credentialMode, (credentialMode) =>
      readNamedRealm({ client: context.queryClient, credentialMode, signal: abortController.signal }, params.address),
    ),
  head: ({ loaderData, params }) =>
    realmPageHead(
      loaderData?.admission.credentialMode === 'anonymous' ? loaderData.page : undefined,
      getLocale(),
      `/realms/by-address/${encodeURIComponent(loaderData?.page.realm.address ?? params.address.toLowerCase())}`,
    ),
  errorComponent: ClosedErrorPage,
  notFoundComponent: MissingRealmAddress,
  component: AddressedRealmRoute,
});

function MissingRealmAddress({ data }: { data?: unknown }) {
  return (
    <CommunityRouteNotFound data={data}>
      <RouteState
        kind="missing"
        message={m.realm_address_missing()}
        recovery={
          <Link
            to="/realms/directory"
            search={{ view: 'all' }}
            preload={false}
            className={buttonVariants({ variant: 'link', className: routeStateControl })}
          >
            <Compass aria-hidden="true" />
            {m.realm_picker_browse()}
          </Link>
        }
      />
    </CommunityRouteNotFound>
  );
}

function AddressedRealmRoute() {
  const { address } = Route.useParams();
  const router = useRouter();
  const locale = getLocale();
  const { state } = useSession();
  const initial = Route.useLoaderData();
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

  return (
    <>
      <CommunityReaderStatus status={current.status} refetch={sessionPage.refetch} />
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
          onCheckMembership={() => (personal ? sessionPage.refetch({ throwOnError: true }) : router.invalidate())}
          onDiscussionPinsChanged={() => void (personal ? sessionPage.refetch() : router.invalidate())}
        />
      </RealmPageLifetimeHost>
    </>
  );
}

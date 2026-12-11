import { CommunityRouteNotFound, readCommunityRoute } from '../../../community/protected-route';
import { realmReadingSearch } from '../../../community/realm-reading-return';
import { realmCataloguePageSearch } from '../../../community/realm-catalogue-entry';
import { createFileRoute, useRouter } from '@tanstack/react-router';
import { useQuery } from '@tanstack/react-query';
import { useMemo } from 'react';
import { CommunityReaderStatus, useCurrentCommunityRoutePage } from '../../../community/current-route-page';
import { personalRead } from '../../../session/reading-policy';
import { useSession } from '../../../session/index';
import { addressedRealmQuery } from '../../../community/realm-queries';
import { getLocale } from '../../../paraglide/runtime.js';
import { RealmPage } from '../../../session/community-application';
import {
  awaitRealmPageRead,
  captureRealmPageAdmission,
  isObsoleteRealmPageRead,
  ObsoleteRealmPageReadError,
  releaseRealmPageRead,
  realmPageQueryResultIsCurrent,
  realmPageReadWasCancelled,
  realmPageReadResultWasReplaced,
  RealmPageLifetimeHost,
  type RealmPageAdmission,
  type RealmPageTarget,
} from '../../../community/realm-page-lifetime';
import type { RealmPageData } from '../../../community/realm-page-model';
import { ClosedErrorPage } from '../../../shell/closed';
import { realmPageHead } from '../../../community/realm-head';

type AddressLoaderData = { page: RealmPageData; admission: RealmPageAdmission };

export const Route = createFileRoute('/realms/by-address/$address')({
  staticData: { publicCache: true },
  validateSearch: realmCataloguePageSearch,
  loaderDeps: ({ search }) => realmReadingSearch(search),
  loader: ({ params, context, abortController }): Promise<AddressLoaderData> =>
    readCommunityRoute(context.queryClient, context.credentialMode, async (credentialMode) => {
      const locale = getLocale();
      const target: RealmPageTarget = { kind: 'address', address: params.address };
      const signal = abortController.signal;
      let original = captureRealmPageAdmission(context.queryClient, {
        target,
        locale,
        credentialMode,
        signal,
      });
      for (let attempt = 0; attempt < 2; attempt++) {
        if (signal.aborted || getLocale() !== locale) {
          releaseRealmPageRead(original);
          throw new ObsoleteRealmPageReadError();
        }
        const query = addressedRealmQuery(params.address, locale, credentialMode, original);
        try {
          let result = await awaitRealmPageRead(original, context.queryClient.ensureQueryData(query));
          if (signal.aborted || getLocale() !== locale) throw new ObsoleteRealmPageReadError();
          if (
            result.admission.readId !== original.readId ||
            !realmPageQueryResultIsCurrent(original, context.queryClient, query.queryKey, result)
          )
            result = await awaitRealmPageRead(original, context.queryClient.fetchQuery({ ...query, staleTime: 0 }));
          if (signal.aborted || getLocale() !== locale) throw new ObsoleteRealmPageReadError();
          if (
            result.admission.readId === original.readId &&
            realmPageQueryResultIsCurrent(original, context.queryClient, query.queryKey, result)
          ) {
            const data = { page: result.page, admission: result.admission } satisfies AddressLoaderData;
            if (!realmPageQueryResultIsCurrent(original, context.queryClient, query.queryKey, result))
              throw new ObsoleteRealmPageReadError();
            releaseRealmPageRead(original, true);
            return data;
          }
          throw new ObsoleteRealmPageReadError();
        } catch (error) {
          const cancelled = realmPageReadWasCancelled(original, context.queryClient);
          const replaced = realmPageReadResultWasReplaced(original, context.queryClient);
          releaseRealmPageRead(original);
          if (!isObsoleteRealmPageRead(error) && !cancelled) throw error;
          if (attempt > 0 || signal.aborted || getLocale() !== locale || replaced) {
            if (cancelled && !signal.aborted) throw new ObsoleteRealmPageReadError();
            throw error;
          }
          original = captureRealmPageAdmission(context.queryClient, {
            target,
            locale,
            credentialMode,
            signal,
          });
        }
      }
      throw new ObsoleteRealmPageReadError();
    }),
  head: ({ loaderData, params }) =>
    realmPageHead(
      loaderData?.admission.credentialMode === 'anonymous' ? loaderData.page : undefined,
      getLocale(),
      `/realms/by-address/${encodeURIComponent(loaderData?.page.realm.address ?? params.address.toLowerCase())}`,
    ),
  errorComponent: ClosedErrorPage,
  notFoundComponent: CommunityRouteNotFound,
  component: AddressedRealmRoute,
});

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
          onDiscussionPinsChanged={() => void (personal ? sessionPage.refetch() : router.invalidate())}
        />
      </RealmPageLifetimeHost>
    </>
  );
}

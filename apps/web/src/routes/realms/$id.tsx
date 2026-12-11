import { CommunityRouteNotFound, readCommunityRoute } from '../../community/protected-route';
import { realmReadingSearch } from '../../community/realm-reading-return';
import { realmCataloguePageSearch } from '../../community/realm-catalogue-entry';
import { createFileRoute, redirect, useRouter } from '@tanstack/react-router';
import { useQuery } from '@tanstack/react-query';
import { useMemo } from 'react';
import { useSession } from '../../session/query';
import { personalRead } from '../../session/reading-policy';
import { CommunityReaderStatus, useCurrentCommunityRoutePage } from '../../community/current-route-page';
import { realmPageQuery } from '../../community/realm-queries';
import { RealmPage } from '../../session/community-application';
import { getLocale } from '../../paraglide/runtime.js';
import { ClosedErrorPage } from '../../shell/closed';
import { realmPageHead } from '../../community/realm-head';
import type { RealmPageData } from '../../community/realm-page-model';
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
} from '../../community/realm-page-lifetime';

type RealmLoaderData = { page: RealmPageData; admission: RealmPageAdmission };

export const Route = createFileRoute('/realms/$id')({
  staticData: { publicCache: true },
  validateSearch: realmCataloguePageSearch,
  loaderDeps: ({ search }) => realmReadingSearch(search),
  loader: ({ params, context, abortController, location }) =>
    readCommunityRoute(context.queryClient, context.credentialMode, async (credentialMode) => {
      const locale = getLocale();
      const target: RealmPageTarget = { kind: 'realm', id: params.id };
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
        const query = realmPageQuery(params.id, locale, credentialMode, original);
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
            result.admission.readId !== original.readId ||
            !realmPageQueryResultIsCurrent(original, context.queryClient, query.queryKey, result)
          )
            throw new ObsoleteRealmPageReadError();
          const { located, admission } = result;
          if (located.kind === 'redirect') {
            if (!realmPageQueryResultIsCurrent(original, context.queryClient, query.queryKey, result))
              throw new ObsoleteRealmPageReadError();
            releaseRealmPageRead(original);
            const fragment = new URL(location.publicHref, 'https://rezics.invalid').hash;
            throw redirect({
              href: `/${locale}/realms/by-address/${encodeURIComponent(located.address)}${location.searchStr}${fragment}`,
              statusCode: 307,
              ...(credentialMode === 'session' ? { headers: { 'Cache-Control': 'private, no-store' } } : {}),
            });
          }
          const data = { page: located.page, admission } satisfies RealmLoaderData;
          if (!realmPageQueryResultIsCurrent(original, context.queryClient, query.queryKey, result))
            throw new ObsoleteRealmPageReadError();
          releaseRealmPageRead(original, true);
          return data;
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
      `/realms/${encodeURIComponent(params.id)}`,
    ),
  errorComponent: ClosedErrorPage,
  notFoundComponent: CommunityRouteNotFound,
  component: RealmRoute,
});

function RealmRoute() {
  const { id } = Route.useParams();
  const router = useRouter();
  const locale = getLocale();
  const { state } = useSession();
  const initial = Route.useLoaderData();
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

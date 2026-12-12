import { createFileRoute, notFound, useRouter } from '@tanstack/react-router';
import { useMemo } from 'react';
import { useCurrentCommunityRoutePage } from '../../community/current-route-page';
import { managementSearch } from '../../community/realm-management/address';
import { readRealmById } from '../../community/realm-management/route-read';
import { RealmManagement } from '../../community/realm-management/workspace';
import { RealmPageLifetimeHost } from '../../community/realm-page-lifetime';
import { m } from '../../paraglide/messages.js';
import { getLocale } from '../../paraglide/runtime.js';
import { useCommunityApplication } from '../../session/community-application';
import { requireSignedIn } from '../../session/guard';
import { ClosedErrorPage } from '../../shell/closed';
import { pageHead } from '../../shell/head';
import { pageHeadContext } from '../../shell/head-context';

export const Route = createFileRoute('/realms/$id_/manage')({
  // Keep the admitted workspace mounted while the root outlet waits for this section's guard.
  staticData: { publicCache: false, readingWindowSearch: /^section$/ },
  beforeLoad: requireSignedIn,
  gcTime: 0,
  // A section switch keeps the same mounted reader and its private drafts. An invalidation still rereads Home.
  staleTime: Infinity,
  validateSearch: managementSearch,
  loader: ({ params, context, abortController }) =>
    readRealmById(
      { client: context.queryClient, credentialMode: 'session', signal: abortController.signal },
      params.id,
    ),
  head: ({ match }) =>
    pageHead({ title: m.rw_realm_manage(), robots: 'noindex, nofollow' }, pageHeadContext(match.pathname)),
  errorComponent: ClosedErrorPage,
  component: ManageRealmRoute,
});

function ManageRealmRoute() {
  const { id } = Route.useParams();
  const search = Route.useSearch();
  const initial = Route.useLoaderData();
  const router = useRouter();
  const application = useCommunityApplication();
  const locale = getLocale();
  const target = initial.admission.target;
  const request = useMemo(() => ({ target, locale, credentialMode: 'session' as const }), [target, locale]);
  const { page, admission } = useCurrentCommunityRoutePage({
    initial,
    request,
    personal: false,
    result: undefined,
    fetching: false,
    refetch: () => router.invalidate(),
  });
  if (page.realm.id !== id || page.realm.presentation?.state === 'hidden') throw notFound();
  return (
    <RealmPageLifetimeHost page={page} admission={admission} {...request}>
      <RealmManagement
        key={JSON.stringify([
          id,
          locale,
          admission.sessionRevision,
          admission.sessionSubject,
          admission.sessionCredentialFingerprint,
        ])}
        page={page}
        application={application}
        search={search}
      />
    </RealmPageLifetimeHost>
  );
}

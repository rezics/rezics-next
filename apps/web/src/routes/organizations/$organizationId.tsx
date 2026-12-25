import { createFileRoute, useRouter } from '@tanstack/react-router';
import { requireSignedIn } from '../../session/guard';
import { pageHead } from '../../shell/head';
import { pageHeadContext } from '../../shell/head-context';
import { m } from '../../paraglide/messages.js';
import { readAccountManagement } from '../../accounts/management/actions';
import { readManagementWindow, useManagementWindow } from '../../accounts/management/window-route';
import { readCursors } from '../../accounts/management/data';
import { AccountManagementPage } from '../../accounts/management/pages';

export const Route = createFileRoute('/organizations/$organizationId')({
  staticData: { publicCache: false, readingWindowSearch: /^(membersCursor|operatorsCursor)$/ },
  beforeLoad: requireSignedIn,
  validateSearch: readCursors,
  loaderDeps: ({ search }) => search,
  gcTime: 0,
  loader: ({ params, deps, abortController, context }) =>
    readManagementWindow(context.queryClient, params.organizationId, abortController.signal, (signal) =>
      readAccountManagement({ data: { accountId: params.organizationId, ...deps }, signal }),
    ),
  head: ({ match }) =>
    pageHead({ title: m.managed_detail_title(), robots: 'noindex, nofollow' }, pageHeadContext(match.pathname)),
  component: OrganizationRoute,
});
function OrganizationRoute() {
  const router = useRouter();
  const cursors = Route.useSearch();
  const { organizationId } = Route.useParams();
  const window = useManagementWindow({
    read: Route.useLoaderData(),
    cursors,
    target: organizationId,
    navigate: (search) => {
      void router.navigate({ to: '.', search, resetScroll: false });
    },
    retry: () => {
      void router.invalidate();
    },
  });
  const { page } = window;
  const current =
    page.state === 'ready' &&
    (page.value.account.kind !== 'organization' || page.value.account.id !== organizationId || !page.value.role)
      ? { state: 'missing' as const }
      : page;
  return (
    <AccountManagementPage
      page={current}
      organizationViewerId={window.viewerId}
      cursors={cursors}
      navigation={window.navigation}
      retry={window.retry}
    />
  );
}

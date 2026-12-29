import { createFileRoute, Outlet, useRouterState } from '@tanstack/react-router';
import { requireSignedIn } from '../../session/guard';
import { pageHead } from '../../shell/head';
import { pageHeadContext } from '../../shell/head-context';
import { m } from '../../paraglide/messages.js';
import { detailRouteOptions } from '../../accounts/management/route-options';
import { loadManagedAccount } from '../../accounts/management/route-loaders';
import { ManagedAccountDetail } from '../../accounts/management/detail-route';

export const Route = createFileRoute('/accounts/$accountId')({
  ...detailRouteOptions,
  beforeLoad: requireSignedIn,
  loader: (request) => loadManagedAccount(request.params.accountId, request),
  head: ({ match }) =>
    pageHead({ title: m.managed_detail_title(), robots: 'noindex, nofollow' }, pageHeadContext(match.pathname)),
  component: AccountRoute,
});
function AccountRoute() {
  const hasChild = useRouterState({ select: (state) => state.matches.at(-1)?.routeId !== Route.id });
  return hasChild ? <Outlet /> : <AccountWindow />;
}
function AccountWindow() {
  return (
    <ManagedAccountDetail
      accountId={Route.useParams().accountId}
      cursors={Route.useSearch()}
      read={Route.useLoaderData()}
    />
  );
}

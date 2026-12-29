import { createFileRoute } from '@tanstack/react-router';
import { requireSignedIn } from '../../session/guard';
import { pageHead } from '../../shell/head';
import { pageHeadContext } from '../../shell/head-context';
import { m } from '../../paraglide/messages.js';
import { detailRouteOptions } from '../../accounts/management/route-options';
import { loadManagedAccount } from '../../accounts/management/route-loaders';
import { ManagedAccountDetail } from '../../accounts/management/detail-route';

export const Route = createFileRoute('/organizations/$organizationId')({
  ...detailRouteOptions,
  beforeLoad: requireSignedIn,
  loader: (request) => loadManagedAccount(request.params.organizationId, request),
  head: ({ match }) =>
    pageHead({ title: m.managed_detail_title(), robots: 'noindex, nofollow' }, pageHeadContext(match.pathname)),
  component: OrganizationRoute,
});
function OrganizationRoute() {
  return (
    <ManagedAccountDetail
      organizationId={Route.useParams().organizationId}
      cursors={Route.useSearch()}
      read={Route.useLoaderData()}
    />
  );
}

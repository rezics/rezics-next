import { createFileRoute } from '@tanstack/react-router';
import { requireSignedIn } from '../../session/guard';
import { pageHead } from '../../shell/head';
import { pageHeadContext } from '../../shell/head-context';
import { m } from '../../paraglide/messages.js';
import { directoryRouteOptions } from '../../accounts/management/route-options';
import { loadManagedAccounts } from '../../accounts/management/route-loaders';
import { ManagedAccountsDirectory } from '../../accounts/management/directory-route';

export const Route = createFileRoute('/accounts/')({
  ...directoryRouteOptions,
  beforeLoad: requireSignedIn,
  loader: loadManagedAccounts,
  head: ({ match }) =>
    pageHead({ title: m.managed_title(), robots: 'noindex, nofollow' }, pageHeadContext(match.pathname)),
  component: AccountsRoute,
});
function AccountsRoute() {
  const cursors = Route.useSearch();
  return <ManagedAccountsDirectory cursors={cursors} read={Route.useLoaderData()} />;
}

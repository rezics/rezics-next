import { createFileRoute } from '@tanstack/react-router';
import { requireSignedIn } from '../../session/guard';
import { pageHead } from '../../shell/head';
import { pageHeadContext } from '../../shell/head-context';
import { m } from '../../paraglide/messages.js';
import { readManagedAccounts } from '../../accounts/management/actions';
import { readManagementWindow } from '../../accounts/management/window-route';
import { readCursors } from '../../accounts/management/data';
import { ManagedAccountsDirectory } from '../../accounts/management/directory-route';

export const Route = createFileRoute('/accounts/')({
  staticData: { publicCache: false, readingWindowSearch: /^(organizationsCursor|operatorsCursor)$/ },
  beforeLoad: requireSignedIn,
  validateSearch: readCursors,
  loaderDeps: ({ search }) => search,
  gcTime: 0,
  loader: ({ deps, abortController, context }) =>
    readManagementWindow(context.queryClient, 'inventory', abortController.signal, (signal) =>
      readManagedAccounts({ data: deps, signal }),
    ),
  head: ({ match }) =>
    pageHead({ title: m.managed_title(), robots: 'noindex, nofollow' }, pageHeadContext(match.pathname)),
  component: AccountsRoute,
});
function AccountsRoute() {
  const cursors = Route.useSearch();
  return <ManagedAccountsDirectory cursors={cursors} read={Route.useLoaderData()} />;
}

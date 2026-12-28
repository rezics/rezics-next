import { createFileRoute } from '@tanstack/react-router';
import { requireSignedIn } from '../../session/guard';
import { pageHead } from '../../shell/head';
import { pageHeadContext } from '../../shell/head-context';
import { ClosedErrorPage } from '../../shell/closed';
import { m } from '../../paraglide/messages.js';
import { loadRealmSetupRoute, realmSetupSearch } from '../../community/realm-setup-route';
import { RealmSetupPage } from '../../community/realm-setup-page';

export { loadRealmSetupRoute };

export const Route = createFileRoute('/realms/new')({
  beforeLoad: requireSignedIn,
  validateSearch: realmSetupSearch,
  loaderDeps: ({ search }) => search,
  loader: async ({ context, deps }) => loadRealmSetupRoute(context.queryClient, deps),
  head: ({ match }) =>
    pageHead(
      {
        title: match.search.realmId ? m.realm_setup_entry() : m.realm_setup_create_realm(),
        robots: 'noindex, nofollow',
      },
      pageHeadContext(match.pathname),
    ),
  errorComponent: ClosedErrorPage,
  component: () => {
    const { initial, admission } = Route.useLoaderData();
    return (
      <RealmSetupPage
        key={Route.useSearch().realmId ?? 'new'}
        initial={initial}
        admission={admission}
        realmId={Route.useSearch().realmId}
      />
    );
  },
});

import { createFileRoute, redirect } from '@tanstack/react-router';
import { realmBrowseSearch } from '../../zones/directory/role';
import { RealmDirectory } from '../../community/realm-discovery/directory';
import { m } from '../../paraglide/messages.js';
import { getLocale } from '../../paraglide/runtime.js';
import { pageHead } from '../../shell/head';
import { pageHeadContext } from '../../shell/head-context';
import { SiteZoneUnavailable } from '../../zones/directory/unavailable';
import { loadSiteZone } from '../../zones/directory/server';

export const Route = createFileRoute('/realms/directory')({
  validateSearch: realmBrowseSearch,
  loaderDeps: ({ search }) => search,
  codeSplitGroupings: [['component'], ['pendingComponent'], ['errorComponent'], ['notFoundComponent']],
  preload: false,
  shouldReload: true,
  loader: {
    staleReloadMode: 'blocking',
    handler: async ({ deps, location }) => {
      const host = await loadSiteZone({ data: 'realms' });
      if (host.kind === 'zone')
        throw redirect({
          to: '/zones/$id',
          params: { id: host.id },
          search: deps,
          hash: location.hash,
          headers: { 'cache-control': 'private, no-store' },
          replace: true,
        });
      return host;
    },
  },
  head: ({ match }) =>
    pageHead(
      { title: match.search.view || match.search.sort ? m.realm_directory_heading() : m.following_kind_realm() },
      pageHeadContext(match.pathname),
    ),
  component: RealmDirectoryRoute,
});

function RealmDirectoryRoute() {
  const { view, sort = 'all' } = Route.useSearch();
  const navigate = Route.useNavigate();
  const host = Route.useLoaderData();
  if (host.kind === 'unavailable') return <SiteZoneUnavailable />;
  return (
    <RealmDirectory
      locale={getLocale()}
      sort={sort}
      catalogue={view === 'all'}
      onSortChange={(next) => void navigate({ search: next === 'all' ? { view: 'all' } : { sort: next } })}
    />
  );
}

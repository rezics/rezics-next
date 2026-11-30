import { createFileRoute, redirect } from '@tanstack/react-router';
import type { RealmDiscoverySort } from '../../community/realm-discovery';
import { RealmDirectory } from '../../community/realm-discovery/directory';
import { m } from '../../paraglide/messages.js';
import { getLocale } from '../../paraglide/runtime.js';
import { pageHead } from '../../shell/head';
import { pageHeadContext } from '../../shell/head-context';
import { loadRealmDirectoryZoneId } from '../../zones/directory/server';

export const Route = createFileRoute('/realms/directory')({
  validateSearch: (search: Record<string, unknown>): { sort?: Exclude<RealmDiscoverySort, 'all'> } =>
    search.sort === 'popular' || search.sort === 'trending' ? { sort: search.sort } : {},
  loaderDeps: ({ search: { sort } }) => ({ sort }),
  codeSplitGroupings: [['component'], ['pendingComponent'], ['errorComponent'], ['notFoundComponent']],
  preload: false,
  shouldReload: true,
  loader: {
    staleReloadMode: 'blocking',
    handler: async ({ deps: { sort }, location }) => {
      const id = await loadRealmDirectoryZoneId();
      if (id)
        throw redirect({
          to: '/zones/$id',
          params: { id },
          search: sort ? { sort } : {},
          hash: location.hash,
          headers: { 'cache-control': 'private, no-store' },
          replace: true,
        });
    },
  },
  head: ({ match }) => pageHead({ title: m.realm_directory_heading() }, pageHeadContext(match.pathname)),
  component: RealmDirectoryRoute,
});

function RealmDirectoryRoute() {
  const { sort = 'all' } = Route.useSearch();
  const navigate = Route.useNavigate();
  return (
    <RealmDirectory
      locale={getLocale()}
      sort={sort}
      onSortChange={(next) => void navigate({ search: next === 'all' ? {} : { sort: next } })}
    />
  );
}

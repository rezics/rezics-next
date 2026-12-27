import { createFileRoute, redirect } from '@tanstack/react-router';
import { admitPageRead } from '../../features/pages/page-read-failure';
import { m } from '../../paraglide/messages.js';
import { getLocale } from '../../paraglide/runtime.js';
import { ZoneDirectoryError, ZoneDirectoryPage } from '../../zones/directory/page';
import { zoneBrowseSearch } from '../../zones/directory/role';
import { SiteZoneUnavailable } from '../../zones/directory/unavailable';
import { loadZoneDirectory } from '../../zones/directory/server';

export const Route = createFileRoute('/zones/')({
  validateSearch: zoneBrowseSearch,
  loaderDeps: ({ search }) => search,
  // The pinned code splitter wraps split loaders as functions, dropping the reload mode.
  codeSplitGroupings: [['component'], ['pendingComponent'], ['errorComponent'], ['notFoundComponent']],
  preload: false,
  shouldReload: true,
  loader: {
    staleReloadMode: 'blocking',
    handler: async ({ deps, location }) => {
      const { view, ...listing } = deps;
      const { cursor, primaryLanguage } = listing;
      const outcome = admitPageRead(await loadZoneDirectory({ data: listing }));
      if (outcome.kind === 'zone')
        throw redirect({
          to: '/zones/$id',
          params: { id: outcome.id },
          search: {
            ...(view ? { view } : {}),
            ...(cursor ? { directoryCursor: cursor } : {}),
            ...(primaryLanguage ? { primaryLanguage } : {}),
          },
          hash: location.hash,
          headers: { 'cache-control': 'private, no-store' },
          replace: true,
        });
      return outcome;
    },
  },
  head: ({ loaderData, match }) => {
    const { view, primaryLanguage, cursor } = match.search;
    const title = view || primaryLanguage || cursor ? m.zone_directory_heading : m.following_kind_zone;
    return { meta: [{ title: title({}, { locale: loaderData?.kind === 'ready' ? loaderData.locale : getLocale() }) }] };
  },
  component: Directory,
  errorComponent: DirectoryError,
});

function Directory() {
  const { view, cursor, primaryLanguage } = Route.useSearch();
  const navigate = Route.useNavigate();
  const outcome = Route.useLoaderData();
  if (outcome.kind === 'unavailable') return <SiteZoneUnavailable />;
  return (
    <ZoneDirectoryPage
      {...outcome}
      catalogue={view === 'all'}
      {...(cursor ? { cursor } : {})}
      {...(primaryLanguage ? { primaryLanguage } : {})}
      onLanguageChange={(primaryLanguage) =>
        void navigate({ search: primaryLanguage ? { primaryLanguage } : { view: 'all' } })
      }
    />
  );
}

function DirectoryError({ error, reset }: { error: unknown; reset?: () => void }) {
  const { cursor, primaryLanguage } = Route.useSearch();
  return (
    <ZoneDirectoryError
      error={error}
      reset={reset}
      locale={getLocale()}
      cursor={cursor}
      {...(primaryLanguage ? { primaryLanguage } : {})}
    />
  );
}

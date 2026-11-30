import { createFileRoute, redirect } from '@tanstack/react-router';
import { admitPageRead } from '../../features/pages/page-read-failure';
import { m } from '../../paraglide/messages.js';
import { getLocale } from '../../paraglide/runtime.js';
import { ClosedErrorPage } from '../../shell/closed';
import { ZoneDirectoryFirstPage, ZoneDirectoryPage } from '../../zones/directory/page';
import { zoneDirectorySearch } from '../../zones/directory/role';
import { loadZoneDirectory } from '../../zones/directory/server';

export const Route = createFileRoute('/zones/')({
  validateSearch: zoneDirectorySearch,
  loaderDeps: ({ search }) => search,
  // The pinned code splitter wraps split loaders as functions, dropping the reload mode.
  codeSplitGroupings: [['component'], ['pendingComponent'], ['errorComponent'], ['notFoundComponent']],
  preload: false,
  shouldReload: true,
  loader: {
    staleReloadMode: 'blocking',
    handler: async ({ deps, location }) => {
      const { cursor, primaryLanguage } = deps;
      const outcome = admitPageRead(await loadZoneDirectory({ data: deps }));
      if (outcome.kind === 'zone')
        throw redirect({
          to: '/zones/$id',
          params: { id: outcome.id },
          search: {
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
  head: ({ loaderData }) => ({
    meta: [{ title: m.zone_directory_heading({}, { locale: loaderData?.locale ?? getLocale() }) }],
  }),
  component: Directory,
  errorComponent: DirectoryError,
});

function Directory() {
  const search = Route.useSearch();
  const navigate = Route.useNavigate();
  return (
    <ZoneDirectoryPage
      {...Route.useLoaderData()}
      {...search}
      onLanguageChange={(primaryLanguage) => void navigate({ search: primaryLanguage ? { primaryLanguage } : {} })}
    />
  );
}

function DirectoryError({ error, reset }: { error: unknown; reset?: () => void }) {
  const { cursor, primaryLanguage } = Route.useSearch();
  return (
    <>
      <ClosedErrorPage error={error} {...(reset ? { reset } : {})} />
      {cursor ? (
        <ZoneDirectoryFirstPage locale={getLocale()} {...(primaryLanguage ? { primaryLanguage } : {})} />
      ) : null}
    </>
  );
}

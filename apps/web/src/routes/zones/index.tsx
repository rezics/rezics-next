import { createFileRoute } from '@tanstack/react-router';
import { admitPageRead } from '../../features/pages/page-read-failure';
import { m } from '../../paraglide/messages.js';
import { getLocale } from '../../paraglide/runtime.js';
import { ClosedErrorPage } from '../../shell/closed';
import { ZoneDirectoryFirstPage, ZoneDirectoryPage } from '../../zones/directory/page';
import { loadZoneDirectory } from '../../zones/directory/server';
import { zonePageSearch } from '../../zones/visit';

export const Route = createFileRoute('/zones/')({
  validateSearch: zonePageSearch,
  loaderDeps: ({ search }) => ({ cursor: search.cursor }),
  // The pinned code splitter wraps split loaders as functions, dropping the reload mode.
  codeSplitGroupings: [['component'], ['pendingComponent'], ['errorComponent'], ['notFoundComponent']],
  preload: false,
  shouldReload: true,
  loader: {
    staleReloadMode: 'blocking',
    handler: async ({ deps }) => admitPageRead(await loadZoneDirectory({ data: deps.cursor })),
  },
  head: ({ loaderData }) => ({
    meta: [{ title: m.zone_directory_heading({}, { locale: loaderData?.locale ?? getLocale() }) }],
  }),
  component: Directory,
  errorComponent: DirectoryError,
});

function Directory() {
  const { cursor } = Route.useSearch();
  return <ZoneDirectoryPage {...Route.useLoaderData()} {...(cursor ? { cursor } : {})} />;
}

function DirectoryError({ error, reset }: { error: unknown; reset?: () => void }) {
  const { cursor } = Route.useSearch();
  return (
    <>
      <ClosedErrorPage error={error} {...(reset ? { reset } : {})} />
      {cursor ? <ZoneDirectoryFirstPage locale={getLocale()} /> : null}
    </>
  );
}

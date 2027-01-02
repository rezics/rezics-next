import { BrowseByType } from '../../discovery/browse';
import { createFileRoute, notFound, useLocation, useRouter } from '@tanstack/react-router';
import { RealmDirectory } from '../../community/realm-discovery/directory';
import { PageReadError } from '../../features/pages/page-read-failure';
import { m } from '../../paraglide/messages.js';
import { getLocale } from '../../paraglide/runtime.js';
import { ZoneDirectoryError, ZoneDirectoryPage } from '../../zones/directory/page';
import { directoryZoneSearch } from '../../zones/directory/role';
import { ZoneRouteError, ZoneRouteNotFound } from '../../zones/selection-recovery';
import { ZoneComposedPage, ZoneReadBoundary, ZoneShell } from '../../zones/zone-shell';
import { ZonePageSurface } from '../../zones/zone-page-surface';
import { zoneRouteTitle } from '../../zones/route-title';
import { zoneReadSearch, zoneVisitSearch } from '../../zones/visit';
import { readZonePageRequest } from '../../zones/zone-read';

export const Route = createFileRoute('/zones/$id')({
  staticData: { sessionReread: true },
  validateSearch: (search: Record<string, unknown>) => {
    const parsed = directoryZoneSearch(search);
    if (search.selection !== undefined && !parsed.selection) throw notFound();
    return parsed;
  },
  loaderDeps: ({ search }) => ({
    ...zoneReadSearch(search),
    directoryCursor: search.directoryCursor,
    primaryLanguage: search.primaryLanguage,
  }),
  // A directory window is current public disclosure. Keep its loader blocking after splitting.
  codeSplitGroupings: [['component'], ['pendingComponent'], ['errorComponent'], ['notFoundComponent']],
  preload: false,
  shouldReload: true,
  loader: {
    staleReloadMode: 'blocking',
    handler: ({ params, context, deps }) =>
      readZonePageRequest({
        data: {
          id: params.id,
          locale: getLocale(),
          target: { route: '' },
          ...(context.credentialMode === undefined ? {} : { credentialMode: context.credentialMode }),
          ...(deps.selection ? { selection: deps.selection } : {}),
          ...(deps.cursor ? { cursor: deps.cursor } : {}),
          ...(deps.directoryCursor ? { directoryCursor: deps.directoryCursor } : {}),
          ...(deps.primaryLanguage ? { directoryPrimaryLanguage: deps.primaryLanguage } : {}),
        },
      }),
  },
  head: ({ loaderData }) => ({
    meta: [
      {
        title: loaderData?.kind === 'page' ? zoneRouteTitle(loaderData.page, getLocale()) : m.not_found_heading(),
      },
    ],
  }),
  component: ZoneHomeRoute,
  notFoundComponent: ZoneRouteNotFound,
  errorComponent: ZoneRouteError,
});

function ZoneHomeRoute() {
  const { id } = Route.useParams();
  const search = Route.useSearch();
  const { directoryCursor, primaryLanguage, sort = 'all' } = search;
  const navigate = Route.useNavigate();
  const initial = Route.useLoaderData();
  const { credentialMode } = Route.useRouteContext();
  const locale = getLocale();
  const fragment = useLocation({ select: (location) => location.hash });
  const router = useRouter();
  const nonce = router.options.ssr?.nonce;
  return (
    <ZoneReadBoundary
      initial={initial}
      request={{
        id,
        locale,
        target: { route: '' },
        ...(credentialMode === undefined ? {} : { credentialMode }),
        ...zoneReadSearch(search),
        ...(directoryCursor ? { directoryCursor } : {}),
        ...(primaryLanguage ? { directoryPrimaryLanguage: primaryLanguage } : {}),
      }}
    >
      {({ page, siteHome, cursorRestarted, reader }) => {
        const location = zoneVisitSearch(search, cursorRestarted);
        const { cursor } = location;
        if (!siteHome || siteHome.kind === 'authored')
          return (
            <ZoneComposedPage
              routeWindow={
                cursorRestarted
                  ? undefined
                  : {
                      reader,
                      replace: (cursor) => {
                        if (router.state.status === 'pending') return;
                        void navigate({ search: { ...search, cursor }, replace: true, resetScroll: false, hash: true });
                      },
                    }
              }
              fragment={fragment}
              page={page}
              siteHome={siteHome?.kind === 'authored'}
              visit={{
                locale,
                zoneId: id,
                target: { kind: 'route', route: '' },
                ...location,
              }}
              {...(nonce !== undefined ? { nonce } : {})}
            />
          );

        const heading = zoneRouteTitle(page, locale);
        return (
          <ZoneShell zone={page.zone} locale={locale}>
            <ZonePageSurface zone={page.zone} document={page.document}>
              {() => {
                if (siteHome.kind === 'catalogue')
                  return <BrowseByType heading={heading} occupations={siteHome.occupations} />;
                if (siteHome.kind === 'realms')
                  return (
                    <RealmDirectory
                      locale={locale}
                      sort={sort}
                      zoneId={id}
                      catalogue={search.view === 'all'}
                      heading={heading}
                      onSortChange={(next) =>
                        void navigate({ search: next === 'all' ? { view: 'all' } : { sort: next } })
                      }
                    />
                  );
                if (siteHome.listing.kind === 'ready')
                  return (
                    <ZoneDirectoryPage
                      locale={locale}
                      page={siteHome.listing.page}
                      catalogue={search.view === 'all'}
                      zoneId={id}
                      {...(cursor ? { compositionCursor: cursor } : {})}
                      heading={heading}
                      {...(directoryCursor ? { cursor: directoryCursor } : {})}
                      {...(primaryLanguage ? { primaryLanguage } : {})}
                      onLanguageChange={(next) =>
                        void navigate({
                          search: {
                            ...(cursor ? { cursor } : {}),
                            ...(next ? { primaryLanguage: next } : { view: 'all' }),
                          },
                        })
                      }
                    />
                  );
                const { code, status, retryAfter } = siteHome.listing.failure;
                return (
                  <ZoneDirectoryError
                    error={new PageReadError(code, status, retryAfter)}
                    cursor={directoryCursor}
                    {...(cursor ? { compositionCursor: cursor } : {})}
                    locale={locale}
                    zoneId={id}
                    {...(primaryLanguage ? { primaryLanguage } : {})}
                  />
                );
              }}
            </ZonePageSurface>
          </ZoneShell>
        );
      }}
    </ZoneReadBoundary>
  );
}

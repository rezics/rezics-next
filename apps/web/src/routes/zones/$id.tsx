import { createFileRoute, useRouter } from '@tanstack/react-router';
import { RealmDirectory } from '../../community/realm-discovery/directory';
import { PageReadError } from '../../features/pages/page-read-failure';
import { m } from '../../paraglide/messages.js';
import { getLocale } from '../../paraglide/runtime.js';
import { ClosedErrorPage } from '../../shell/closed';
import { ZoneDirectoryFirstPage, ZoneDirectoryPage } from '../../zones/directory/page';
import { directoryZoneSearch } from '../../zones/directory/role';
import { ZoneComposedPage, ZonePageSurface, ZoneReadBoundary, ZoneShell } from '../../zones/zone-shell';
import { zonePageTitle } from '../../zones/zone-title';
import { readZonePageRequest } from '../../zones/zone-read';

export const Route = createFileRoute('/zones/$id')({
  staticData: { sessionReread: true },
  validateSearch: directoryZoneSearch,
  loaderDeps: ({ search: { cursor, directoryCursor, primaryLanguage } }) => ({
    cursor,
    directoryCursor,
    primaryLanguage,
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
          ...(deps.cursor ? { cursor: deps.cursor } : {}),
          ...(deps.directoryCursor ? { directoryCursor: deps.directoryCursor } : {}),
          ...(deps.primaryLanguage ? { directoryPrimaryLanguage: deps.primaryLanguage } : {}),
        },
      }),
  },
  head: ({ loaderData }) => ({
    meta: [
      {
        title:
          loaderData?.kind === 'page' ? zonePageTitle(loaderData.page.zone, '', getLocale()) : m.not_found_heading(),
      },
    ],
  }),
  component: ZoneHomeRoute,
});

function ZoneHomeRoute() {
  const { id } = Route.useParams();
  const { cursor, directoryCursor, primaryLanguage, sort = 'all' } = Route.useSearch();
  const navigate = Route.useNavigate();
  const initial = Route.useLoaderData();
  const { credentialMode } = Route.useRouteContext();
  const locale = getLocale();
  const nonce = useRouter().options.ssr?.nonce;
  return (
    <ZoneReadBoundary
      initial={initial}
      request={{
        id,
        locale,
        target: { route: '' },
        ...(credentialMode === undefined ? {} : { credentialMode }),
        ...(cursor ? { cursor } : {}),
        ...(directoryCursor ? { directoryCursor } : {}),
        ...(primaryLanguage ? { directoryPrimaryLanguage: primaryLanguage } : {}),
      }}
    >
      {({ page, directory }) => {
        if (!directory)
          return (
            <ZoneComposedPage
              page={page}
              visit={{
                locale,
                zoneId: id,
                target: { kind: 'route', route: '' },
                ...(cursor ? { cursor } : {}),
              }}
              {...(nonce !== undefined ? { nonce } : {})}
            />
          );

        const heading = zonePageTitle(page.zone, '', locale);
        return (
          <ZoneShell zone={page.zone} locale={locale}>
            <ZonePageSurface zone={page.zone} document={page.document}>
              {() => {
                if (directory.kind === 'realms')
                  return (
                    <RealmDirectory
                      locale={locale}
                      sort={sort}
                      heading={heading}
                      onSortChange={(next) => void navigate({ search: next === 'all' ? {} : { sort: next } })}
                    />
                  );
                if (directory.listing.kind === 'ready')
                  return (
                    <ZoneDirectoryPage
                      locale={locale}
                      page={directory.listing.page}
                      zoneId={id}
                      heading={heading}
                      {...(directoryCursor ? { cursor: directoryCursor } : {})}
                      {...(primaryLanguage ? { primaryLanguage } : {})}
                      onLanguageChange={(next) =>
                        void navigate({
                          search: { ...(cursor ? { cursor } : {}), ...(next ? { primaryLanguage: next } : {}) },
                        })
                      }
                    />
                  );
                const { code, status, retryAfter } = directory.listing.failure;
                return (
                  <>
                    <ClosedErrorPage error={new PageReadError(code, status, retryAfter)} />
                    {directoryCursor ? (
                      <ZoneDirectoryFirstPage
                        locale={locale}
                        zoneId={id}
                        {...(primaryLanguage ? { primaryLanguage } : {})}
                      />
                    ) : null}
                  </>
                );
              }}
            </ZonePageSurface>
          </ZoneShell>
        );
      }}
    </ZoneReadBoundary>
  );
}

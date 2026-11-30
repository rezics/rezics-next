import '#dev-route-styles/books/reader/display-settings.css';
import '#dev-route-styles/threads/post-reading.css';
import { createFileRoute, useRouter } from '@tanstack/react-router';
import { m } from '../../paraglide/messages.js';
import { getLocale } from '../../paraglide/runtime.js';
import { ZoneComposedPage, ZoneReadBoundary } from '../../zones/zone-shell';
import { zonePageTitle } from '../../zones/zone-title';
import { readZonePageRequest } from '../../zones/zone-read';
import { zoneLocationSearch, zonePageSearch } from '../../zones/visit';

export const Route = createFileRoute('/zones/$id')({
  staticData: { sessionReread: true },
  validateSearch: (search: Record<string, unknown>) => zonePageSearch(search),
  loader: ({ params, context, location }) =>
    readZonePageRequest({
      data: {
        id: params.id,
        locale: getLocale(),
        target: { route: '' },
        ...(context.credentialMode === undefined ? {} : { credentialMode: context.credentialMode }),
        ...zoneLocationSearch(location.search),
      },
    }),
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
  const search = zoneLocationSearch(Route.useSearch());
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
        ...search,
      }}
    >
      {(outcome) => (
        <ZoneComposedPage
          page={outcome.page}
          visit={{
            locale,
            zoneId: id,
            target: { kind: 'route', route: '' },
            ...search,
          }}
          {...(nonce !== undefined ? { nonce } : {})}
        />
      )}
    </ZoneReadBoundary>
  );
}

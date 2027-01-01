import { createFileRoute, notFound, useLocation, useRouter } from '@tanstack/react-router';
import { m } from '../../paraglide/messages.js';
import { getLocale } from '../../paraglide/runtime.js';
import { ZoneRouteError, ZoneRouteNotFound } from '../../zones/selection-recovery';
import { ZoneComposedPage, ZoneReadBoundary } from '../../zones/zone-shell';
import { zoneRouteTitle } from '../../zones/route-title';
import {
  zoneConfiguredRoute,
  zoneLocationSearch,
  zonePageSearch,
  zoneReadSearch,
  zoneVisitSearch,
} from '../../zones/visit';
import { readZonePageRequest } from '../../zones/zone-read';

function routeOf(value: string | undefined): string {
  const route = zoneConfiguredRoute(value);
  if (route === undefined) throw notFound();
  return route;
}

export const Route = createFileRoute('/zones/$id_/$')({
  staticData: { sessionReread: true },
  // The wildcard can match an empty suffix. Give that address to the Zone home route.
  params: { parse: (params) => (params._splat ? params : false) },
  validateSearch: (search: Record<string, unknown>) => {
    const parsed = zonePageSearch(search);
    if (search.selection !== undefined && !parsed.selection) throw notFound();
    return parsed;
  },
  loaderDeps: ({ search }) => zoneReadSearch(zoneLocationSearch(search)),
  codeSplitGroupings: [['component'], ['pendingComponent'], ['errorComponent'], ['notFoundComponent']],
  preload: false,
  shouldReload: true,
  loader: {
    staleReloadMode: 'blocking',
    handler: ({ params, context, deps }) => {
      const route = routeOf(params._splat);
      return readZonePageRequest({
        data: {
          id: params.id,
          locale: getLocale(),
          target: { route },
          ...(context.credentialMode === undefined ? {} : { credentialMode: context.credentialMode }),
          ...deps,
        },
      });
    },
  },
  head: ({ loaderData, params }) => {
    if (loaderData?.kind !== 'page') return { meta: [{ title: m.not_found_heading() }] };
    const { page } = loaderData;
    const route = page.template.key ?? routeOf(params._splat);
    return { meta: [{ title: zoneRouteTitle(page, getLocale(), route) }] };
  },
  component: ConfiguredZoneRoute,
  notFoundComponent: ZoneRouteNotFound,
  errorComponent: ZoneRouteError,
});

function ConfiguredZoneRoute() {
  const { id } = Route.useParams();
  const route = routeOf(Route.useParams()._splat);
  const search = zoneLocationSearch(Route.useSearch());
  const navigate = Route.useNavigate();
  const initial = Route.useLoaderData();
  const { credentialMode } = Route.useRouteContext();
  const locale = getLocale();
  const fragment = useLocation({ select: (location) => location.hash });
  const router = useRouter();
  const nonce = router.options.ssr?.nonce;
  const target = { route } as const;
  return (
    <ZoneReadBoundary
      initial={initial}
      request={{
        id,
        locale,
        target,
        ...(credentialMode === undefined ? {} : { credentialMode }),
        ...zoneReadSearch(search),
      }}
    >
      {(outcome) => (
        <ZoneComposedPage
          routeWindow={
            outcome.cursorRestarted
              ? undefined
              : {
                  reader: outcome.reader,
                  replace: (cursor) => {
                    if (router.state.status === 'pending') return;
                    void navigate({ search: { ...search, cursor }, replace: true, resetScroll: false, hash: true });
                  },
                }
          }
          fragment={fragment}
          page={outcome.page}
          visit={{
            locale,
            zoneId: id,
            target: { kind: 'route', route: outcome.page.template.key ?? route },
            ...zoneVisitSearch(search, outcome.cursorRestarted),
          }}
          {...(nonce !== undefined ? { nonce } : {})}
        />
      )}
    </ZoneReadBoundary>
  );
}

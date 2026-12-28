import { SiteZoneUnavailable } from '../zones/directory/unavailable';
import { loadSiteZone } from '../zones/directory/server';
import { createFileRoute, redirect } from '@tanstack/react-router';
import { createServerFn } from '@tanstack/react-start';
import { BrowseByType } from '../discovery/browse';
import { occupationIds } from '../discovery/occupations';
import { m } from '../paraglide/messages.js';
import { pageHead } from '../shell/head';
import { pageHeadContext } from '../shell/head-context';

const occupations = createServerFn({ method: 'GET' }).handler(async () => {
  const { env } = await import('cloudflare:workers');
  return occupationIds((env as { DISCOVER_OCCUPATIONS?: string }).DISCOVER_OCCUPATIONS);
});

export const Route = createFileRoute('/discover')({
  codeSplitGroupings: [['component'], ['pendingComponent'], ['errorComponent'], ['notFoundComponent']],
  preload: false,
  shouldReload: true,
  loader: {
    staleReloadMode: 'blocking',
    handler: async ({ location }) => {
      const host = await loadSiteZone({ data: 'catalogue' });
      if (host.kind === 'zone')
        throw redirect({
          to: '/zones/$id',
          params: { id: host.id },
          hash: location.hash,
          replace: true,
          headers: { 'cache-control': 'private, no-store' },
        });
      if (host.kind === 'unavailable') return host;
      return { kind: 'builtin' as const, occupations: await occupations() };
    },
  },
  head: ({ match }) => pageHead({ title: m.discover_by_type() }, pageHeadContext(match.pathname)),
  component: Discover,
});

function Discover() {
  const host = Route.useLoaderData();
  return host.kind === 'unavailable' ? <SiteZoneUnavailable /> : <BrowseByType occupations={host.occupations} />;
}

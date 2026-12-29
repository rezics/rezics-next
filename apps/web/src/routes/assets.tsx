import { createFileRoute, redirect } from '@tanstack/react-router';
import { assetShelfTypes } from '@rezics/client/distribution';
import { m } from '../paraglide/messages.js';
import { getLocale } from '../paraglide/runtime.js';
import { discoverySearchHref } from '../search/search-params';
import { pageHead } from '../shell/head';
import { pageHeadContext } from '../shell/head-context';
import { loadSiteZone } from '../zones/directory/server';
import { SiteZoneUnavailable } from '../zones/directory/unavailable';

export const Route = createFileRoute('/assets')({
  codeSplitGroupings: [['component'], ['pendingComponent'], ['errorComponent'], ['notFoundComponent']],
  preload: false,
  shouldReload: true,
  loader: {
    staleReloadMode: 'blocking',
    handler: async ({ location, abortController }) => {
      const host = await loadSiteZone({ data: 'assets', signal: abortController.signal });
      abortController.signal.throwIfAborted();
      const headers = { 'cache-control': 'private, no-store' };
      if (host.kind === 'zone')
        throw redirect({
          to: '/zones/$id',
          params: { id: host.id },
          hash: location.hash,
          replace: true,
          headers,
        });
      if (host.kind === 'builtin')
        throw redirect({
          href: discoverySearchHref(getLocale(), {
            query: '',
            type: undefined,
            facets: { type: [...assetShelfTypes] },
            cursor: undefined,
            sort: undefined,
          }),
          replace: true,
          headers,
        });
      return host;
    },
  },
  head: ({ match }) => pageHead({ title: m.zone_assets() }, pageHeadContext(match.pathname)),
  component: SiteZoneUnavailable,
});

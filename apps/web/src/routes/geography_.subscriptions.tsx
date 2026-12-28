import { createFileRoute } from '@tanstack/react-router';
import { GeoSubscriptionsPage } from '../geo-subscriptions/page';
import { geoSubscriptionSearch, loadGeoSubscriptionInventory } from '../geo-subscriptions/visit';
import { m } from '../paraglide/messages.js';
import { requirePrivatePageAccess } from '../session/guard';
import { loadPrivatePage } from '../session/private-page';

export const Route = createFileRoute('/geography_/subscriptions')({
  // The inventory editor takes its initial snapshot once. Reentry must await this visit's observation.
  // Splitting a loader drops its blocking reload mode.
  codeSplitGroupings: [['component'], ['pendingComponent'], ['errorComponent'], ['notFoundComponent']],
  preload: false,
  shouldReload: true,
  validateSearch: geoSubscriptionSearch,
  beforeLoad: async (context) => ({ sessionAccess: await requirePrivatePageAccess(context) }),
  headers: () => ({ 'cache-control': 'private, no-store' }),
  loader: {
    staleReloadMode: 'blocking',
    handler: ({ context }) => loadPrivatePage(context.sessionAccess, loadGeoSubscriptionInventory),
  },
  head: () => ({
    meta: [{ title: m.geo_subscription_heading() }, { name: 'robots', content: 'noindex, nofollow' }],
  }),
  component: SubscriptionsRoute,
});

function SubscriptionsRoute() {
  const initial = Route.useLoaderData();
  const { area } = Route.useSearch();
  const owner = initial.kind === 'ready' ? initial.accountId : initial.kind;
  return <GeoSubscriptionsPage key={`${owner}:${area ?? ''}`} initial={initial} area={area} />;
}

import { createFileRoute } from '@tanstack/react-router';
import { parseGeoSubscriptionId } from '../geo-subscriptions/contract';
import { GeoSubscriptionsPage } from '../geo-subscriptions/page';
import { readGeoSubscriptions } from '../geo-subscriptions/server';
import { m } from '../paraglide/messages.js';
import { requirePrivatePageAccess } from '../session/guard';
import { loadPrivatePage } from '../session/private-page';

export const Route = createFileRoute('/geography_/subscriptions')({
  validateSearch: (search: Record<string, unknown>) => ({ area: parseGeoSubscriptionId(search.area) }),
  beforeLoad: async (context) => ({ sessionAccess: await requirePrivatePageAccess(context) }),
  headers: () => ({ 'cache-control': 'private, no-store' }),
  loader: ({ context }) => loadPrivatePage(context.sessionAccess, () => readGeoSubscriptions({ data: {} })),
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

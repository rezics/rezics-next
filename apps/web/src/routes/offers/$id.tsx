import { pageHead } from '../../shell/head';
import { pageHeadContext } from '../../shell/head-context';
import { createFileRoute } from '@tanstack/react-router';
import { OfferPage } from '../../checkout/offer-page';
import { readOffer } from '../../checkout/offer';
import { m } from '../../paraglide/messages.js';
import { getLocale } from '../../paraglide/runtime.js';

export const Route = createFileRoute('/offers/$id')({
  codeSplitGroupings: [['component'], ['pendingComponent'], ['errorComponent'], ['notFoundComponent']],
  // Returning to an offer must admit its current terms before showing the purchase controls.
  staleTime: 0,
  gcTime: 0,
  shouldReload: true,
  loader: {
    staleReloadMode: 'blocking',
    handler: ({ params }) => readOffer({ data: { id: params.id, locale: getLocale() } }),
  },
  head: ({ loaderData, match }) =>
    pageHead(
      { title: loaderData?.title ?? m.offer_unavailable(), robots: 'noindex, nofollow' },
      pageHeadContext(match.pathname),
    ),
  component: function OfferRoute() {
    const offer = Route.useLoaderData();
    return <OfferPage key={offer.id} offer={offer} />;
  },
});

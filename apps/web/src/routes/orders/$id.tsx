import { orderReturnSearch } from '../../checkout/order-history-address';
import { requireSignedIn } from '../../session/guard';
import { pageHead } from '../../shell/head';
import { pageHeadContext } from '../../shell/head-context';
import { createFileRoute } from '@tanstack/react-router';
import { OrderPage, orderHeading } from '../../checkout/order-page';
import { readOrder } from '../../checkout/order';
import { m } from '../../paraglide/messages.js';
import { getLocale } from '../../paraglide/runtime.js';

export const Route = createFileRoute('/orders/$id')({
  beforeLoad: requireSignedIn,
  validateSearch: orderReturnSearch,
  loader: ({ params }) => readOrder({ data: { id: params.id, locale: getLocale() } }),
  // Reader returns must re-admit this private detail before presenting its selected receipt.
  staleTime: 0,
  head: ({ loaderData, match }) =>
    pageHead(
      {
        title: loaderData
          ? orderHeading(loaderData.settlement, match.search.checkout === 'canceled')
          : m.not_found_heading(),
        robots: 'noindex, nofollow',
      },
      pageHeadContext(match.pathname),
    ),
  component: function OrderRoute() {
    const search = Route.useSearch();
    const order = Route.useLoaderData();
    return (
      <OrderPage
        history={search}
        key={order.id}
        order={order}
        {...(search.checkout ? { checkout: search.checkout } : {})}
      />
    );
  },
});

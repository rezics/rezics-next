import { purchaseHistorySearch } from '../../checkout/purchase-return';
import { requireSignedIn } from '../../session/guard';
import { pageHead } from '../../shell/head';
import { pageHeadContext } from '../../shell/head-context';
import { createFileRoute } from '@tanstack/react-router';
import { OrderPage, orderHeading } from '../../checkout/order-page';
import { readOrder } from '../../checkout/order';
import { m } from '../../paraglide/messages.js';
import { getLocale } from '../../paraglide/runtime.js';

function checkoutQuery(value: unknown): 'canceled' | 'success' | undefined {
  if (value === 'canceled') return 'canceled';
  if (value === 'success') return 'success';
  return undefined;
}

export const Route = createFileRoute('/orders/$id')({
  beforeLoad: requireSignedIn,
  validateSearch: (search: Record<string, unknown>) => {
    const checkout = checkoutQuery(search.checkout);
    return { ...purchaseHistorySearch(search), ...(checkout ? { checkout } : {}) };
  },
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

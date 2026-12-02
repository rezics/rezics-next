import { createFileRoute, notFound, redirect } from '@tanstack/react-router';
import { readPaymentMethods } from '../checkout/payment-methods/actions';
import { PaymentMethodsCurrent } from '../checkout/payment-methods/page';
import { m } from '../paraglide/messages.js';
import { requirePrivatePageAccess } from '../session/guard';
import { loadPrivatePage } from '../session/private-page';
import { pageHead } from '../shell/head';
import { pageHeadContext } from '../shell/head-context';

export const Route = createFileRoute('/settings_/payment-methods')({
  beforeLoad: async (context) => {
    const url = new URL(context.location.publicHref, 'https://site.invalid');
    // This address takes no query parameters, including any unexpected Stripe return data.
    if (url.search) throw redirect({ href: url.pathname, statusCode: 302, reloadDocument: true });
    return { sessionAccess: await requirePrivatePageAccess(context) };
  },
  loader: ({ context }) =>
    loadPrivatePage(context.sessionAccess, async () => {
      const initial = await readPaymentMethods();
      if (initial.kind === 'denied') throw notFound();
      if (initial.kind !== 'ready') throw new Error('Payment methods are unavailable');
      return initial;
    }),
  staleTime: 0,
  gcTime: 0,
  head: ({ match }) =>
    pageHead({ title: m.payment_methods_title(), robots: 'noindex, nofollow' }, pageHeadContext(match.pathname)),
  component: function PaymentMethodsRoute() {
    return <PaymentMethodsCurrent initial={Route.useLoaderData()} />;
  },
});

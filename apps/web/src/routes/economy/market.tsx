import { createFileRoute } from '@tanstack/react-router';
import { marketSearch } from '../../economy/address';
import { EconomyCurrent } from '../../economy/current';
import { preparePrivatePage } from '../../kernel/client';
import { m } from '../../paraglide/messages.js';
import { getLocale } from '../../paraglide/runtime.js';
import { requireSignedIn } from '../../session/guard';
import { pageHead } from '../../shell/head';
import { pageHeadContext } from '../../shell/head-context';

export const Route = createFileRoute('/economy/market')({
  beforeLoad: async (context) => {
    preparePrivatePage();
    await requireSignedIn(context);
  },
  validateSearch: marketSearch,
  head: ({ match }) =>
    pageHead({ title: m.economy_market(), robots: 'noindex, nofollow' }, pageHeadContext(match.pathname)),
  component: function EconomyMarketRoute() {
    return <EconomyCurrent destination={{ kind: 'market', search: Route.useSearch() }} locale={getLocale()} />;
  },
});

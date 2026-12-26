import { createFileRoute } from '@tanstack/react-router';
import { inventorySearch } from '../../economy/address';
import { EconomyCurrent } from '../../economy/current';
import { preparePrivatePage } from '../../kernel/client';
import { m } from '../../paraglide/messages.js';
import { getLocale } from '../../paraglide/runtime.js';
import { requireSignedIn } from '../../session/guard';
import { pageHead } from '../../shell/head';
import { pageHeadContext } from '../../shell/head-context';

export const Route = createFileRoute('/economy/inventory')({
  staticData: { publicCache: false },
  beforeLoad: async (context) => {
    preparePrivatePage();
    await requireSignedIn(context);
  },
  validateSearch: inventorySearch,
  head: ({ match }) =>
    pageHead({ title: m.economy_inventory(), robots: 'noindex, nofollow' }, pageHeadContext(match.pathname)),
  component: function EconomyInventoryRoute() {
    return <EconomyCurrent destination={{ kind: 'inventory', search: Route.useSearch() }} locale={getLocale()} />;
  },
});

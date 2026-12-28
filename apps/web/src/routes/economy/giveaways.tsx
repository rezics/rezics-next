import { createFileRoute } from '@tanstack/react-router';
import { giveawaySearch } from '../../economy/address';
import { EconomyCurrent } from '../../economy/current';
import { preparePrivatePage } from '../../kernel/client';
import { m } from '../../paraglide/messages.js';
import { getLocale } from '../../paraglide/runtime.js';
import { requireSignedIn } from '../../session/guard';
import { pageHead } from '../../shell/head';
import { pageHeadContext } from '../../shell/head-context';

export const Route = createFileRoute('/economy/giveaways')({
  staticData: { publicCache: false },
  beforeLoad: async (context) => {
    preparePrivatePage();
    await requireSignedIn(context);
  },
  validateSearch: giveawaySearch,
  head: ({ match }) =>
    pageHead({ title: m.giveaway_title(), robots: 'noindex, nofollow' }, pageHeadContext(match.pathname)),
  component: function EconomyGiveawaysRoute() {
    return <EconomyCurrent destination={{ kind: 'giveaways', search: Route.useSearch() }} locale={getLocale()} />;
  },
});

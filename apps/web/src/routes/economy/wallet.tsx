import { createFileRoute } from '@tanstack/react-router';
import { walletSearch } from '../../economy/address';
import { AccountPicker } from '../../accounts/account-picker';
import { EconomyCurrent } from '../../economy/current';
import { preparePrivatePage } from '../../kernel/client';
import { m } from '../../paraglide/messages.js';
import { getLocale } from '../../paraglide/runtime.js';
import { requireSignedIn } from '../../session/guard';
import { pageHead } from '../../shell/head';
import { pageHeadContext } from '../../shell/head-context';

export const Route = createFileRoute('/economy/wallet')({
  beforeLoad: async (context) => {
    preparePrivatePage();
    await requireSignedIn(context);
  },
  validateSearch: walletSearch,
  head: ({ match }) =>
    pageHead({ title: m.economy_wallet(), robots: 'noindex, nofollow' }, pageHeadContext(match.pathname)),
  component: function EconomyWalletRoute() {
    return (
      <EconomyCurrent
        destination={{ kind: 'wallet', search: Route.useSearch() }}
        locale={getLocale()}
        AccountPicker={AccountPicker}
      />
    );
  },
});

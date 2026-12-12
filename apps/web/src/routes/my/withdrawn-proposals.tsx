import { createFileRoute } from '@tanstack/react-router';
import { MyWithdrawnProposals } from '../../features/catalogue/my-withdrawn-proposals';
import { preparePrivatePage } from '../../kernel/client';
import { m } from '../../paraglide/messages.js';
import { requireSignedIn } from '../../session/guard';
import { pageHead } from '../../shell/head';
import { pageHeadContext } from '../../shell/head-context';

export const Route = createFileRoute('/my/withdrawn-proposals')({
  beforeLoad: async (context) => {
    preparePrivatePage();
    await requireSignedIn(context);
  },
  staticData: { publicCache: false },
  staleTime: 0,
  gcTime: 0,
  head: ({ match }) => {
    const context = pageHeadContext(match.pathname);
    return pageHead(
      { title: m.proposal_recovery_title({}, { locale: context.locale }), robots: 'noindex, nofollow' },
      context,
    );
  },
  component: MyWithdrawnProposals,
});

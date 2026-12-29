import { createFileRoute, useLocation } from '@tanstack/react-router';
import { preparePrivatePage } from '../../kernel/client';
import { ResourcesPage } from '../../library/resources/page';
import { m } from '../../paraglide/messages.js';
import { requireSignedIn } from '../../session/guard';
import { pageHead } from '../../shell/head';
import { pageHeadContext } from '../../shell/head-context';

export const Route = createFileRoute('/library/resources')({
  beforeLoad: async (context) => {
    preparePrivatePage();
    await requireSignedIn(context);
  },
  staticData: { publicCache: false },
  staleTime: 0,
  gcTime: 0,
  head: ({ match }) =>
    pageHead({ title: m.library_resources(), robots: 'noindex, nofollow' }, pageHeadContext(match.pathname)),
  component: ResourceRoute,
});

function ResourceRoute() {
  const search = useLocation({ select: (location) => location.searchStr });
  return <ResourcesPage search={search} />;
}

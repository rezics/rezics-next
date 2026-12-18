import { createFileRoute } from '@tanstack/react-router';
import { FeedsPage } from '../feeds/page';
import { preparePrivatePage } from '../kernel/client';
import { m } from '../paraglide/messages.js';
import { requireSignedIn } from '../session/guard';
import { pageHead } from '../shell/head';
import { pageHeadContext } from '../shell/head-context';

export const Route = createFileRoute('/feeds_/$feedId')({
  validateSearch: (search: Record<string, unknown>): { view?: 'sources' } =>
    search.view === 'sources' ? { view: 'sources' } : {},
  beforeLoad: async (args) => {
    preparePrivatePage();
    await requireSignedIn(args);
  },
  head: ({ match }) =>
    pageHead({ title: m.feeds_title(), robots: 'noindex, nofollow' }, pageHeadContext(match.pathname)),
  component: () => <FeedsPage id={Route.useParams().feedId} sources={Route.useSearch().view === 'sources'} />,
});

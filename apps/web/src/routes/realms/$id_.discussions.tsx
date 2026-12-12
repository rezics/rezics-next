import { createFileRoute, stripSearchParams } from '@tanstack/react-router';
import { realmDiscussionSearch } from '../../community/realm-community/discussion-address';
import { RealmDiscussions } from '../../community/realm-community/discussions';
import { m } from '../../paraglide/messages.js';
import { pageHead } from '../../shell/head';
import { pageHeadContext } from '../../shell/head-context';

export const Route = createFileRoute('/realms/$id_/discussions')({
  gcTime: 0,
  staticData: { publicCache: false, readingWindowSearch: /^(sort|query|questionStatus|questionsOnly|cursor)$/ },
  validateSearch: realmDiscussionSearch,
  search: { middlewares: [stripSearchParams({ sort: 'new' })] },
  head: ({ match }) =>
    pageHead({ title: m.rw_discover_all(), robots: 'noindex, nofollow' }, pageHeadContext(match.pathname)),
  component: RealmDiscussionRoute,
});

function RealmDiscussionRoute() {
  const { id } = Route.useParams();
  return <RealmDiscussions realmId={id} search={Route.useSearch()} />;
}

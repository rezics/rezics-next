import { createFileRoute } from '@tanstack/react-router';
import { m } from '../../paraglide/messages.js';
import { prepareExposure } from '../../kernel/exposure';
import { pageHead } from '../../shell/head';
import { pageHeadContext } from '../../shell/head-context';
import { requireSignedIn } from '../../session/guard';
import { useSession } from '../../session/query';
import { PrivateDiaryPage } from '../../library/activity/private-diary/page';
import { readPrivateDiary } from '../../library/activity/private-diary/server';

import { diaryRouteSearch, diarySearch } from '../../library/activity/private-diary/address';

export const Route = createFileRoute('/library/history')({
  staticData: { readingWindowSearch: /^(cursor|startAt|focus|returnTo)$/ },
  beforeLoad: async (args) => {
    await requireSignedIn(args);
    await prepareExposure(args.context.queryClient);
  },
  validateSearch: diaryRouteSearch,
  loaderDeps: ({ search }) => {
    const { cursor, startAt, year, month, snapshot, review } = diarySearch(search);
    return { cursor, startAt, year, month, snapshot, review };
  },
  loader: ({ deps }) => readPrivateDiary({ data: deps }),
  staleTime: 0,
  gcTime: 0,
  head: ({ match }) =>
    pageHead({ title: m.library_diary_heading(), robots: 'noindex, nofollow' }, pageHeadContext(match.pathname)),
  component: function PrivateDiaryRoute() {
    const loaded = Route.useLoaderData();
    const search = diarySearch(Route.useSearch());
    const session = useSession();
    return (
      <PrivateDiaryPage
        key={JSON.stringify([session.state, session.subject, session.csrfToken])}
        loaded={loaded}
        session={session}
        address={search}
        returnTo={search.returnTo}
      />
    );
  },
});

import { createFileRoute, useRouterState } from '@tanstack/react-router';
import { readOwnVotesForViewer, type OwnVotesRead } from '../../ratings/own-votes/actions';
import { CurrentViewerOwnVotesPage } from '../../ratings/own-votes/page';
import { ownVotesCursor } from '../../ratings/own-votes/inventory';
import { m } from '../../paraglide/messages.js';
import { pageHead } from '../../shell/head';
import { pageHeadContext } from '../../shell/head-context';

export const Route = createFileRoute('/library/ratings')({
  validateSearch: (search: Record<string, unknown>) => {
    const address = ownVotesCursor(search.cursor);
    const audience: 'public' | 'private' | undefined =
      search.audience === 'public' || search.audience === 'private' ? search.audience : undefined;
    return {
      ...(audience ? { audience } : {}),
      ...(address.valid && address.cursor !== null ? { cursor: address.cursor } : {}),
      ...(search.cursor !== undefined && !address.valid ? { invalidCursor: true } : {}),
    };
  },
  loaderDeps: ({ search }) => ({
    audience: search.audience,
    cursor: search.cursor,
    invalidCursor: search.invalidCursor === true,
  }),
  loader: ({ deps }) =>
    readOwnVotesForViewer({
      data: deps.invalidCursor ? { cursor: '' } : { cursor: deps.cursor, audience: deps.audience },
    }),
  head: ({ match }) =>
    pageHead({ title: m.library_my_ratings_heading(), robots: 'noindex, nofollow' }, pageHeadContext(match.pathname)),
  component: OwnRatingsRoute,
});

function OwnRatingsRoute() {
  const initial = Route.useLoaderData();
  const search = Route.useSearch();
  const responseVersion = useRouterState({
    select: ({ matches }) => matches.find((match) => match.routeId === Route.id)?.updatedAt ?? 0,
  });
  const address = ownVotesCursor(search.cursor);
  const invalid = search.invalidCursor === true || !address.valid;
  return (
    <CurrentViewerOwnVotesPage
      key={search.audience ?? 'all'}
      audience={search.audience}
      initial={initial as OwnVotesRead}
      cursor={invalid ? null : address.cursor}
      invalidAddress={invalid}
      responseVersion={responseVersion}
    />
  );
}

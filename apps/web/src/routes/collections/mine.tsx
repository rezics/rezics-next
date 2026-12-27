import { requireSignedIn } from '../../session/guard';
import { pageHead } from '../../shell/head';
import { pageHeadContext } from '../../shell/head-context';
import { createFileRoute } from '@tanstack/react-router';
import { readCollectionWindow } from '../../library/mine-collections-window';
import { OwnedCollectionDirectory } from '../../library/mine-collections-page';
import { admitMineCollectionsAddress } from '../../library/mine-collections-address';
import { m } from '../../paraglide/messages.js';

export const Route = createFileRoute('/collections/mine')({
  preload: false,
  beforeLoad: requireSignedIn,
  staticData: { readingWindowSearch: /^(cursor|layout)$/ },
  validateSearch: admitMineCollectionsAddress,
  loaderDeps: ({ search }) => search,
  loader: ({ deps, abortController }) => readCollectionWindow(deps, abortController?.signal),
  head: ({ match }) =>
    pageHead({ title: m.collection_lists_mine(), robots: 'noindex, nofollow' }, pageHeadContext(match.pathname)),
  component: () => <OwnedCollectionDirectory initial={Route.useLoaderData()} path="/collections/mine" />,
});

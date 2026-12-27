import { requireSignedIn } from '../../session/guard';
import { pageHead } from '../../shell/head';
import { pageHeadContext } from '../../shell/head-context';
import { createFileRoute } from '@tanstack/react-router';
import { readCollectionWindow } from '../../library/collections/directory/mine-collections-window';
import { OwnedCollectionDirectory } from '../../library/collections/directory/mine-collections-page';
import { admitMineCollectionsAddress } from '../../library/collections/directory/mine-collections-address';
import { m } from '../../paraglide/messages.js';

export const Route = createFileRoute('/collections/mine')({
  preload: false,
  beforeLoad: requireSignedIn,
  staticData: { readingWindowSearch: /^(cursor|layout)$/ },
  validateSearch: admitMineCollectionsAddress,
  loaderDeps: ({ search }) => search,
  // An old owner page can consume return focus before a creation or withdrawal is reflected.
  codeSplitGroupings: [['component']],
  loader: {
    staleReloadMode: 'blocking',
    handler: ({ deps, abortController }) => readCollectionWindow(deps, abortController?.signal),
  },
  head: ({ match }) =>
    pageHead({ title: m.collection_lists_mine(), robots: 'noindex, nofollow' }, pageHeadContext(match.pathname)),
  component: () => <OwnedCollectionDirectory initial={Route.useLoaderData()} path="/collections/mine" />,
});

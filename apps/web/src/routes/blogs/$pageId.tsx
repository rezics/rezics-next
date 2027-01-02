import { createFileRoute } from '@tanstack/react-router';
import { listingSearch, listingVisit, readingHead, readPublished } from '../../blog/bridge/routes';
import { ListingError, ReadingView } from '../../blog/bridge/viewer';

export const Route = createFileRoute('/blogs/$pageId')({
  validateSearch: listingSearch,
  loaderDeps: ({ search }) => ({ selection: search.selection }),
  codeSplitGroupings: [['component'], ['pendingComponent'], ['errorComponent'], ['notFoundComponent']],
  preload: false,
  shouldReload: true,
  gcTime: 0,
  loader: {
    staleReloadMode: 'blocking',
    handler: ({ params, deps, abortController }) =>
      readPublished(listingVisit('blog', params.pageId, deps.selection), abortController.signal),
  },
  head: readingHead,
  component: Listing,
  errorComponent: ListingError,
  notFoundComponent: PrivateListing,
});

function Listing() {
  const { data, address } = Route.useLoaderData();
  return <ReadingView address={address} initial={data} />;
}

function PrivateListing() {
  const { pageId } = Route.useParams();
  const { selection } = Route.useSearch();
  return <ReadingView address={listingVisit('blog', pageId, selection)} />;
}

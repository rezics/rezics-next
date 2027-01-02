import { createFileRoute } from '@tanstack/react-router';
import { readingHead, readPublished } from '../../blog/bridge/routes';
import { ReadingView } from '../../blog/bridge/viewer';

export const Route = createFileRoute('/pages/$pageId_/posts/$slug')({
  codeSplitGroupings: [['component'], ['pendingComponent'], ['errorComponent'], ['notFoundComponent']],
  preload: false,
  shouldReload: true,
  gcTime: 0,
  loader: {
    staleReloadMode: 'blocking',
    handler: ({ params, abortController }) =>
      readPublished({ visit: 'page', pageId: params.pageId, slug: params.slug, search: {} }, abortController.signal),
  },
  head: readingHead,
  component: Entry,
  notFoundComponent: PrivateEntry,
});

function Entry() {
  const { data, address } = Route.useLoaderData();
  return <ReadingView address={address} initial={data} />;
}

function PrivateEntry() {
  const { pageId, slug } = Route.useParams();
  return <ReadingView address={{ visit: 'page', pageId, slug, search: {} }} />;
}

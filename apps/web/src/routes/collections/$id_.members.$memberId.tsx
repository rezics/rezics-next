import { createFileRoute } from '@tanstack/react-router';
import { CollectionNotFound } from '../../library/collections/collection-access';
import { CollectionGuideStart } from '../../library/collections/reader/collection-public-reading/guide-start';
import {
  readSharedCollectionContext,
  readSharedCollectionMember,
} from '../../library/collections/reader/collection-public-reading/guide-start-query';
import { m } from '../../paraglide/messages.js';
import { pageHead } from '../../shell/head';
import { pageHeadContext } from '../../shell/head-context';

export const Route = createFileRoute('/collections/$id_/members/$memberId')({
  validateSearch: (search: Record<string, unknown>): { layout?: 'grid' | 'list'; view?: 'context' } => ({
    ...(search.layout === 'grid' || search.layout === 'list' ? { layout: search.layout } : {}),
    ...(search.view === 'context' ? { view: search.view } : {}),
  }),
  loaderDeps: ({ search }) => ({ view: search.view }),
  // Keep the blocking loader object in the route module. The splitter handles function loaders only.
  codeSplitGroupings: [['component'], ['pendingComponent'], ['errorComponent'], ['notFoundComponent']],
  preload: false,
  shouldReload: true,
  loader: {
    staleReloadMode: 'blocking',
    handler: ({ params, deps }) => {
      const data = { collectionId: params.id, memberId: params.memberId };
      return deps.view === 'context' ? readSharedCollectionContext({ data }) : readSharedCollectionMember({ data });
    },
  },
  head: ({ loaderData, match }) =>
    pageHead(
      { title: loaderData?.collection.title ?? m.not_found_heading(), robots: 'noindex, follow' },
      pageHeadContext(match.pathname),
    ),
  notFoundComponent: MissingGuideEntry,
  component: SharedCollectionMemberRoute,
});

function SharedCollectionMemberRoute() {
  const page = Route.useLoaderData();
  const { layout } = Route.useSearch();
  return <CollectionGuideStart page={page} {...(layout ? { layout } : {})} />;
}

// A missing occurrence discloses nothing about its parent. Reopen only the supplied address.
function MissingGuideEntry() {
  const { id } = Route.useParams();
  return <CollectionNotFound guideId={id} />;
}

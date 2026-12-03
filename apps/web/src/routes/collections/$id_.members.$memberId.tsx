import { createFileRoute } from '@tanstack/react-router';
import { CollectionGuideStart } from '../../library/collection-public-reading/guide-start';
import { readSharedCollectionMember } from '../../library/collection-public-reading/guide-start-query';
import { m } from '../../paraglide/messages.js';
import { pageHead } from '../../shell/head';
import { pageHeadContext } from '../../shell/head-context';

export const Route = createFileRoute('/collections/$id_/members/$memberId')({
  validateSearch: (search: Record<string, unknown>): { layout?: 'grid' | 'list' } =>
    search.layout === 'grid' || search.layout === 'list' ? { layout: search.layout } : {},
  // Keep the blocking loader object in the route module. The splitter handles function loaders only.
  codeSplitGroupings: [['component'], ['pendingComponent'], ['errorComponent'], ['notFoundComponent']],
  preload: false,
  shouldReload: true,
  loader: {
    staleReloadMode: 'blocking',
    handler: ({ params }) =>
      readSharedCollectionMember({ data: { collectionId: params.id, memberId: params.memberId } }),
  },
  head: ({ loaderData, match }) =>
    pageHead(
      { title: loaderData?.collection.title ?? m.not_found_heading(), robots: 'noindex, follow' },
      pageHeadContext(match.pathname),
    ),
  component: SharedCollectionMemberRoute,
});

function SharedCollectionMemberRoute() {
  const page = Route.useLoaderData();
  const { layout } = Route.useSearch();
  return <CollectionGuideStart page={page} {...(layout ? { layout } : {})} />;
}

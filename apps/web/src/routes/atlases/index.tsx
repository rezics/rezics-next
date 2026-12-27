import { createFileRoute } from '@tanstack/react-router';
import { preparePrivatePage } from '../../kernel/client';
import { productHead } from '../../shell/head';
import { pageHeadContext } from '../../shell/head-context';
import { BadAtlasAddress } from '../../atlas/bad-address';
import { gallerySearch } from '../../atlas/address';
import { AtlasGallery } from '../../atlas/gallery';

export const Route = createFileRoute('/atlases/')({
  staticData: { publicCache: false },
  staleTime: 0,
  gcTime: 0,
  head: ({ match }) => productHead('worlds', pageHeadContext(match.pathname), { robots: 'noindex, nofollow' }),
  validateSearch: gallerySearch,
  beforeLoad: () => {
    preparePrivatePage();
  },
  component: function AtlasesRoute() {
    const query = Route.useSearch();
    return 'invalid' in query ? <BadAtlasAddress /> : <AtlasGallery query={query} />;
  },
});

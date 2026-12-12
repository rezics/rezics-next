import { createFileRoute } from '@tanstack/react-router';
import { preparePrivatePage } from '../../kernel/client';
import { m } from '../../paraglide/messages.js';
import { pageHead } from '../../shell/head';
import { pageHeadContext } from '../../shell/head-context';
import { BadAtlasAddress } from '../../atlas/bad-address';
import { gallerySearch } from '../../atlas/address';
import { AtlasGallery } from '../../atlas/gallery';

export const Route = createFileRoute('/atlases/')({
  staticData: { publicCache: false },
  staleTime: 0,
  gcTime: 0,
  head: ({ match }) =>
    pageHead({ title: m.atlas_gallery_title(), robots: 'noindex, nofollow' }, pageHeadContext(match.pathname)),
  validateSearch: gallerySearch,
  beforeLoad: () => {
    preparePrivatePage();
  },
  component: function AtlasesRoute() {
    const query = Route.useSearch();
    return 'invalid' in query ? <BadAtlasAddress /> : <AtlasGallery query={query} />;
  },
});

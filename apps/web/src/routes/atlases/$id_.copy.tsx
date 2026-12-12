import { createFileRoute } from '@tanstack/react-router';
import { preparePrivatePage } from '../../kernel/client';
import { m } from '../../paraglide/messages.js';
import { pageHead } from '../../shell/head';
import { pageHeadContext } from '../../shell/head-context';
import { BadAtlasAddress } from '../../atlas/bad-address';
import { requireSignedIn } from '../../session/guard';
import { atlasView } from '@rezics/document/atlas';
import { viewSearch } from '../../atlas/address';
import { AtlasStudio } from '../../atlas/studio';

export const Route = createFileRoute('/atlases/$id_/copy')({
  staticData: { publicCache: false },
  staleTime: 0,
  gcTime: 0,
  head: ({ match }) =>
    pageHead({ title: m.atlas_gallery_title(), robots: 'noindex, nofollow' }, pageHeadContext(match.pathname)),
  validateSearch: viewSearch,
  beforeLoad: async (ctx) => {
    preparePrivatePage();
    await requireSignedIn(ctx);
  },
  component: function PrepareAtlas() {
    const search = Route.useSearch(),
      { id } = Route.useParams();
    const view = 'invalid' in search ? null : atlasView(id, search);
    return view ? (
      <AtlasStudio key={JSON.stringify(view)} id={id} revision={view.revision} copy />
    ) : (
      <BadAtlasAddress />
    );
  },
});

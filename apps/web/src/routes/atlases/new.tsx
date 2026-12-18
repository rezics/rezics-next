import { createFileRoute } from '@tanstack/react-router';
import { preparePrivatePage } from '../../kernel/client';
import { m } from '../../paraglide/messages.js';
import { pageHead } from '../../shell/head';
import { pageHeadContext } from '../../shell/head-context';
import { BadAtlasAddress } from '../../atlas/bad-address';
import { requireSignedIn } from '../../session/guard';
import { isAtlasSource } from '@rezics/document/atlas';
import { newSearch } from '../../atlas/address';
import { AtlasStudio } from '../../atlas/studio';

export const Route = createFileRoute('/atlases/new')({
  beforeLoad: async (ctx) => {
    preparePrivatePage();
    await requireSignedIn(ctx);
  },
  staticData: { publicCache: false },
  staleTime: 0,
  gcTime: 0,
  head: ({ match }) =>
    pageHead({ title: m.atlas_gallery_title(), robots: 'noindex, nofollow' }, pageHeadContext(match.pathname)),
  validateSearch: newSearch,
  component: function CreateAtlas() {
    const search = Route.useSearch();
    if ('invalid' in search) return <BadAtlasAddress />;
    const { realmId, ...source } = search;
    return (
      <AtlasStudio key={JSON.stringify(search)} realmId={realmId} source={isAtlasSource(source) ? source : undefined} />
    );
  },
});

import { createFileRoute } from '@tanstack/react-router';
import { seriesSearch } from '../../knowledge/series/address';
import { SeriesWorkspace } from '../../knowledge/series/workspace';
import { m } from '../../paraglide/messages.js';
import { pageHead } from '../../shell/head';
import { pageHeadContext } from '../../shell/head-context';

export const Route = createFileRoute('/knowledge/series')({
  validateSearch: seriesSearch,
  staleTime: 0,
  gcTime: 0,
  head: ({ match }) => {
    const context = pageHeadContext(match.pathname);
    return pageHead(
      { title: m.knowledge_series_title({}, { locale: context.locale }), robots: 'noindex, nofollow' },
      context,
    );
  },
  component: SeriesRoute,
});

function SeriesRoute() {
  const search = Route.useSearch();
  return <SeriesWorkspace key={JSON.stringify(search)} search={search} />;
}

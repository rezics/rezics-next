import { createFileRoute, notFound } from '@tanstack/react-router';
import { KnowledgeHome } from '../../knowledge/memo-route';
import { ResearchTablePage } from '../../knowledge/table/workspace';
import { productHead } from '../../shell/head';
import { pageHeadContext } from '../../shell/head-context';

export const Route = createFileRoute('/knowledge/')({
  staleTime: 0,
  gcTime: 0,
  shouldReload: true,
  head: ({ match }) => productHead('notes', pageHeadContext(match.pathname), { robots: 'noindex, nofollow' }),
  validateSearch(search: Record<string, unknown>): { view?: 'notebooks' | 'table' } {
    if (!Object.keys(search).length) return {};
    if ((search.view !== 'notebooks' && search.view !== 'table') || Object.keys(search).length !== 1) throw notFound();
    return { view: search.view };
  },
  component: () => {
    const { view } = Route.useSearch();
    return view === 'table' ? <ResearchTablePage /> : <KnowledgeHome notebooks={view === 'notebooks'} />;
  },
});

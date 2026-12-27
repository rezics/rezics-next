import { createFileRoute, notFound } from '@tanstack/react-router';
import { isKnowledgeStart } from '../../knowledge/public-address';
import { KnowledgeHome } from '../../knowledge/memo-route';
import { ResearchTablePage } from '../../knowledge/table/workspace';
import { productHead } from '../../shell/head';
import { pageHeadContext } from '../../shell/head-context';

export const Route = createFileRoute('/knowledge/')({
  staleTime: 0,
  gcTime: 0,
  shouldReload: true,
  head: ({ match }) => productHead('notes', pageHeadContext(match.pathname), { robots: 'noindex, nofollow' }),
  validateSearch(search: Record<string, unknown>): { view?: 'notebooks' | 'table' | 'journal' | 'templates' } {
    if (!Object.keys(search).length) return {};
    const { view } = search;
    if (Object.keys(search).length !== 1) throw notFound();
    if (isKnowledgeStart(view)) return { view };
    throw notFound();
  },
  component: () => {
    const { view } = Route.useSearch();
    return view === 'table' ? <ResearchTablePage /> : <KnowledgeHome view={view} />;
  },
});

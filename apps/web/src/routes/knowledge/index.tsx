import { createFileRoute, notFound } from '@tanstack/react-router';
import { KnowledgeHome } from '../../knowledge/memo-route';
import { productHead } from '../../shell/head';
import { pageHeadContext } from '../../shell/head-context';

export const Route = createFileRoute('/knowledge/')({
  staleTime: 0,
  gcTime: 0,
  shouldReload: true,
  head: ({ match }) => productHead('notes', pageHeadContext(match.pathname), { robots: 'noindex, nofollow' }),
  validateSearch(search: Record<string, unknown>): { view?: 'notebooks' } {
    if (!Object.keys(search).length) return {};
    if (search.view !== 'notebooks' || Object.keys(search).length !== 1) throw notFound();
    return { view: 'notebooks' };
  },
  component: () => <KnowledgeHome notebooks={Route.useSearch().view === 'notebooks'} />,
});

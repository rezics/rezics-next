import { createFileRoute } from '@tanstack/react-router';
import { ResearchWorkspace } from '../../knowledge/research/workspace';
import { researchSearch } from '../../knowledge/research/evidence';
import { productHead } from '../../shell/head';
import { pageHeadContext } from '../../shell/head-context';

export const Route = createFileRoute('/knowledge/research')({
  validateSearch: researchSearch,
  staleTime: 0,
  gcTime: 0,
  head: ({ match }) => productHead('research', pageHeadContext(match.pathname), { robots: 'noindex, nofollow' }),
  component: ResearchRoute,
});

function ResearchRoute() {
  const { evidence } = Route.useSearch();
  return <ResearchWorkspace key={evidence} evidence={evidence} />;
}

import { createFileRoute } from '@tanstack/react-router';
import { ResearchWorkspace } from '../../knowledge/research/workspace';
import { researchSearch } from '../../knowledge/research/evidence';
import { m } from '../../paraglide/messages.js';
import { pageHead } from '../../shell/head';
import { pageHeadContext } from '../../shell/head-context';

export const Route = createFileRoute('/knowledge/research')({
  validateSearch: researchSearch,
  staleTime: 0,
  gcTime: 0,
  head: ({ match }) =>
    pageHead({ title: m.research_title(), robots: 'noindex, nofollow' }, pageHeadContext(match.pathname)),
  component: ResearchRoute,
});

function ResearchRoute() {
  const { evidence } = Route.useSearch();
  return <ResearchWorkspace key={evidence} evidence={evidence} />;
}

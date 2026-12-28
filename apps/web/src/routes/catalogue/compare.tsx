import { createFileRoute, notFound, useRouterState } from '@tanstack/react-router';
import { ComparisonPage, comparisonSearch, InvalidComparison } from '../../features/catalogue/subject-comparison/page';
import { preparePrivatePage } from '../../kernel/client';
import { productHead } from '../../shell/head';
import { pageHeadContext } from '../../shell/head-context';
import { getLocale } from '../../paraglide/runtime.js';

export const Route = createFileRoute('/catalogue/compare')({
  // Keep the anonymous reader mounted as it commits an admitted pair. A scope change still retires it.
  staticData: { publicCache: false, readingWindowSearch: /^(left|right|view|needs|story)$/ },
  staleTime: 0,
  gcTime: 0,
  validateSearch: (input: Record<string, unknown>) => comparisonSearch(input) ?? { left: '', right: '' },
  beforeLoad: ({ search }) => {
    preparePrivatePage();
    if (search.left === '' || search.right === '') throw notFound();
  },
  notFoundComponent: () => <InvalidComparison locale={getLocale()} />,
  head: ({ match }) => productHead('compare', pageHeadContext(match.pathname), { robots: 'noindex, nofollow' }),
  component: CompareRoute,
});

function CompareRoute() {
  const search = Route.useSearch();
  const navigate = Route.useNavigate();
  const changing = useRouterState({
    select: (state) => {
      if (!state.isLoading) return false;
      const next = comparisonSearch(state.location.search);
      return !next || next.left !== search.left || next.right !== search.right;
    },
  });
  const locale = getLocale();
  return (
    <ComparisonPage
      key={locale}
      locale={locale}
      search={search}
      changing={changing}
      navigate={(next, replace) => navigate({ search: next, replace, resetScroll: !replace })}
    />
  );
}

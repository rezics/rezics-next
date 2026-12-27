import { createFileRoute, notFound } from '@tanstack/react-router';
import { ComparisonPage, comparisonSearch } from '../../features/catalogue/subject-comparison/page';
import { preparePrivatePage } from '../../kernel/client';
import { m } from '../../paraglide/messages.js';
import { getLocale } from '../../paraglide/runtime.js';

export const Route = createFileRoute('/catalogue/compare')({
  staticData: { publicCache: false },
  staleTime: 0,
  gcTime: 0,
  validateSearch: (input: Record<string, unknown>) => comparisonSearch(input) ?? { left: '', right: '' },
  beforeLoad: ({ search }) => {
    preparePrivatePage();
    if (!search.left || !search.right) throw notFound();
  },
  head: () => ({ meta: [{ title: m.subject_compare_title() }, { name: 'robots', content: 'noindex,nofollow' }] }),
  component: CompareRoute,
});

function CompareRoute() {
  const search = Route.useSearch();
  const navigate = Route.useNavigate();
  const locale = getLocale();
  return (
    <ComparisonPage
      key={locale}
      locale={locale}
      search={search}
      navigate={(next, replace) => navigate({ search: next, replace, resetScroll: !replace })}
    />
  );
}

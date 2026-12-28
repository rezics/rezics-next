import { createFileRoute, notFound } from '@tanstack/react-router';
import { preparePrivatePage } from '../../kernel/client';
import { requireSignedIn } from '../../session/guard';
import { m } from '../../paraglide/messages.js';
import { getLocale } from '../../paraglide/runtime.js';
import { pageHead } from '../../shell/head';
import { pageHeadContext } from '../../shell/head-context';
import { insightsSearch } from '../../library/activity/statistics/reading-insights/address';
import { ReadingInsightsPage } from '../../library/activity/statistics/reading-insights/page';

export const Route = createFileRoute('/library/insights')({
  beforeLoad: async (context) => {
    preparePrivatePage();
    await requireSignedIn(context);
  },
  validateSearch: (search: Record<string, unknown>) => {
    // Preserve the year as a URL operand through navigation validation and serialization.
    const { year } = insightsSearch(search);
    if (search.month === undefined) return year === undefined ? {} : { year: String(year) };
    if (
      typeof year !== 'number' ||
      !['string', 'number'].includes(typeof search.month) ||
      !/^([1-9]|1[0-2])$/.test(String(search.month))
    )
      throw notFound();
    return { year: String(year), month: String(search.month) };
  },
  staleTime: 0,
  gcTime: 0,
  head: ({ match }) =>
    pageHead({ title: m.library_insights_title(), robots: 'noindex, nofollow' }, pageHeadContext(match.pathname)),
  component: function InsightsRoute() {
    const address = Route.useSearch();
    const search = insightsSearch(address);
    const navigate = Route.useNavigate();
    const year = search.year === 'invalid' ? undefined : (search.year ?? new Date().getUTCFullYear());
    const locale = getLocale();
    return (
      <ReadingInsightsPage
        key={`${locale}:${year}`}
        year={year}
        initialMonth={address.month === undefined ? undefined : Number(address.month)}
        onYear={(selected) => {
          void navigate({ search: { year: String(selected) } });
        }}
      />
    );
  },
});

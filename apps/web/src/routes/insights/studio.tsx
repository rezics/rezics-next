import { createFileRoute } from '@tanstack/react-router';
import { InsightsPage } from '../../insights/page';
import { activityRoute, studioScope, studioSearch } from '../../insights/route';

export const Route = createFileRoute('/insights/studio')({
  ...activityRoute,
  validateSearch: studioSearch,
  component: function StudioInsights() {
    const search = Route.useSearch();
    const navigate = Route.useNavigate();
    return (
      <InsightsPage
        scope={studioScope(search)}
        days={search.days ?? '7'}
        onDays={(days) => void navigate({ search: { ...search, days }, resetScroll: false })}
      />
    );
  },
});

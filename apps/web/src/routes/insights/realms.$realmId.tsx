import { createFileRoute } from '@tanstack/react-router';
import { InsightsPage } from '../../insights/page';
import { activityRoute, periodSearch, realmScope } from '../../insights/route';

export const Route = createFileRoute('/insights/realms/$realmId')({
  ...activityRoute,
  validateSearch: periodSearch,
  component: function RealmInsights() {
    const { realmId: id } = Route.useParams();
    const { days } = Route.useSearch();
    const navigate = Route.useNavigate();
    return (
      <InsightsPage
        scope={realmScope(id)}
        days={days ?? '7'}
        onDays={(days) => void navigate({ search: { days }, resetScroll: false })}
      />
    );
  },
});

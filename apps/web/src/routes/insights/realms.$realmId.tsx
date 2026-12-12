import { createFileRoute, notFound } from '@tanstack/react-router';
import * as v from 'valibot';
import { realmId } from '../../insights/contract';
import { InsightsPage } from '../../insights/page';
import { activityRoute, periodSearch } from '../../insights/route';

export const Route = createFileRoute('/insights/realms/$realmId')({
  ...activityRoute,
  validateSearch: periodSearch,
  component: function RealmInsights() {
    const { realmId: id } = Route.useParams();
    const { days } = Route.useSearch();
    const navigate = Route.useNavigate();
    if (!v.is(realmId, id)) throw notFound();
    return (
      <InsightsPage
        scope={{ kind: 'realm', id }}
        days={days ?? '7'}
        onDays={(days) => void navigate({ search: { days }, resetScroll: false })}
      />
    );
  },
});

import { createFileRoute } from '@tanstack/react-router';
import type { Scope } from '../../insights/contract';
import { InsightsPage } from '../../insights/page';
import { privateRoute, studioSearch } from '../../insights/route';

export const Route = createFileRoute('/insights/studio')({
  ...privateRoute,
  validateSearch: studioSearch,
  component: function StudioInsights() {
    const search = Route.useSearch();
    const navigate = Route.useNavigate();
    const { catalogueId, revisionId, days } = search;
    const scope: Scope = catalogueId
      ? revisionId
        ? { kind: 'version', id: catalogueId, revisionId, cursor: null }
        : { kind: 'book', id: catalogueId }
      : { kind: 'inventory', page: null };
    return (
      <InsightsPage
        scope={scope}
        days={days ?? '7'}
        onDays={(days) => void navigate({ search: { ...search, days }, resetScroll: false })}
      />
    );
  },
});

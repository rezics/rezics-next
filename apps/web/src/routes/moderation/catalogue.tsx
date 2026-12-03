import { createFileRoute, useNavigate } from '@tanstack/react-router';
import { useCallback } from 'react';
import { CatalogueReportsVisit, catalogueReportsSearch } from '../../moderation/catalogue-reports-page';

export const Route = createFileRoute('/moderation/catalogue')({
  validateSearch: catalogueReportsSearch,
  head: () => ({ meta: [{ name: 'robots', content: 'noindex, nofollow' }] }),
  component: CatalogueReportsRoute,
});

function CatalogueReportsRoute() {
  const { cursor, reportId } = Route.useSearch();
  const navigate = useNavigate({ from: '/moderation/catalogue' });
  const next = useCallback(
    (value: string) => void navigate({ search: (previous) => ({ ...previous, cursor: value }) }),
    [navigate],
  );
  const restart = useCallback(() => void navigate({ search: () => ({}) }), [navigate]);
  return (
    <CatalogueReportsVisit
      key={reportId === undefined ? `page:${cursor ?? ''}` : `report:${reportId}`}
      {...(cursor === undefined ? {} : { cursor })}
      {...(reportId === undefined ? {} : { reportId })}
      onNext={next}
      onRestart={restart}
    />
  );
}

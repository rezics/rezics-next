import { createFileRoute, useNavigate, useRouter } from '@tanstack/react-router';
import { useCallback, useState } from 'react';
import { getLocale } from '../../paraglide/runtime.js';
import { catalogueReportsSearch } from '../../moderation/catalogue-reports-address';
import { CatalogueReportsVisit, catalogueQueueReturn } from '../../moderation/catalogue-reports-page';
import { catalogueReportsReadKey, type CatalogueReportKind } from '../../moderation/catalogue-reports-read';

export const Route = createFileRoute('/moderation/catalogue')({
  validateSearch: catalogueReportsSearch,
  head: () => ({ meta: [{ name: 'robots', content: 'noindex, nofollow' }] }),
  component: CatalogueReportsRoute,
});

function CatalogueReportsRoute() {
  const router = useRouter();
  const [origin] = useState(() => catalogueQueueReturn(router.state.resolvedLocation?.publicHref));
  const search = Route.useSearch();
  const { cursor, reportId, targetKind } = search;
  const navigate = useNavigate({ from: '/moderation/catalogue' });
  const next = useCallback(
    (value: string) => void navigate({ search: (previous) => ({ ...previous, cursor: value }) }),
    [navigate],
  );
  const selectKind = useCallback(
    (kind: CatalogueReportKind) =>
      void navigate({ search: () => (kind === 'account' ? { targetKind: 'account' } : {}) }),
    [navigate],
  );
  const restart = useCallback(() => selectKind(targetKind ?? 'subject'), [selectKind, targetKind]);
  return (
    <CatalogueReportsVisit
      key={JSON.stringify([getLocale(), catalogueReportsReadKey(cursor, reportId, targetKind)])}
      {...(origin?.locale === getLocale() ? { queue: origin.queue } : {})}
      {...search}
      onNext={next}
      onRestart={restart}
      onSelectKind={selectKind}
    />
  );
}

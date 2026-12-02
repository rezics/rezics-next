import { useQueryClient } from '@tanstack/react-query';
import { createFileRoute } from '@tanstack/react-router';
import { useCallback, useMemo } from 'react';
import { useGeoAdmission } from '../features/geography/admission';
import { GeoReview } from '../features/geography/review';
import { geoReviewSearch, type GeoReviewSearch } from '../features/geography/review-model';
import { createGeoReviewPort } from '../features/geography/review-transport';
import { viewerExposureLifetime, viewerExposureQuery } from '../kernel/viewer-exposure';
import { m } from '../paraglide/messages.js';
import { getLocale } from '../paraglide/runtime.js';
import { requireSignedIn } from '../session/guard';
import { pageHead } from '../shell/head';
import { pageHeadContext } from '../shell/head-context';
import { PageHeading } from '../shell/page-heading';

export const Route = createFileRoute('/geography_/review')({
  beforeLoad: requireSignedIn,
  staticData: { sessionReread: true },
  validateSearch: geoReviewSearch,
  headers: () => ({ 'cache-control': 'private, no-store', 'x-robots-tag': 'noindex, nofollow' }),
  head: ({ match }) =>
    pageHead({ title: m.geography_review_title(), robots: 'noindex, nofollow' }, pageHeadContext(match.pathname)),
  component: GeoReviewRoute,
});

function GeoReviewRoute() {
  const search = Route.useSearch();
  const navigate = Route.useNavigate();
  const locale = getLocale();
  const client = useQueryClient();
  const admission = useGeoAdmission('geo_manage');
  const subject = admission.state === 'ready' ? admission.subject : undefined;
  const isCurrent = admission.state === 'ready' ? admission.isCurrent : undefined;
  const port = useMemo(
    () => (subject && isCurrent ? createGeoReviewPort({ subject, isCurrent }, locale) : undefined),
    [isCurrent, locale, subject],
  );
  const onTarget = useCallback(
    (next: GeoReviewSearch) => {
      if (isCurrent?.()) void navigate({ search: next });
    },
    [isCurrent, navigate],
  );
  const onDenied = useCallback(() => {
    if (!isCurrent?.()) return;
    const snapshot = viewerExposureLifetime(client).getSnapshot();
    if (snapshot.state === 'signed-in')
      void client.invalidateQueries({ queryKey: viewerExposureQuery(snapshot.observation).queryKey, exact: true });
  }, [client, isCurrent]);

  return (
    <section aria-labelledby="geo-review-heading" className="min-w-0 space-y-4">
      <PageHeading id="geo-review-heading">{m.geography_review_title()}</PageHeading>
      {admission.state === 'ready' && port ? (
        <GeoReview
          key={JSON.stringify([admission.subject, admission.revision, search.subject, search.candidate])}
          search={search}
          port={port}
          onTarget={onTarget}
          onDenied={onDenied}
        />
      ) : (
        <p role="status">
          {admission.state === 'denied'
            ? m.geography_access_denied()
            : admission.state === 'unavailable'
              ? m.geography_access_unavailable()
              : m.access_loading()}
        </p>
      )}
    </section>
  );
}

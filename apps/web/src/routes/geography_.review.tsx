import { Button } from '@rezics/ui/shadcn/button';
import { createFileRoute } from '@tanstack/react-router';
import { useCallback } from 'react';
import { GeographyLink, GeoReview, useGeoReviewVisit } from '../features/geography/review-visit';
import { geoReviewSearch, type GeoReviewSearch } from '../features/geography/route-search';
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
  const { admission, isCurrent, port, onDenied, checkAccess } = useGeoReviewVisit(locale);
  const onTarget = useCallback(
    (next: GeoReviewSearch) => {
      if (isCurrent?.()) void navigate({ search: next });
    },
    [isCurrent, navigate],
  );

  return (
    <section
      aria-labelledby="geo-review-heading"
      className="mx-auto w-full min-w-0 max-w-5xl space-y-5 pb-8 wrap-anywhere"
    >
      <header className="space-y-2">
        <GeographyLink />
        <PageHeading id="geo-review-heading">{m.geography_review_title()}</PageHeading>
      </header>
      {admission.state === 'ready' && port ? (
        <GeoReview
          key={JSON.stringify([admission.subject, admission.revision, search.subject, search.candidate])}
          search={search}
          port={port}
          onTarget={onTarget}
          onDenied={onDenied}
        />
      ) : (
        <div className="space-y-2">
          <p role="status">
            {admission.state === 'denied'
              ? m.geography_access_denied()
              : admission.state === 'unavailable'
                ? m.geography_access_unavailable()
                : m.access_loading()}
          </p>
          {checkAccess && (
            <Button className="ui-control" type="button" variant="outline" onClick={checkAccess}>
              {m.geography_check_access()}
            </Button>
          )}
        </div>
      )}
    </section>
  );
}

import { createFileRoute } from '@tanstack/react-router';
import { Button } from '@rezics/ui/shadcn/button';
import { GeographyWorkspace, useGeographyVisit } from '../features/geography/map-visit';
import { geographySearch } from '../features/geography/route-search';
import { m } from '../paraglide/messages.js';
import { getLocale } from '../paraglide/runtime.js';
import { requireSignedIn } from '../session/guard';
import { PageHeading } from '../shell/page-heading';
import { pageHead } from '../shell/head';
import { pageHeadContext } from '../shell/head-context';

export const Route = createFileRoute('/geography')({
  beforeLoad: requireSignedIn,
  staticData: { sessionReread: true },
  validateSearch: geographySearch,
  headers: () => ({ 'cache-control': 'private, no-store', 'x-robots-tag': 'noindex, nofollow' }),
  head: ({ match }) =>
    pageHead({ title: m.geography_title(), robots: 'noindex, nofollow' }, pageHeadContext(match.pathname)),
  component: GeographyRoute,
});

function GeographyRoute() {
  const search = Route.useSearch();
  const locale = getLocale();
  const { admission, port, onSearch, onDenied, isChecking, checkAccess } = useGeographyVisit(locale);

  if (admission.state === 'ready' && port) {
    return (
      <GeographyWorkspace
        key={JSON.stringify([admission.subject, admission.revision])}
        search={search}
        onSearch={onSearch}
        onDenied={onDenied}
        port={port}
        locale={locale}
        fixedScope={Boolean(search.zone)}
        canReview={admission.canManage}
      />
    );
  }

  const pending = isChecking || admission.state === 'unknown';
  const message = pending
    ? m.access_loading()
    : admission.state === 'unavailable'
      ? m.geography_access_unavailable()
      : m.geography_access_denied();
  return (
    <section className="min-w-0 space-y-3" aria-labelledby="geography-access-heading">
      <PageHeading id="geography-access-heading">{m.geography_title()}</PageHeading>
      <p role="status">{message}</p>
      {checkAccess && (
        <Button
          className="ui-control"
          type="button"
          variant="outline"
          disabled={pending}
          onClick={() => void checkAccess()}
        >
          {m.geography_check_access()}
        </Button>
      )}
    </section>
  );
}

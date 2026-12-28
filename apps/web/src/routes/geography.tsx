import { useQueryClient } from '@tanstack/react-query';
import { createFileRoute, notFound, useRouter } from '@tanstack/react-router';
import { Button } from '@rezics/ui/shadcn/button';
import { useCallback, useMemo, useRef, useState } from 'react';
import { useGeoAdmission } from '../features/geography/admission';
import { geoAddress, geoSearch, type GeoSearch } from '../features/geography/model';
import { geoSearchVisitFromAddress } from '../features/geography/search-handoff';
import { createGeoReaderPort } from '../features/geography/transport';
import { GeographyWorkspace } from '../features/geography/workspace';
import { operationIsAdmitted } from '../kernel/exposure';
import { viewerExposureQuery } from '../kernel/viewer-exposure';
import { browserObservation, type BrowserReader } from '../reader/lifetime/index';
import { m } from '../paraglide/messages.js';
import { getLocale } from '../paraglide/runtime.js';
import { requireSignedIn } from '../session/guard';
import { PageHeading } from '../shell/page-heading';
import { pageHead } from '../shell/head';
import { pageHeadContext } from '../shell/head-context';

export const Route = createFileRoute('/geography')({
  beforeLoad: requireSignedIn,
  staticData: { sessionReread: true },
  validateSearch: (raw) => {
    if (raw.searchVisit !== undefined) {
      const visit = geoSearchVisitFromAddress(raw);
      if (!visit) throw notFound();
      return visit;
    }
    if (raw.mapCursor !== undefined) throw notFound();
    const search = geoSearch(raw);
    for (const key of ['subject', 'area', 'zone'] as const) {
      if (raw[key] !== undefined && !search[key]) throw notFound();
    }
    return search;
  },
  headers: () => ({ 'cache-control': 'private, no-store', 'x-robots-tag': 'noindex, nofollow' }),
  head: ({ match }) =>
    pageHead({ title: m.geography_title(), robots: 'noindex, nofollow' }, pageHeadContext(match.pathname)),
  component: GeographyRoute,
});

function GeographyRoute() {
  const search = Route.useSearch();
  const router = useRouter();
  const locale = getLocale();
  const client = useQueryClient();
  const admission = useGeoAdmission();
  const lifetime = browserObservation(client);
  const snapshot = lifetime.getSnapshot();
  const observation = snapshot.state === 'signed-in' ? snapshot.observation : undefined;
  const blocked = useRef<BrowserReader>(undefined);
  const [denied, setDenied] = useState<BrowserReader>();
  const [checking, setChecking] = useState<BrowserReader>();
  const locallyDenied = observation !== undefined && observation === denied;
  const isChecking = observation !== undefined && observation === checking;
  const subject = admission.state === 'ready' ? admission.subject : undefined;
  const isAdmitted = admission.state === 'ready' ? admission.isCurrent : undefined;

  const port = useMemo(
    () =>
      subject && observation && isAdmitted
        ? createGeoReaderPort({ subject, isCurrent: () => blocked.current !== observation && isAdmitted() }, locale)
        : undefined,
    [isAdmitted, locale, observation, subject],
  );
  const onDenied = useCallback(() => {
    if (!observation || !isAdmitted?.() || blocked.current === observation) return;
    blocked.current = observation;
    setDenied(observation);
    void client.invalidateQueries({ queryKey: viewerExposureQuery(observation).queryKey, exact: true });
  }, [client, isAdmitted, observation]);
  const onSearch = useCallback(
    (next: GeoSearch, replace = false) => {
      if (!isAdmitted?.() || blocked.current === observation) return;
      void router.navigate({ href: geoAddress(next, locale), replace, resetScroll: false });
    },
    [isAdmitted, locale, observation, router],
  );

  async function checkAccess() {
    if (!observation || isChecking || lifetime.getSnapshot() !== snapshot) return;
    setChecking(observation);
    try {
      const result = await client.fetchQuery({ ...viewerExposureQuery(observation), staleTime: 0 });
      if (
        lifetime.getSnapshot() === snapshot &&
        result.subject === observation.subject &&
        result.state === 'ready' &&
        operationIsAdmitted('geo.query', result.admitted) &&
        blocked.current === observation
      ) {
        blocked.current = undefined;
        setDenied(undefined);
      }
    } catch {
      // The shared admission query owns the unavailable result.
    } finally {
      setChecking((active) => (active === observation ? undefined : active));
    }
  }

  if (admission.state === 'ready' && port && !locallyDenied) {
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
      {observation && (isChecking || admission.state !== 'unknown') && (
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

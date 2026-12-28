import { useQueryClient } from '@tanstack/react-query';
import { useRouter } from '@tanstack/react-router';
import { useCallback, useMemo, useRef, useState } from 'react';
import { operationIsAdmitted } from '../../kernel/exposure';
import { viewerExposureQuery } from '../../kernel/viewer-exposure';
import { browserObservation, type BrowserReader } from '../../reader/lifetime/index';
import { useGeoAdmission } from './admission';
import { geoAddress, type GeoSearch } from './model';
import { createGeoReaderPort } from './transport';

export { GeographyWorkspace } from './workspace';

/** Keep map reads, navigation and denial recovery on the same viewer observation. */
export function useGeographyVisit(locale: string) {
  const router = useRouter();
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

  return {
    admission,
    port: locallyDenied ? undefined : port,
    onSearch,
    onDenied,
    isChecking,
    checkAccess: observation && (isChecking || admission.state !== 'unknown') ? checkAccess : undefined,
  };
}

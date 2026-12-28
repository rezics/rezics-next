import { useQueryClient } from '@tanstack/react-query';
import { useCallback, useMemo } from 'react';
import { viewerExposureQuery } from '../../kernel/viewer-exposure';
import { browserObservation } from '../../reader/lifetime/index';
import { useGeoAdmission } from './admission';
import { createGeoReviewPort } from './review-transport';

export { GeographyLink } from '../../geo/controls';
export { GeoReview } from './review';

export function useGeoReviewVisit(locale: string) {
  const client = useQueryClient();
  const admission = useGeoAdmission('geo_manage');
  const subject = admission.state === 'ready' ? admission.subject : undefined;
  const isCurrent = admission.state === 'ready' ? admission.isCurrent : undefined;
  const port = useMemo(
    () => (subject && isCurrent ? createGeoReviewPort({ subject, isCurrent }, locale) : undefined),
    [isCurrent, locale, subject],
  );
  const checkAccess = useCallback(() => {
    const snapshot = browserObservation(client).getSnapshot();
    if (snapshot.state === 'signed-in')
      void client.invalidateQueries({ queryKey: viewerExposureQuery(snapshot.observation).queryKey, exact: true });
  }, [client]);
  const onDenied = useCallback(() => {
    if (isCurrent?.()) checkAccess();
  }, [checkAccess, isCurrent]);

  const canCheck =
    (admission.state === 'denied' || admission.state === 'unavailable') &&
    browserObservation(client).getSnapshot().state === 'signed-in';
  return { admission, isCurrent, port, onDenied, checkAccess: canCheck ? checkAccess : undefined };
}

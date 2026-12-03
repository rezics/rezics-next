import { useEffect, useState } from 'react';
import {
  readStudioAuthoringAdmission,
  type StudioAuthoringAdmission,
  type StudioAuthoringFeature,
} from './authoring-admission';

export function useStudioAuthoringAdmission(accountId: string | null, feature: StudioAuthoringFeature) {
  const [observed, setObserved] = useState<{
    accountId: string;
    feature: StudioAuthoringFeature;
    result: StudioAuthoringAdmission;
  }>();
  useEffect(() => {
    if (!accountId) return;
    let active: AbortController | undefined;
    const load = () => {
      active?.abort();
      const request = new AbortController();
      active = request;
      const receive = (result: StudioAuthoringAdmission) => {
        if (!request.signal.aborted) setObserved({ accountId, feature, result });
      };
      void readStudioAuthoringAdmission({ data: { accountId, feature }, signal: request.signal }).then(receive, () =>
        receive('unavailable'),
      );
    };
    load();
    window.addEventListener('online', load);
    window.addEventListener('offline', load);
    window.addEventListener('focus', load);
    return () => {
      active?.abort();
      window.removeEventListener('online', load);
      window.removeEventListener('offline', load);
      window.removeEventListener('focus', load);
    };
  }, [accountId, feature]);
  return observed?.accountId === accountId && observed.feature === feature ? observed.result : 'unknown';
}

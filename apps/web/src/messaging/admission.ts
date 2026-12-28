import { useQueryClient, type QueryClient } from '@tanstack/react-query';
import { useEffect } from 'react';
import { viewerExposureQuery, type ViewerExposure } from '../kernel/viewer-exposure';
import { useOperationAdmission, type OperationAdmission } from '../kernel/exposure';
import { browserObservation, type BrowserReader } from '../reader/lifetime/index';
import { useSession } from '../session/query';

const recheckInterval = 30_000;
const wakeupInterval = 1_000;

/** Messaging only opens for the current authenticated viewer with native platform admission. */
export function useMessagingAdmission(): OperationAdmission {
  const session = useSession();
  const admission = useOperationAdmission('messaging.list');
  if (session.state === 'signed-in') return admission;
  if (session.state === 'signed-out') return 'denied';
  return session.state === 'unavailable' ? 'unavailable' : 'unknown';
}

/** Refresh the shared admission while the messages route is visible. */
export function useMessagingAdmissionRecheck(enabled: boolean): void {
  const client = useQueryClient();
  useEffect(() => {
    if (!enabled) return;
    const reader = browserObservation(client);
    let lastCheck = -Infinity;
    const recheck = () => {
      const current = reader.getSnapshot();
      const now = Date.now();
      if (document.visibilityState !== 'visible' || current.state !== 'signed-in' || now - lastCheck < wakeupInterval)
        return;
      lastCheck = now;
      const { queryKey } = viewerExposureQuery(current.observation);
      void client.refetchQueries({ queryKey, exact: true, type: 'active' }, { cancelRefetch: false });
    };
    recheck();
    const timer = window.setInterval(recheck, recheckInterval);
    window.addEventListener('focus', recheck);
    document.addEventListener('visibilitychange', recheck);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener('focus', recheck);
      document.removeEventListener('visibilitychange', recheck);
    };
  }, [client, enabled]);
}

/** Retire only the matching viewer's Messaging proof after native platform closure. */
export async function invalidateMessagingAdmission(client: QueryClient, origin: BrowserReader): Promise<void> {
  const reader = browserObservation(client);
  const current = reader.getSnapshot();
  if (current.state !== 'signed-in' || current.observation !== origin) return;
  const { queryKey } = viewerExposureQuery(origin);
  await client.cancelQueries({ queryKey, exact: true });
  if (reader.getSnapshot() !== current) return;
  client.setQueryData<ViewerExposure>(queryKey, (result) =>
    result?.admitted.includes('messaging')
      ? { ...result, admitted: result.admitted.filter((group) => group !== 'messaging') }
      : result,
  );
  await client.invalidateQueries({ queryKey, exact: true });
}

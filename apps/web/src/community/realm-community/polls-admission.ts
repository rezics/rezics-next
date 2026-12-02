import type { QueryClient } from '@tanstack/react-query';
import { operationIsAdmitted, useOperationAdmission } from '../../kernel/exposure';
import {
  viewerExposureLifetime,
  viewerExposureQuery,
  type ViewerExposure,
  type ViewerObservation,
} from '../../kernel/viewer-exposure';

const operation = 'thread.list_polls';

export function usePollDirectoryAdmission(refreshWhenActive = true) {
  return useOperationAdmission(operation, undefined, refreshWhenActive);
}

/** Recheck the browser's live session and exposure before activating a previously rendered control. */
export function currentPollDirectoryViewer(client: QueryClient | undefined, expected?: ViewerObservation) {
  if (!client) return;
  const reader = viewerExposureLifetime(client).getSnapshot();
  if (reader.state !== 'signed-in' || (expected && reader.observation !== expected)) return;
  const { observation } = reader;
  const state = client.getQueryState<ViewerExposure>(viewerExposureQuery(observation).queryKey);
  if (
    state?.status === 'success' &&
    !state.isInvalidated &&
    state.data?.subject === observation.subject &&
    state.data.state !== 'denied' &&
    state.data.state !== 'unavailable' &&
    operationIsAdmitted(operation, state.data.admitted)
  )
    return observation;
}

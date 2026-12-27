import type { QueryClient } from '@tanstack/react-query';
import { browserObservation } from '../reader/lifetime/index';
import { viewerExposureLifetime, viewerExposureQuery } from '../kernel/viewer-exposure';
import { exposureQuery } from './query';
import { sessionQuery, useSession } from './index';
import type { RecoveryObserver, RecoveryObservation } from '../library/application';
import { LibraryPrivateLifetime } from '../library/private-lifetime';
import { SearchLibraryActionBinding } from '../library/search-action-binding';
import type { ReactNode } from 'react';
import { LibraryApplicationContext, type LibraryApplication } from '../library/application';
import {
  useOperation,
  useOperationAdmission,
  useWorkspaceAdmission,
  useReaderCurrentOrigin,
  useReaderAddress,
  useReaderResponseOrigin,
} from './reader';

/** Bind existing producers for Library's root-mounted consumer boundary; own no session or admission state. */
export const libraryApplication: LibraryApplication = {
  recoveryObservation,
  useSession,
  useOperation,
  useOperationAdmission,
  useWorkspaceAdmission,
  useReaderCurrentOrigin,
  useReaderAddress,
  useReaderResponseOrigin,
};

export function LibraryApplicationBoundary({ children }: { children: ReactNode }) {
  return (
    <LibraryApplicationContext value={libraryApplication}>
      <SearchLibraryActionBinding>
        <LibraryPrivateLifetime>{children}</LibraryPrivateLifetime>
      </SearchLibraryActionBinding>
    </LibraryApplicationContext>
  );
}

/** Observe the actual producer incarnations, including equal-value replacement and A/B/A updates. */
function recoveryObservation(client: QueryClient | undefined): RecoveryObserver {
  let signature: readonly unknown[] = [];
  let snapshot: RecoveryObservation = { subject: null, csrfToken: null, identity: {} };
  const read = () => {
    const session = client?.getQueryState(sessionQuery.queryKey);
    const exposure = client?.getQueryState(exposureQuery.queryKey);
    const viewer = client && viewerExposureLifetime(client).getSnapshot();
    const scopedKey = viewerExposureQuery(viewer?.state === 'signed-in' ? viewer.observation : undefined).queryKey;
    const scoped = client?.getQueryState(scopedKey);
    const initializing = [exposure, scoped].some(
      (state) => state?.status === 'pending' && state.fetchStatus !== 'idle',
    );
    const next = [
      client?.getQueryCache().find({ queryKey: sessionQuery.queryKey, exact: true }),
      session?.status,
      session?.dataUpdateCount,
      session?.data,
      client?.getQueryCache().find({ queryKey: exposureQuery.queryKey, exact: true }),
      exposure?.status,
      exposure?.dataUpdateCount,
      exposure?.data,
      viewer,
      client?.getQueryCache().find({ queryKey: scopedKey, exact: true }),
      scoped?.status,
      scoped?.dataUpdateCount,
      scoped?.data,
      initializing,
    ];
    if (next.some((value, index) => value !== signature[index])) {
      signature = next;
      const data = session?.status === 'success' ? session.data : undefined;
      snapshot = {
        subject: data?.state === 'signed-in' ? (data.subject ?? null) : null,
        csrfToken: data?.state === 'signed-in' ? data.csrfToken : null,
        identity: {},
        initializing,
      };
    }
    return snapshot;
  };
  return {
    read,
    subscribe: (notify) => {
      if (!client) return () => {};
      // Sibling queries can be created during render. Only a new authority generation retires a visit.
      let observed = read();
      const changed = () => {
        const next = read();
        if (next === observed) return;
        observed = next;
        notify();
      };
      const stopCache = browserObservation(client).subscribeCache(changed);
      const stopViewer = viewerExposureLifetime(client).subscribe(changed);
      return () => {
        stopCache();
        stopViewer();
      };
    },
  };
}

export { workspaceAdmission } from '../reader/workspace-admission';

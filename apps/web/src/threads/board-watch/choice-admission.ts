import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useLayoutEffect, useSyncExternalStore } from 'react';
import { hasSubjectAccess } from '../../community/realm-community/linked-subject-trail';
import { viewerExposureQuery } from '../../kernel/viewer-exposure';
import { browserObservation } from '../../reader/lifetime/index';

/** Retire disclosed choice names and destinations even if a second update restores access before React renders. */
export function useWatchChoiceAdmission(accountId: string, observe: (admitted: boolean) => void) {
  const client = useQueryClient();
  const readers = browserObservation(client);
  const reader = useSyncExternalStore(readers.subscribe, readers.getSnapshot, readers.getServerSnapshot);
  const viewer =
    reader.state === 'signed-in' && reader.observation.subject === accountId ? reader.observation : undefined;
  useQuery({ ...viewerExposureQuery(viewer), refetchOnWindowFocus: 'always', refetchOnReconnect: 'always' });

  useLayoutEffect(() => {
    if (!viewer) return;
    const key = viewerExposureQuery(viewer).queryKey;
    let initial = true;
    const update = () => {
      // Distinguish the first pending request from losing a decision we already observed.
      const state = client.getQueryState(key);
      if (initial && state?.status === 'pending' && !state.isInvalidated) return;
      initial = false;
      observe(readers.getSnapshot() === reader && hasSubjectAccess(client, viewer, 'realm.discussion_classifications'));
    };
    const stop = readers.subscribeCache(({ type, query }) => {
      if (type !== 'updated' && type !== 'removed') return;
      if (key.length === query.queryKey.length && key.every((part, i) => part === query.queryKey[i])) update();
    });
    const retire = readers.subscribeRetirement(() => observe(false));
    update();
    return () => {
      stop();
      retire();
    };
  }, [client, observe, reader, readers, viewer]);
}

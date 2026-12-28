import { useQueryClient } from '@tanstack/react-query';
import { useMemo, useSyncExternalStore } from 'react';
import { browserObservation } from '../reader/lifetime/index';
import { useSession } from '../session/query';

export function useFavoritesReader() {
  const client = useQueryClient();
  const session = useSession();
  const source = browserObservation(client);
  const snapshot = useSyncExternalStore(source.subscribe, source.getSnapshot, source.getServerSnapshot);
  const reader = useMemo(() => {
    if (snapshot.state !== 'signed-in' || snapshot.observation.subject !== session.subject) return null;
    const { id, subject } = snapshot.observation;
    const current = () => source.getSnapshot() === snapshot;
    return { id, subject, current, snapshot, csrfToken: session.csrfToken };
  }, [snapshot, source, session.subject, session.csrfToken]);
  return { reader, session };
}

export type FavoritesReader = NonNullable<ReturnType<typeof useFavoritesReader>['reader']>;

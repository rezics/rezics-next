import { useQueryClient } from '@tanstack/react-query';
import { useMemo, useSyncExternalStore } from 'react';
import { privateReaderFingerprint, samePrivateReader } from '../../moderation/private-reader-origin';
import { browserObservation, cachedBrowserSession } from '../../session';
import type { AchievementReadResult } from './transport.server';

export class AchievementReadError extends Error {
  constructor(readonly state: 'denied' | 'unavailable') {
    super(state === 'denied' ? 'Achievements are not available for this account' : 'Achievements are unavailable');
  }
}

export function useAchievementViewer() {
  const client = useQueryClient();
  const source = browserObservation(client);
  const snapshot = useSyncExternalStore(source.subscribe, source.getSnapshot, source.getServerSnapshot);
  return useMemo(() => {
    if (snapshot.state !== 'signed-in') return null;
    const { subject, id } = snapshot.observation;
    const csrfToken = cachedBrowserSession(client).csrfToken;
    const current = () => source.getSnapshot() === snapshot;
    const prefix = ['achievements', subject, id] as const;

    return {
      id,
      prefix,
      async read<T>(request: () => Promise<AchievementReadResult<T>>) {
        if (!current()) throw new AchievementReadError('denied');
        const result = await request();
        if (result.state !== 'ready') throw new AchievementReadError(result.state);
        const csrfFingerprint = await privateReaderFingerprint(csrfToken);
        if (!current() || !samePrivateReader({ subject, csrfFingerprint }, result.origin))
          throw new AchievementReadError('denied');
        return result.value;
      },
      csrfHeader() {
        if (!current() || !csrfToken) throw new AchievementReadError('denied');
        return { 'x-csrf-token': csrfToken };
      },
      async refresh() {
        if (current()) await client.invalidateQueries({ queryKey: prefix });
      },
    };
  }, [client, snapshot, source]);
}

export type AchievementViewer = NonNullable<ReturnType<typeof useAchievementViewer>>;

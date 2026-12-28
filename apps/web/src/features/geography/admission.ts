import { QueryClient, QueryClientContext, useQuery } from '@tanstack/react-query';
import { useCallback, useContext, useMemo, useSyncExternalStore } from 'react';
import { viewerExposureQuery, type ViewerExposure } from '../../kernel/viewer-exposure';
import { browserObservation } from '../../reader/lifetime/index';
import { useSession } from '../../session/query';

export type GeoAdmission =
  | { state: 'unknown' | 'denied' | 'unavailable' }
  | { state: 'ready'; subject: string; revision: number; isCurrent(): boolean; canManage: boolean };

const disconnectedClient = new QueryClient();

export function useGeoAdmission(
  gate: 'geo_read' | 'geo_manage' = 'geo_read',
  refresh: 'live' | 'shared' = 'live',
): GeoAdmission {
  useSession();
  const client = useContext(QueryClientContext) ?? disconnectedClient;
  const lifetime = browserObservation(client);
  const snapshot = useSyncExternalStore(lifetime.subscribe, lifetime.getSnapshot, lifetime.getServerSnapshot);
  const observation = snapshot.state === 'signed-in' ? snapshot.observation : undefined;
  const options = useMemo(() => viewerExposureQuery(observation), [observation]);
  const result = useQuery(
    refresh === 'shared'
      ? options
      : {
          ...options,
          refetchOnMount: 'always',
          refetchOnReconnect: 'always',
          refetchOnWindowFocus: 'always',
          refetchInterval: 30_000,
        },
    client,
  );

  const isCurrent = useCallback(() => {
    if (!observation || lifetime.getSnapshot() !== snapshot) return false;
    const current = client.getQueryState<ViewerExposure>(options.queryKey);
    return (
      current?.status === 'success' &&
      current.data?.subject === observation.subject &&
      current.data.state !== 'denied' &&
      current.data.state !== 'unavailable' &&
      current.data.admitted.includes(gate)
    );
  }, [client, gate, lifetime, observation, options.queryKey, snapshot]);

  return useMemo(() => {
    if (snapshot.state === 'signed-out') return { state: 'denied' };
    if (!observation) return { state: 'unknown' };
    if (result.isError || result.data?.state === 'unavailable') return { state: 'unavailable' };
    const proof = result.data;
    if (!proof) return { state: 'unknown' };
    if (proof.state === 'denied' || proof.subject !== observation.subject || !proof.admitted.includes(gate))
      return { state: 'denied' };
    return {
      state: 'ready',
      subject: observation.subject,
      revision: observation.id,
      canManage: proof.admitted.includes('geo_manage'),
      isCurrent,
    };
  }, [gate, isCurrent, observation, result.data, result.isError, snapshot]);
}

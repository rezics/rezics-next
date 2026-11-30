import { createContext, useContext, useEffect } from 'react';
import { QueryClient, queryOptions, useQuery } from '@tanstack/react-query';
import { createServerFn } from '@tanstack/react-start';
import { getRequest, setResponseHeader } from '@tanstack/react-start/server';
import type { SessionEnv } from '../session/client';

export type ExposureReadState = 'ready' | 'denied' | 'unavailable';
export type ViewerExposure = {
  subject: string | null;
  admitted: readonly string[];
  state?: ExposureReadState;
  needsCredential?: true;
};
export type ViewerObservation = { subject: string; id: number };
export type ViewerExposureSnapshot =
  | { state: 'unknown' | 'inactive' | 'signed-out' }
  | { state: 'signed-in'; observation: ViewerObservation };

const closedExposure: ViewerExposure = { subject: null, admitted: [], state: 'unavailable' };
const closedSnapshot: ViewerExposureSnapshot = { state: 'unknown' };

export const ExposureCredentialContext = createContext<'refresh' | 'fresh'>('refresh');

function expectedSubject(input: string | { subject: string; fresh: true }) {
  const passive = typeof input === 'object' && input !== null && 'fresh' in input && input.fresh === true;
  const value = passive && 'subject' in input ? input.subject : input;
  if (typeof value !== 'string' || !value || value.length > 256) throw new Error('Invalid viewer');
  return passive ? { subject: value, fresh: true as const } : value;
}

/** The subject and credential are captured from the same prepared request as the exposure read. */
export const readViewerExposure = createServerFn({ method: 'GET' })
  .validator(expectedSubject)
  .handler(async ({ data }): Promise<ViewerExposure> => {
    const passive = typeof data !== 'string';
    const expected = passive ? data.subject : data;
    setResponseHeader('Cache-Control', 'private, no-store');
    try {
      const { env } = await import('cloudflare:workers');
      const { prepareSession, sessionSubject, viewerCredential } = await import('../session/request');
      const request = getRequest();
      await prepareSession(request, env as Partial<SessionEnv>, { refresh: !passive });
      const subject = sessionSubject(request);
      const authorization = viewerCredential(request);
      // The expected subject can reject a read, but only the prepared request establishes its identity.
      if (!subject || subject !== expected || !authorization) return { ...closedExposure, state: 'denied' };
      const { readAdmittedResult } = await import('./exposure');
      return { subject, ...(await readAdmittedResult(authorization)) };
    } catch (error) {
      if (passive && error instanceof Error && error.name === 'SessionUnavailableError')
        return { ...closedExposure, needsCredential: true };
      return closedExposure;
    }
  });

export function viewerExposureQuery(
  observation: ViewerObservation | undefined,
  credential: 'refresh' | 'fresh' = 'refresh',
) {
  return queryOptions({
    queryKey: observation
      ? (['exposure', 'viewer', observation.subject, observation.id] as const)
      : (['exposure', 'viewer', 'closed'] as const),
    queryFn: () =>
      observation
        ? readViewerExposure({
            data: credential === 'fresh' ? { subject: observation.subject, fresh: true } : observation.subject,
          })
        : Promise.resolve(closedExposure),
    enabled: observation !== undefined,
    staleTime: (query) => (query.state.data?.state === 'unavailable' ? 0 : Infinity),
    gcTime: 0,
    retry: false,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
  });
}

/** Chrome can share the page's verified exposure without initiating a token rotation.
 * If a page joins a fresh-only read that needs renewal, its observer retries on the same key. */
export function useViewerExposure(observation: ViewerObservation | undefined, enabled: boolean, client?: QueryClient) {
  const credential = useContext(ExposureCredentialContext);
  const result = useQuery(
    { ...viewerExposureQuery(observation, credential), enabled: !!observation && enabled },
    client,
  );
  const { data, refetch } = result;
  useEffect(() => {
    if (enabled && observation && credential === 'refresh' && data?.needsCredential)
      void refetch({ cancelRefetch: false });
  }, [enabled, observation, credential, data, refetch]);
  return result;
}

// Compatibility for operation callers; session owns observation and retirement.
export { browserObservation as viewerExposureLifetime } from '../session/observation';

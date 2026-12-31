import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useLocation } from '@tanstack/react-router';
import { createContext, useContext, useSyncExternalStore } from 'react';
import { getLocale } from '../paraglide/runtime.js';
import { browserObservation, useReaderVisit } from '../reader/lifetime/index';
import { useSession } from '../session/query';
import { hostedRequest, type HostedCommand, type HostedResult } from './hosted-actions';
import type { HostedSession } from './hosted-review';

// A local preview can substitute the transport while using the same reader, gate and review lifecycle.
export const HostedTransport = createContext<HostedSession['request'] | null>(null);

// Display and its finder share one current reader check, even when new offers are hidden locally.
export function useHostedDisplayAccess(viewer: string, enabled: boolean): boolean {
  const access = useHostedSession(viewer, enabled);
  return enabled && access?.confirmed === true;
}

// Probe only the current account's installed actions. No prompt is needed to decide whether to offer this option.
export function useHostedSession(viewer: string | undefined, probe: boolean) {
  const transport = useContext(HostedTransport);
  const session = useSession();
  const owner = browserObservation(useQueryClient());
  const reader = useSyncExternalStore(owner.subscribe, owner.getSnapshot, owner.getServerSnapshot);
  const observation = reader.state === 'signed-in' ? reader.observation : null;
  const address = useLocation({ select: (location) => location.publicHref });
  const locale = getLocale();
  const visit = useReaderVisit(address, locale, getLocale);
  const credential = session.csrfToken;
  const accountId = observation?.subject;
  const eligible =
    !!accountId &&
    !!credential &&
    session.state === 'signed-in' &&
    session.subject === accountId &&
    (viewer === undefined || viewer === accountId);
  const current = () => eligible && owner.getSnapshot() === reader && visit.current();
  const send = async (command: HostedCommand, signal: AbortSignal): Promise<HostedResult> => {
    if (!accountId || !credential || signal.aborted || !current()) return { kind: 'unavailable' };
    if (transport) return transport(command, signal);
    return hostedRequest({
      data: { expectedReader: accountId, expectedCredential: credential, command },
      headers: { 'X-CSRF-Token': credential },
      signal,
    });
  };
  const available = async (signal: AbortSignal) => (await send({ kind: 'access' }, signal)).kind === 'available';
  const access = useQuery({
    queryKey: ['hosted-access', accountId, observation?.id],
    enabled: probe && eligible && visit.isCurrent(),
    queryFn: ({ signal }) => available(signal),
    gcTime: 0,
    refetchOnMount: false,
    staleTime: 0,
    retry: false,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
  });

  if (!eligible || !accountId || !observation || !visit.isCurrent() || !access.data) return null;
  const request = async (command: HostedCommand, signal: AbortSignal): Promise<HostedResult> => {
    const result = await send(command, signal);
    // A provider can outlive the session or grant. Preserve the receipt but retire the proposal.
    if (result.kind === 'receipt' && result.text && !(await available(signal).catch(() => false)))
      return { ...result, text: null };
    return result;
  };
  return {
    key: JSON.stringify([address, locale, observation.id]),
    session: { accountId, request, current },
    confirmed: access.isSuccess && access.fetchStatus === 'idle' && !access.isPlaceholderData,
  };
}

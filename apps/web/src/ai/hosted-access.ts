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
  const client = useQueryClient();
  const owner = browserObservation(client);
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
  const queryKey = ['hosted-access', accountId, observation?.id] as const;
  const access = useQuery({
    queryKey,
    enabled: probe && eligible && visit.isCurrent(),
    queryFn: ({ signal }) => available(signal),
    gcTime: 0,
    refetchOnMount: false,
    staleTime: 0,
    retry: false,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
  });

  if (!eligible || !accountId || !observation || !visit.isCurrent()) return null;
  const admitted = access.data === true && access.isSuccess && !access.isPlaceholderData;
  const stillAdmitted = () => {
    const cached = client.getQueryState<boolean>(queryKey);
    return cached?.status === 'success' && cached.data === true;
  };
  function withdraw(signal: AbortSignal) {
    if (signal.aborted || !current()) return;
    // A late admission probe must not restore the other offers on this page.
    void client.cancelQueries({ queryKey, exact: true });
    client.setQueryData(queryKey, false);
  }
  const request = async (command: HostedCommand, signal: AbortSignal): Promise<HostedResult> => {
    if (!stillAdmitted()) return { kind: 'unavailable' };
    const result = await send(command, signal).catch(
      (): HostedResult => ({ kind: command.kind === 'run' ? 'lost' : 'unavailable' }),
    );
    if (command.kind === 'access') {
      if (result.kind !== 'available') withdraw(signal);
      return stillAdmitted() ? result : { kind: 'unavailable' };
    }
    // Replays, withheld answers and unsettled payments can all outlive the grant.
    // Keep the original charge evidence even if the reader can no longer submit a request.
    if (command.kind === 'run' || result.kind === 'unavailable') {
      const check = AbortSignal.any([signal, AbortSignal.timeout(8_000)]);
      const allowed = stillAdmitted() && (await available(check).catch(() => false));
      if (!allowed) withdraw(signal);
      if (result.kind === 'receipt' && (!allowed || !stillAdmitted())) return { ...result, text: null };
    }
    return result;
  };
  return {
    key: JSON.stringify([address, locale, observation.id]),
    session: { accountId, request, current },
    admitted,
    confirmed: admitted && access.fetchStatus === 'idle',
  };
}

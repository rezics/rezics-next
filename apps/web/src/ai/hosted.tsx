import type { InferenceTask } from '@rezics/operations/inference';
import { NativeDisclosureSummary } from '@rezics/ui/native-disclosure';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useLocation } from '@tanstack/react-router';
import { createContext, useContext, useState, useSyncExternalStore, type ReactNode } from 'react';
import { m } from '../paraglide/messages.js';
import { getLocale } from '../paraglide/runtime.js';
import { browserObservation, useReaderVisit } from '../reader/lifetime/index';
import { useSession } from '../session/query';
import { useAIVisibility } from '../settings/ai-display';
import { hostedRequest, type HostedCommand, type HostedResult } from './hosted-actions';
import { HostedReview, HostedReviewActive, type HostedSession } from './hosted-review';

type HostedProps = { task: InferenceTask; accept: (text: string) => boolean };

// Wait for the choice window to settle before offering payment for a specific row.
export const HostedOffers = createContext(true);

export function HostedAction({ task, accept }: HostedProps) {
  if (!useContext(HostedOffers)) return null;
  return (
    <PlatformAgent>
      {(session) => <HostedReview key={task.ticket} {...session} task={task} accept={accept} />}
    </PlatformAgent>
  );
}

export function HostedOption({ children, label }: { children: ReactNode; label?: string | undefined }) {
  const shown = useAIVisibility('hosted');
  const [active, setActive] = useState(false);
  if (!shown && !active) return null;
  return (
    <HostedReviewActive value={setActive}>
      <HostedDisclosure label={label ?? m.ai_hosted_title()}>{children}</HostedDisclosure>
    </HostedReviewActive>
  );
}

function HostedDisclosure({ children, label }: { children: ReactNode; label: string }) {
  const [opened, setOpened] = useState(false);
  return (
    <details
      className="min-w-0 border-t text-sm"
      onToggle={(event) => {
        if (event.currentTarget.open) setOpened(true);
      }}
    >
      <NativeDisclosureSummary className="min-h-11 font-medium">{label}</NativeDisclosureSummary>
      {opened && children}
    </details>
  );
}

// A local preview can substitute the transport while using the same reader, gate and review lifecycle.
export const HostedTransport = createContext<HostedSession['request'] | null>(null);

type AgentProps = {
  label?: string;
  viewer?: string;
  children: (session: HostedSession) => ReactNode;
};

// Probe only the current account's installed actions. No prompt is needed to decide whether to offer this option.
export function PlatformAgent({ viewer, label, children }: AgentProps) {
  const transport = useContext(HostedTransport);
  const shown = useAIVisibility('hosted');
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
    enabled: shown && eligible && visit.isCurrent(),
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
  return (
    <HostedOption label={label} key={JSON.stringify([address, locale, observation.id])}>
      {children({ accountId, request, current })}
    </HostedOption>
  );
}

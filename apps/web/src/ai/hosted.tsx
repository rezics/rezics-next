import type { InferenceTask } from '@rezics/operations/inference';
import { NativeDisclosureSummary } from '@rezics/ui/native-disclosure';
import { createContext, useContext, useState, type ReactNode } from 'react';
import { m } from '../paraglide/messages.js';
import { useAIVisibility } from '../settings/ai-display';
import { useHostedSession } from './hosted-access';
import { HostedReview, HostedReviewActive, type HostedSession } from './hosted-review';

type HostedProps = { task: InferenceTask; accept: (text: string) => boolean; retired?: boolean };

// Wait for the choice window to settle before offering payment for a specific row.
export const HostedOffers = createContext(true);

export function HostedAction({ task, accept, retired = false }: HostedProps) {
  if (!useContext(HostedOffers)) return null;
  return (
    <PlatformAgent>
      {(session) => <HostedReview key={task.ticket} {...session} task={task} accept={accept} retired={retired} />}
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

type AgentProps = {
  label?: string;
  viewer?: string;
  children: (session: HostedSession) => ReactNode;
};

export function PlatformAgent({ viewer, label, children }: AgentProps) {
  const shown = useAIVisibility('hosted');
  const access = useHostedSession(viewer, shown);
  // An already submitted review stays mounted if another tab hides further offers.
  if (!access) return null;
  return (
    <HostedOption label={label} key={access.key}>
      {children(access.session)}
    </HostedOption>
  );
}

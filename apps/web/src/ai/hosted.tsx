import { inferencePrompt, type InferenceTask } from '@rezics/operations/inference';
import { NativeDisclosureSummary } from '@rezics/ui/native-disclosure';
import { Button } from '@rezics/ui/shadcn/button';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useLocation } from '@tanstack/react-router';
import { useState, useSyncExternalStore, type ReactNode } from 'react';
import { m } from '../paraglide/messages.js';
import { getLocale } from '../paraglide/runtime.js';
import { browserObservation, useReaderVisit } from '../reader/lifetime/index';
import { AccountActionDialog } from '../session/account-action-dialog';
import { useSession } from '../session/query';
import { useAIVisibility } from '../settings/ai-display';
import { hostedRequest, type HostedCommand } from './hosted-actions';
import { HostedPrompt, HostedReview, HostedReviewActive } from './hosted-review';

type HostedProps = { task: InferenceTask; accept: (text: string) => boolean };

export function HostedAction(props: HostedProps) {
  return (
    <HostedOption>
      <HostedReader {...props} />
    </HostedOption>
  );
}

export function HostedOption({ children }: { children: ReactNode }) {
  const shown = useAIVisibility('hosted');
  const [active, setActive] = useState(false);
  if (!shown && !active) return null;
  return (
    <HostedReviewActive value={setActive}>
      <HostedDisclosure>{children}</HostedDisclosure>
    </HostedReviewActive>
  );
}

function HostedDisclosure({ children }: { children: ReactNode }) {
  const [opened, setOpened] = useState(false);
  return (
    <details
      className="min-w-0 border-t text-sm"
      onToggle={(event) => {
        if (event.currentTarget.open) setOpened(true);
      }}
    >
      <NativeDisclosureSummary className="min-h-11 font-medium">{m.ai_hosted_title()}</NativeDisclosureSummary>
      {opened && children}
    </details>
  );
}

function HostedReader({ task, accept }: HostedProps) {
  const session = useSession();
  const owner = browserObservation(useQueryClient());
  const reader = useSyncExternalStore(owner.subscribe, owner.getSnapshot, owner.getServerSnapshot);
  const observation = reader.state === 'signed-in' ? reader.observation : null;
  const address = useLocation({ select: (location) => location.publicHref });
  const locale = getLocale();
  const visit = useReaderVisit(JSON.stringify([address, task.ticket]), locale, getLocale);
  const credential = session.csrfToken;
  const current = () => owner.getSnapshot() === reader && visit.current();
  const request = async (command: HostedCommand, signal: AbortSignal) => {
    if (!observation || !credential || !current()) return { kind: 'unavailable' } as const;
    return hostedRequest({
      data: { expectedReader: observation.subject, expectedCredential: credential, command },
      headers: { 'X-CSRF-Token': credential },
      signal,
    });
  };
  // Only cache admission. Never put a prompt, answer or command in query or mutation state.
  const access = useQuery({
    queryKey: ['hosted-access', observation?.subject, observation?.id],
    enabled: !!observation && !!credential && visit.isCurrent(),
    queryFn: async ({ signal }) => (await request({ kind: 'access' }, signal)).kind === 'available',
    gcTime: 0,
    staleTime: 0,
    retry: false,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
  });

  if (session.state === 'signed-out') {
    return (
      <div className="min-w-0 space-y-3 text-sm leading-relaxed wrap-anywhere">
        <HostedPrompt prompt={inferencePrompt(task)} />
        <p>{m.ai_hosted_quote_notice()}</p>
        <AccountActionDialog
          returnTo={address}
          action={{ label: m.ai_hosted_title(), target: m.ai_hosted_sign_in() }}
          trigger={
            <Button type="button" variant="outline" className="h-auto min-h-11 max-w-full py-2 whitespace-normal">
              {m.ai_hosted_quote()}
            </Button>
          }
        />
      </div>
    );
  }
  if (session.state === 'unknown' || (observation && credential && access.isPending))
    return <p role="status">{m.access_loading()}</p>;
  if (!observation || !credential || !visit.isCurrent() || !access.data)
    return (
      <p role="status" className="text-muted-foreground">
        {m.ai_hosted_unavailable()}
      </p>
    );

  return (
    <HostedReview
      key={JSON.stringify([address, locale, observation.id])}
      accountId={observation.subject}
      task={task}
      request={request}
      current={current}
      accept={accept}
    />
  );
}

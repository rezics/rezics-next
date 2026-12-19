import { useCallback, useEffect, useId, useRef, useState } from 'react';
import { ChevronDown } from 'lucide-react';
import { Button } from '@rezics/ui/shadcn/button';
import { m } from '../paraglide/messages.js';
import { forInboxViewer, type InboxViewer } from './inbox-viewer';

export type ConversationMuteOwner = Readonly<{
  viewer: InboxViewer;
  csrfToken: string;
  admission: object;
  isCurrent(noticeId: string, threadId: string): boolean;
}>;

type MuteTarget = { owner: ConversationMuteOwner; noticeId: string; threadId: string };

export function ConversationMute({
  owner,
  noticeId,
  threadId,
  expanded,
  onToggle,
}: MuteTarget & { expanded: boolean; onToggle: () => void }) {
  const id = useId();
  return (
    <div className={expanded ? 'w-full min-w-0 space-y-2' : 'min-w-0 max-w-full'}>
      <Button
        type="button"
        variant="ghost"
        size="sm"
        className="ui-control-sm min-h-11 px-1"
        aria-expanded={expanded}
        aria-controls={expanded ? id : undefined}
        onClick={onToggle}
      >
        {m.inbox_conversation_mute_options()}
        <ChevronDown aria-hidden="true" className={expanded ? 'rotate-180' : undefined} />
      </Button>
      {expanded ? (
        <div id={id}>
          <ConversationMuteControl key={threadId} owner={owner} noticeId={noticeId} threadId={threadId} />
        </div>
      ) : null}
    </div>
  );
}

type Choice = { kind: 'loading' } | { kind: 'current'; muted: boolean } | { kind: 'unavailable' };
type MuteVisit = { controller: AbortController; pending: boolean };

function muteStatus(choice: Choice, pending: boolean) {
  if (pending && choice.kind === 'current') return m.rwmutevisit_updating();
  if (pending || choice.kind === 'loading') return m.inbox_conversation_mute_loading();
  if (choice.kind === 'unavailable') return m.inbox_conversation_mute_unavailable();
  return choice.muted ? m.rwmutevisit_muted() : m.rwmutevisit_unmuted();
}

function ConversationMuteControl({ owner, noticeId, threadId }: MuteTarget) {
  const statusId = useId();
  const [choice, setChoice] = useState<Choice>({ kind: 'loading' });
  const [pending, setPending] = useState(false);
  const visit = useRef<MuteVisit | null>(null);
  const latest = useRef(owner);
  latest.current = owner;
  const { viewer, csrfToken, admission } = owner;

  const request = useCallback(
    async (current: MuteVisit, muted?: boolean) => {
      const { signal } = current.controller;
      const admitted = () =>
        !signal.aborted &&
        latest.current.viewer === viewer &&
        latest.current.csrfToken === csrfToken &&
        latest.current.admission === admission &&
        latest.current.isCurrent(noticeId, threadId);

      if (current.pending || !admitted()) return;
      current.pending = true;
      setPending(true);
      try {
        const { requestConversationMute } = await import('./conversation-mute-transport');
        if (!admitted()) return;
        const result = await forInboxViewer(
          viewer,
          () =>
            requestConversationMute({
              data: { viewerId: viewer.subject, threadId, ...(muted === undefined ? {} : { muted }) },
              headers: { 'X-CSRF-Token': csrfToken },
              signal,
            }),
          signal,
        );
        if (admitted()) setChoice(result);
      } catch {
        // Re-read before offering another write after an uncertain response.
        if (admitted()) setChoice({ kind: 'unavailable' });
      } finally {
        current.pending = false;
        if (admitted()) setPending(false);
      }
    },
    [admission, csrfToken, noticeId, threadId, viewer],
  );

  useEffect(() => {
    const current = { controller: new AbortController(), pending: false };
    visit.current = current;
    void request(current);
    return () => {
      current.controller.abort();
      visit.current = null;
    };
  }, [request]);

  return (
    <div className="min-w-0 space-y-2 text-sm">
      <p className="wrap-anywhere text-muted-foreground">{m.inbox_conversation_mute_help()}</p>
      <p id={statusId} role="status" aria-atomic="true" className="wrap-anywhere font-medium">
        {muteStatus(choice, pending)}
      </p>
      {choice.kind !== 'loading' ? (
        <Button
          type="button"
          variant="outline"
          className="ui-control"
          aria-describedby={statusId}
          aria-disabled={pending}
          onClick={() => {
            if (!pending && visit.current)
              void request(visit.current, choice.kind === 'current' ? !choice.muted : undefined);
          }}
        >
          {choice.kind === 'unavailable'
            ? m.inbox_retry()
            : choice.muted
              ? m.inbox_conversation_unmute()
              : m.inbox_conversation_mute()}
        </Button>
      ) : null}
    </div>
  );
}

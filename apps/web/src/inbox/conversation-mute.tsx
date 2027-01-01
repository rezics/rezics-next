import { useCallback, useEffect, useId, useRef, useState } from 'react';
import { ChevronDown } from 'lucide-react';
import { Button } from '@rezics/ui/shadcn/button';
import { m } from '../paraglide/messages.js';
import { DiscussionMuteActions, mutedDiscussionsHref, type MuteChoice } from '../threads/discussion-mute-actions';
import type { InboxNotice } from './inbox-decode';
import { inboxLinkVisit } from './inbox-return';
import { forInboxViewer, type InboxViewer } from './inbox-viewer';

export function mutableConversation(item: Pick<InboxNotice, 'kind' | 'target' | 'actions'>): string | null {
  if (item.kind === 'moderation_decision' || item.kind === 'geo_subscription' || item.target?.state !== 'available')
    return null;
  const open = item.actions?.open;
  if (open?.kind === 'thread' && open.threadId === item.target.threadId) return open.threadId;
  if (open?.kind === 'thread_post' && open.threadId === item.target.threadId && open.postId === item.target.postId)
    return open.threadId;
  return null;
}

export type ConversationMuteOwner = Readonly<{
  viewer: InboxViewer;
  csrfToken: string;
  admission: object;
  onOpen?: (href: string) => void;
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
    <div className="w-full min-w-0 space-y-2">
      <Button
        type="button"
        variant="ghost"
        size="sm"
        className="ui-control-sm min-h-11 w-full justify-between px-1"
        data-inbox-notice-mute=""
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

type MuteVisit = { controller: AbortController; pending: boolean; uncertain: boolean };

function ConversationMuteControl({ owner, noticeId, threadId }: MuteTarget) {
  const [choice, setChoice] = useState<MuteChoice>({ kind: 'checking' });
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
      if (muted !== undefined) current.uncertain = true;
      setChoice({ kind: muted !== undefined ? 'updating' : current.uncertain ? 'rechecking' : 'checking' });
      let next: MuteChoice = { kind: current.uncertain ? 'uncertain' : 'unavailable' };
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
        if (admitted() && result.kind === 'current') {
          current.uncertain = false;
          next = result;
        } else if (admitted() && muted !== undefined && result.kind === 'waiting') next = result;
      } catch {
        if (muted !== undefined) next = { kind: 'waiting' };
      } finally {
        current.pending = false;
        if (admitted()) setChoice(next);
      }
    },
    [admission, csrfToken, noticeId, threadId, viewer],
  );

  useEffect(() => {
    const current = { controller: new AbortController(), pending: false, uncertain: false };
    visit.current = current;
    void request(current);
    return () => {
      current.controller.abort();
      visit.current = null;
    };
  }, [request]);

  return (
    <div className="min-w-0 max-w-prose space-y-2 text-sm wrap-anywhere">
      <DiscussionMuteActions
        choice={choice}
        onSettingsClick={inboxLinkVisit(mutedDiscussionsHref(), owner.onOpen)}
        request={(muted) => {
          if (visit.current) void request(visit.current, muted);
        }}
      />
    </div>
  );
}

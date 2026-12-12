import { Button } from '@rezics/ui/shadcn/button';
import { useEffect, useRef, useState } from 'react';
import { m } from '../paraglide/messages.js';
import { changeAcceptedAnswer } from './accepted-answer-actions';
import type { LoadedThreadPage } from './thread-page';

type Selection = NonNullable<LoadedThreadPage['acceptedAnswerSelection']>;
type Answer = Selection['answer'];
type Owner = { threadId: string; viewerId: string; selection: Selection; csrfToken: string; scope: object };
type Phase = 'pending' | 'stale' | 'denied' | 'unavailable' | 'changed';
type Attempt = { owner: Owner; answer: Answer; phase: Phase };
type Confirmation = {
  scope: object;
  viewerId: string;
  selectionId: string;
  action: 'accepted' | 'replaced' | 'cleared';
};

// A concealed selection still exists even though the private read omits its reply identity.
function hasSelection(selection: Selection): boolean {
  return selection.answer !== null || selection.canClear === true;
}

function matchesChange(selection: Selection, answer: Answer): boolean {
  if (!answer) return !hasSelection(selection);
  return selection.answer?.postId === answer.postId && selection.answer.revisionId === answer.revisionId;
}

export function useAcceptedAnswerCommand(
  owner: Owner | undefined,
  isCurrent: () => boolean,
  refresh: () => Promise<Selection | undefined>,
) {
  const [feedback, setFeedback] = useState<Attempt>();
  const [confirmation, setConfirmation] = useState<Confirmation>();
  const attempt = useRef<Attempt>(undefined);
  const current = useRef(owner);
  const mounted = useRef(true);
  current.current = owner;
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  const visible = feedback?.owner === owner ? feedback : undefined;

  function owns(value: Owner) {
    return mounted.current && current.current === value && isCurrent();
  }

  function publish(value: Attempt) {
    attempt.current = value;
    setFeedback(value);
  }

  async function reload(value: Attempt, failure: Phase) {
    try {
      const selection = await refresh();
      if (
        failure === 'changed' &&
        mounted.current &&
        attempt.current === value &&
        (!current.current || current.current.scope === value.owner.scope) &&
        selection?.selectionId &&
        selection.selectionId !== value.owner.selection.selectionId &&
        matchesChange(selection, value.answer)
      ) {
        setConfirmation({
          scope: value.owner.scope,
          viewerId: value.owner.viewerId,
          selectionId: selection.selectionId,
          action: !value.answer ? 'cleared' : hasSelection(value.owner.selection) ? 'replaced' : 'accepted',
        });
      }
      if (!owns(value.owner)) return;
      attempt.current = undefined;
      setFeedback(undefined);
    } catch {
      if (owns(value.owner)) publish({ ...value, phase: failure });
    }
  }

  async function send(answer: Answer) {
    if (!owner || !owns(owner) || attempt.current?.owner === owner) return;
    setConfirmation(undefined);
    const pending: Attempt = { owner, answer, phase: 'pending' };
    publish(pending);
    let state: Phase;
    try {
      const result = await changeAcceptedAnswer({
        data: {
          threadId: owner.threadId,
          viewerId: owner.viewerId,
          expectedSelectionId: owner.selection.selectionId,
          answer,
          idempotencyKey: crypto.randomUUID(),
        },
        headers: { 'X-CSRF-Token': owner.csrfToken },
      });
      state = result.state;
    } catch {
      state = 'unavailable';
    }
    if (!owns(owner)) return;
    if (state === 'changed') await reload(pending, state);
    else publish({ ...pending, phase: state });
  }

  function refreshAfterFailure() {
    const failed = attempt.current;
    if (!failed || !owns(failed.owner) || failed.phase === 'pending') return;
    publish({ ...failed, phase: 'pending' });
    void reload(failed, failed.phase);
  }

  return {
    send,
    disabled: visible !== undefined,
    feedbackPost: visible?.answer?.postId,
    feedback: visible ? <AcceptedAnswerFeedback phase={visible.phase} retry={refreshAfterFailure} /> : null,
    confirmation:
      confirmation &&
      owner?.scope === confirmation.scope &&
      owner.viewerId === confirmation.viewerId &&
      owner.selection.selectionId === confirmation.selectionId
        ? {
            accepted: m.thread_answer_accepted,
            replaced: m.thread_answer_replaced,
            cleared: m.thread_answer_cleared,
          }[confirmation.action]()
        : undefined,
  };
}

function AcceptedAnswerFeedback({ phase, retry }: { phase: Phase; retry: () => void }) {
  if (phase === 'pending')
    return (
      <p role="status" className="text-sm text-muted-foreground">
        {m.thread_answer_pending()}
      </p>
    );
  const message = {
    stale: m.thread_answer_stale,
    denied: m.thread_answer_denied,
    unavailable: m.thread_answer_unavailable,
    changed: m.thread_answer_changed,
  }[phase];
  return (
    <div className="flex flex-wrap items-center gap-2">
      <p role="alert" className="text-sm text-muted-foreground">
        {message()}
      </p>
      <Button className="ui-control-sm" variant="outline" size="sm" onClick={retry}>
        {m.thread_answer_refresh()}
      </Button>
    </div>
  );
}

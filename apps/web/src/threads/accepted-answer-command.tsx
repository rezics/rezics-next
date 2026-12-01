import { Button } from '@rezics/ui/shadcn/button';
import { useEffect, useRef, useState } from 'react';
import { m } from '../paraglide/messages.js';
import { changeAcceptedAnswer } from './accepted-answer-actions';
import type { LoadedThreadPage } from './thread-page';

type Selection = NonNullable<LoadedThreadPage['acceptedAnswerSelection']>;
type Answer = Selection['answer'];
type Owner = { threadId: string; viewerId: string; selection: Selection; csrfToken: string };
type Phase = 'pending' | 'stale' | 'denied' | 'unavailable' | 'changed';
type Attempt = { owner: Owner; answer: Answer; phase: Phase };

export function useAcceptedAnswerCommand(
  owner: Owner | undefined,
  isCurrent: () => boolean,
  refresh: () => Promise<unknown>,
) {
  const [feedback, setFeedback] = useState<Attempt>();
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
      await refresh();
      if (!owns(value.owner)) return;
      attempt.current = undefined;
      setFeedback(undefined);
    } catch {
      if (owns(value.owner)) publish({ ...value, phase: failure });
    }
  }

  async function send(answer: Answer) {
    if (!owner || !owns(owner) || attempt.current?.owner === owner) return;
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
      <Button variant="outline" size="sm" onClick={retry}>
        {m.thread_answer_refresh()}
      </Button>
    </div>
  );
}

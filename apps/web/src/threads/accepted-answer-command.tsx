import { useVisibleRead } from '@rezics/ui/hooks/use-visible-read';
import { usePageResultFocus } from '@rezics/ui/hooks/use-page-result-focus';
import { Button } from '@rezics/ui/shadcn/button';
import { useEffect, useLayoutEffect, useRef, useState, type FocusEvent, type Ref } from 'react';
import { m } from '../paraglide/messages.js';
import { changeAcceptedAnswer } from './accepted-answer-actions';
import type { LoadedThreadPage } from './thread-page';

type Selection = NonNullable<LoadedThreadPage['acceptedAnswerSelection']>;
type Answer = Selection['answer'];
type Owner = { threadId: string; viewerId: string; selection: Selection; csrfToken: string; scope: object };
type Phase = 'pending' | 'stale' | 'denied' | 'unavailable' | 'changed';
type Attempt = { owner: Owner; answer: Answer; phase: Phase; observe?: 'stale' | 'changed' | 'unavailable' };
type Confirmation = {
  scope: object;
  viewerId: string;
  selectionId: Selection['selectionId'];
  action: 'accepted' | 'replaced' | 'cleared' | 'stale' | 'unconfirmed';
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
  visit: object,
  isCurrent: () => boolean,
  refresh: () => Promise<Selection | undefined>,
) {
  const [feedback, setFeedback] = useState<Attempt>();
  const [confirmation, setConfirmation] = useState<Confirmation>();
  const attempt = useRef<Attempt>(undefined);
  const current = useRef(owner);
  // Refresh can temporarily suspend action advice in the same reading visit.
  const focus = usePageResultFocus(visit);
  const linkFocus = usePageResultFocus(visit);
  const cardRef = useRef<HTMLElement>(null);
  const confirmationRef = useRef<HTMLParagraphElement>(null);
  const retryRef = useRef<HTMLButtonElement>(null);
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
        mounted.current &&
        attempt.current === value &&
        selection &&
        (!current.current || current.current.scope === value.owner.scope)
      ) {
        // A newer selection alone cannot prove who chose it or settle a lost response.
        let action: Confirmation['action'] | undefined;
        if (failure === 'stale') action = 'stale';
        if (failure === 'unavailable') action = 'unconfirmed';
        if (
          failure === 'changed' &&
          selection.selectionId &&
          selection.selectionId !== value.owner.selection.selectionId &&
          matchesChange(selection, value.answer)
        ) {
          action = !value.answer ? 'cleared' : hasSelection(value.owner.selection) ? 'replaced' : 'accepted';
        }
        if (action) {
          setConfirmation({
            scope: value.owner.scope,
            viewerId: value.owner.viewerId,
            selectionId: selection.selectionId,
            action,
          });
        }
      }
      if (!owns(value.owner)) return;
      attempt.current = undefined;
      setFeedback(undefined);
    } catch {
      if (owns(value.owner) && attempt.current === value)
        publish({ owner: value.owner, answer: value.answer, phase: failure });
    }
  }

  useVisibleRead(visible, visible?.observe ? 0 : null, () => {
    if (visible?.observe && attempt.current === visible && owns(visible.owner)) void reload(visible, visible.observe);
  });

  async function send(answer: Answer, source?: HTMLButtonElement) {
    if (!owner || !owns(owner) || attempt.current?.owner === owner) return;
    if (source) focus.capture(source);
    setConfirmation(undefined);
    const pending: Attempt = { owner, answer, phase: 'pending' };
    publish(pending);
    let state: Phase;
    let lost = false;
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
      lost = result.responseLost === true;
    } catch {
      state = 'unavailable';
      lost = true;
    }
    if (!owns(owner)) return;
    if (state === 'changed' || state === 'stale' || (state === 'unavailable' && lost))
      publish({ ...pending, observe: state });
    else publish({ ...pending, phase: state });
  }

  function refreshAfterFailure(source?: HTMLButtonElement) {
    const failed = attempt.current;
    if (!failed || !owns(failed.owner) || failed.phase === 'pending') return;
    if (source) focus.capture(source);
    const checking: Attempt = { owner: failed.owner, answer: failed.answer, phase: 'pending' };
    publish(checking);
    void reload(checking, failed.phase);
  }

  const report =
    confirmation &&
    owner?.scope === confirmation.scope &&
    owner.viewerId === confirmation.viewerId &&
    owner.selection.selectionId === confirmation.selectionId
      ? {
          accepted: m.thread_answer_accepted,
          replaced: m.thread_answer_replaced,
          cleared: m.thread_answer_cleared,
          stale: m.thread_answer_stale,
          unconfirmed: m.thread_answer_unavailable,
        }[confirmation.action]()
      : undefined;
  useLayoutEffect(() => {
    if (report) {
      focus.settle(confirmationRef.current);
      linkFocus.settle(
        cardRef.current?.querySelector<HTMLElement>(':scope > details > summary') ?? confirmationRef.current,
      );
    } else if (visible && visible.phase !== 'pending') focus.settle(retryRef.current);
  }, [report, visible]);

  return {
    // Reading a replacement page retires the entire card, including the focused disclosure.
    card: {
      ref: cardRef,
      onFocus(event: FocusEvent<HTMLElement>) {
        if (
          visible?.phase === 'pending' &&
          event.target.closest('details')?.parentElement === event.currentTarget &&
          event.target.matches(':focus-visible')
        )
          linkFocus.capture(event.target);
      },
    },
    send,
    disabled: visible !== undefined,
    feedbackPost: visible?.answer?.postId,
    feedback: visible ? (
      <AcceptedAnswerFeedback phase={visible.phase} retry={refreshAfterFailure} retryRef={retryRef} />
    ) : null,
    confirmation: report,
    confirmationRef,
  };
}

function AcceptedAnswerFeedback({
  phase,
  retry,
  retryRef,
}: {
  phase: Phase;
  retry: (source?: HTMLButtonElement) => void;
  retryRef: Ref<HTMLButtonElement>;
}) {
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
      <Button
        ref={retryRef}
        className="ui-control-sm"
        variant="outline"
        size="sm"
        onClick={(event) => retry(event.detail === 0 ? event.currentTarget : undefined)}
      >
        {m.thread_answer_refresh()}
      </Button>
    </div>
  );
}

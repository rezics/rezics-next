import { useEffect, useLayoutEffect, useReducer, useRef, useState, type MouseEvent } from 'react';
import { Button } from '@rezics/ui/shadcn/button';
import { Textarea } from '@rezics/ui/shadcn/textarea';
import { m } from '../../paraglide/messages.js';
import { csrfHeaders } from '../../session/browser-state';
import { AuthoringDepartureBoundary, useAuthoringDeparture } from '../../threads/authoring-departure';
import { useSession } from '../../session/query';
import { actionOnAppeal, type AppealResolutionResult } from '../actions';
import { appealNavigationContext } from '../appeals-read-model';
import { appealResolutionObservation, createAppealResolutionIntent, type ResolutionCommand } from './intent';
import { moderationControl } from '../presentation';

export type { ResolutionCommand } from './intent';
export type ResolveAppeal = (input: ResolutionCommand) => Promise<AppealResolutionResult>;
export type RejectedResolution = Pick<ResolutionCommand, 'statement' | 'outcome'>;
export type AppealConflictProps = {
  previousAttempt?: RejectedResolution;
  onConflict?: (attempt: RejectedResolution, keyboard: boolean) => void;
};
type Resolution = { outcome: 'upheld' | 'reversed'; statement: string };

const resolveAppeal: ResolveAppeal = (data) => actionOnAppeal({ data, headers: csrfHeaders() });

/**
 * One mounted form owns its private statement and intent. Submission freezes the trimmed payload and UUID synchronously.
 * A lost response permits only explicit exact retry; definitive refusals require a fresh authorized page read.
 * Viewer/session, appeal or admission retirement discards private presentation and fences late settlement.
 * Confirmation survives unrelated parent refreshes; this form never refreshes or automatically resumes a command.
 * The queue waits for pending or uncertain intent to settle before refreshing its native generation.
 * Unknown-session injected fixtures remain usable without granting the default action browser admission.
 */
type AppealResolutionProps = AppealConflictProps & {
  appealId: string;
  mayResolve: boolean;
  nativeSession?: string;
  resolution?: Resolution | null;
  onResolve?: ResolveAppeal;
  isCurrent?: () => boolean;
  onUnresolvedChange?: (unresolved: boolean) => void;
  onReceiptChange?: (confirmed: boolean) => void;
  onDraftChange?: (dirty: boolean) => void;
};

export function AppealResolution(props: AppealResolutionProps) {
  return (
    <AuthoringDepartureBoundary sessionBound={false}>
      <ResolutionForm {...props} />
    </AuthoringDepartureBoundary>
  );
}

function ResolutionForm({
  appealId,
  mayResolve,
  resolution,
  nativeSession,
  onResolve = resolveAppeal,
  isCurrent,
  onUnresolvedChange,
  onDraftChange,
  onReceiptChange,
  previousAttempt,
  onConflict,
}: AppealResolutionProps) {
  const [intent] = useState(() => createAppealResolutionIntent(appealId, nativeSession));
  const [, redraw] = useReducer((version: number) => version + 1, 0);
  const mounted = useRef(true);
  const session = useSession();
  const viewer =
    session.state === 'unknown'
      ? null
      : JSON.stringify([session.state, session.subject, session.csrfToken, nativeSession]);
  const admitted =
    (mayResolve || intent.unresolved || intent.phase === 'settled') &&
    ((session.state === 'signed-in' && Boolean(session.subject) && Boolean(session.csrfToken)) ||
      (session.state === 'unknown' && onResolve !== resolveAppeal));
  const focusAttempt = useRef(0);
  const keyboardActivation = useRef<HTMLElement | null>(null);
  const attemptFocusTarget = useRef<HTMLHeadingElement>(null);
  const resultFocusTarget = useRef<HTMLParagraphElement | null>(null);
  const pendingFocus = useRef<{
    attempt: number;
    command: NonNullable<typeof intent.command>;
    source: HTMLElement;
    appealId: string;
    viewer: string | null;
    cleanup: () => void;
  } | null>(null);
  const focusScope = useRef({ appealId, viewer, admitted });

  function cancelFocusHandoff() {
    const pending = pendingFocus.current;
    pendingFocus.current = null;
    pending?.cleanup();
  }

  function startFocusHandoff(attempt: number, command: NonNullable<typeof intent.command>, source: HTMLElement) {
    const cancel = () => cancelFocusHandoff();
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Tab') cancel();
    };
    const onFocusIn = (event: FocusEvent) => {
      if (event.target !== source && event.target !== document.body) cancel();
    };
    const cleanup = () => {
      document.removeEventListener('pointerdown', cancel, true);
      document.removeEventListener('keydown', onKeyDown, true);
      document.removeEventListener('focusin', onFocusIn, true);
    };
    pendingFocus.current = { attempt, command, source, appealId, viewer, cleanup };
    document.addEventListener('pointerdown', cancel, true);
    document.addEventListener('keydown', onKeyDown, true);
    document.addEventListener('focusin', onFocusIn, true);
  }

  if (
    focusScope.current.appealId !== appealId ||
    focusScope.current.viewer !== viewer ||
    focusScope.current.admitted !== admitted
  ) {
    keyboardActivation.current = null;
    cancelFocusHandoff();
    focusScope.current = { appealId, viewer, admitted };
  }
  intent.synchronize(appealId, viewer, admitted);
  const draft = useRef(mayResolve && !resolution ? previousAttempt?.statement : undefined);
  if (draft.current && intent.edit(draft.current)) draft.current = undefined;
  // The page owner connects after the first empty render. Private state requires its current admission;
  // callbacks below also check it before accepting the first input or command.
  if ((intent.statement !== '' || intent.phase !== 'draft') && isCurrent?.() === false) {
    keyboardActivation.current = null;
    cancelFocusHandoff();
    intent.retire();
  }
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      keyboardActivation.current = null;
      cancelFocusHandoff();
      // StrictMode can reconnect this owner synchronously; a final unmount discards its private memory.
      queueMicrotask(() => {
        if (!mounted.current) intent.retire();
      });
    };
  }, [intent]);
  const statement = intent.statement;
  const pending = intent.phase === 'pending';
  const uncertain = intent.phase === 'uncertain';
  const command = intent.command;
  const response = intent.result;
  const result = appealResolutionObservation(intent.phase, response, resolution);
  const confirmed = response?.state === 'resolved';
  // Keep the review badge in sync through settlement and retirement without sharing private receipt text.
  useLayoutEffect(() => {
    onReceiptChange?.(confirmed);
  }, [confirmed, onReceiptChange]);
  const count = Array.from(statement.trim()).length;
  function discardDraft() {
    if (current() && intent.edit('')) {
      onDraftChange?.(false);
      redraw();
    }
  }
  const departure = useAuthoringDeparture(
    () => mounted.current && isCurrent?.() !== false && !result && intent.needsDecision,
    () => intent.unresolved,
    JSON.stringify([appealId, statement, intent.phase]),
    onDraftChange ? discardDraft : undefined,
    () => {
      intent.retire();
      redraw();
    },
    undefined,
    {
      title: m.moderation_resolution_leave_title(),
      unsaved: m.moderation_resolution_leave_unsaved(),
      pending: m.moderation_resolution_leave_pending(),
    },
    // Embedded drafts inherit the enclosing report's full navigation context.
    onDraftChange ? undefined : appealNavigationContext,
  );
  const action =
    command?.outcome === 'uphold' ? m.moderation_appeal_uphold_action() : m.moderation_appeal_reverse_action();
  const message = uncertain
    ? m.moderation_appeal_intent_uncertain()
    : response?.state === 'forbidden'
      ? m.moderation_appeal_intent_forbidden_recovery()
      : response?.state === 'conflict'
        ? m.moderation_appeal_intent_conflict_recovery()
        : '';

  // A long draft can put the submit buttons a screen below the replacement heading.
  // Orient once as the form disappears, never on a late reply or an unrelated rerender.
  useLayoutEffect(() => {
    if (command) (attemptFocusTarget.current ?? resultFocusTarget.current)?.scrollIntoView({ block: 'nearest' });
  }, [command]);

  useLayoutEffect(() => {
    // A retry can fail before React paints its pending state, leaving the same phase and command.
    const handoff = pendingFocus.current;
    if (!handoff || (intent.phase !== 'uncertain' && intent.phase !== 'settled')) return;
    if (
      handoff.attempt !== focusAttempt.current ||
      handoff.command !== intent.command ||
      handoff.appealId !== appealId ||
      handoff.viewer !== viewer ||
      !admitted ||
      !current()
    ) {
      cancelFocusHandoff();
      return;
    }
    cancelFocusHandoff();
    (resultFocusTarget.current ?? attemptFocusTarget.current)?.focus();
  });

  function current() {
    if (!mounted.current) return false;
    // A page can retire between render and an input, submit or transport callback.
    if (isCurrent?.() === false) {
      keyboardActivation.current = null;
      cancelFocusHandoff();
      if (intent.retire()) redraw();
      return false;
    }
    if (intent.phase === 'retired') cancelFocusHandoff();
    return intent.phase !== 'retired';
  }

  async function resolve(event: MouseEvent<HTMLButtonElement>, outcome?: ResolutionCommand['outcome']) {
    const keyboard = event.detail === 0 && keyboardActivation.current === event.currentTarget;
    keyboardActivation.current = null;
    cancelFocusHandoff();
    if (!current() || !admitted || result) return;
    const attempt = ++focusAttempt.current;
    // Capture credentials and transport once. A later render or read must never
    // provide a replacement sender for an uncertain command.
    const command = outcome === undefined ? intent.retry() : intent.begin(outcome, captureSender());
    if (!command) return;
    if (keyboard) startFocusHandoff(attempt, command, event.currentTarget);
    // Notify synchronously: a second click must not unmount this command before React renders.
    onUnresolvedChange?.(intent.unresolved);
    redraw();
    try {
      if (!current()) return;
      const response = await intent.send(command);
      if (current()) {
        intent.settle(response);
        // A validated receipt acknowledges this frozen statement without waiting for any parent read.
        if (response.state === 'resolved') departure.release();
      }
    } catch {
      if (current()) intent.uncertain();
    } finally {
      if (current()) {
        onUnresolvedChange?.(intent.unresolved);
        if (intent.result?.state === 'conflict' && onConflict) {
          const focus = pendingFocus.current?.command === command;
          cancelFocusHandoff();
          onConflict({ statement: command.statement, outcome: command.outcome }, focus);
        }
        redraw();
      }
    }
  }

  function captureSender(): ResolveAppeal {
    if (onResolve !== resolveAppeal) return onResolve;
    const headers = new Headers(csrfHeaders());
    return (data) => actionOnAppeal({ data, headers });
  }

  if (intent.phase === 'retired') return <p role="alert">{m.moderation_appeal_intent_retired()}</p>;

  if (result)
    return (
      <p
        ref={resultFocusTarget}
        role="status"
        tabIndex={-1}
        className="scroll-mt-24 space-y-2 font-medium focus-visible:rounded-sm focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
      >
        {result.outcome === 'upheld' ? m.moderation_appeal_upheld() : m.moderation_appeal_reversed()}
        <span className="block whitespace-pre-wrap wrap-anywhere font-normal">{result.statement}</span>
      </p>
    );

  return (
    <div
      className="space-y-3"
      onKeyDownCapture={(event) => {
        if (event.key === 'Tab') {
          keyboardActivation.current = null;
          cancelFocusHandoff();
        } else if (
          (event.key === 'Enter' || event.key === ' ') &&
          event.target instanceof HTMLElement &&
          event.target.hasAttribute('data-resolution-action')
        ) {
          keyboardActivation.current = event.target;
        }
      }}
      onBlurCapture={(event) => {
        if (event.target === keyboardActivation.current) keyboardActivation.current = null;
      }}
      onPointerDownCapture={() => {
        keyboardActivation.current = null;
        cancelFocusHandoff();
      }}
    >
      {command ? (
        <>
          <div role={pending ? 'status' : 'alert'} className="space-y-1 wrap-anywhere">
            <h4
              ref={attemptFocusTarget}
              tabIndex={-1}
              className="scroll-mt-24 text-lg font-semibold focus-visible:rounded-sm focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
            >
              {m.moderation_appeal_intent_choice({ action })}
              {uncertain ? <span className="block">{m.moderation_appeal_intent_unconfirmed()}</span> : null}
            </h4>
            <p>{pending ? m.moderation_queue_pending() : message}</p>
          </div>
          {uncertain && admitted ? (
            <Button
              className={moderationControl}
              type="button"
              data-resolution-action="retry"
              onClick={(event) => void resolve(event)}
            >
              {m.moderation_appeal_intent_retry({ action })}
            </Button>
          ) : null}
          <dl className="space-y-1 border-s-2 ps-3">
            <dt className="text-sm text-muted-foreground">{m.moderation_statement_label()}</dt>
            <dd className="whitespace-pre-wrap wrap-anywhere">{command.statement}</dd>
          </dl>
        </>
      ) : mayResolve ? (
        <form className="space-y-3" onSubmit={(event) => event.preventDefault()}>
          <label className="block space-y-1">
            <span>{m.moderation_statement_label()}</span>
            <Textarea
              name="statement"
              required
              rows={4}
              value={statement}
              disabled={!admitted}
              aria-invalid={count > 2000}
              onChange={(event) => {
                if (current() && admitted && intent.edit(event.target.value)) {
                  onDraftChange?.(intent.needsDecision);
                  redraw();
                }
              }}
            />
          </label>
          <p className="text-sm text-muted-foreground">{m.decision_appeal_count({ count })}</p>
          {onDraftChange && intent.needsDecision ? (
            <Button
              type="button"
              variant="outline"
              className={moderationControl}
              onClick={() => departure.requestDiscard(discardDraft)}
            >
              {m.authored_discard()}
            </Button>
          ) : null}
          <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap">
            <Button
              className={moderationControl}
              type="button"
              disabled={!admitted || count < 1 || count > 2000}
              data-resolution-action="uphold"
              onClick={(event) => void resolve(event, 'uphold')}
            >
              {m.moderation_appeal_uphold_action()}
            </Button>
            <Button
              className={moderationControl}
              type="button"
              variant="outline"
              disabled={!admitted || count < 1 || count > 2000}
              data-resolution-action="reverse"
              onClick={(event) => void resolve(event, 'reverse')}
            >
              {m.moderation_appeal_reverse_action()}
            </Button>
          </div>
        </form>
      ) : (
        <p className="text-sm text-muted-foreground">{m.moderation_appeal_other_moderator()}</p>
      )}
    </div>
  );
}

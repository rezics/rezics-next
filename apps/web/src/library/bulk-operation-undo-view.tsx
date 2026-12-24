import { useLoadingFeedback } from '@rezics/ui/loading-feedback';
import { useEffect, useId, useRef, useReducer } from 'react';
import { EmptyState } from '@rezics/ui/empty-state';
import { Button } from '@rezics/ui/shadcn/button';
import { m } from '../paraglide/messages.js';
import { PageHeading } from '../shell/page-heading';
import {
  OperationDates,
  OperationReturn,
  OperationTime,
  operationAction,
  operationLayout,
} from './bulk-operation-presentation';
import { OperationSummary } from './bulk-operation-recovery-summary';
import { EntryRestoreFeedback, EntryUndoForm } from './entry-undo';
import { undoOperand, type UndoAttempt, type UndoState } from './bulk-operation-undo';

type Props = {
  href: string;
  authorized: boolean;
  state?: UndoState | undefined;
  busy: boolean;
  writeAvailable: boolean;
  csrfToken?: string | null;
  attempts: ReadonlyMap<string, UndoAttempt>;
  locale: string;
  onRead: () => void;
  onMore: () => void;
  onPrevious: () => void;
  onFirst: () => void;
  onRetryRead: () => void;
  onRestore: (ordinal: string, retry?: boolean) => void;
};

export function BulkOperationUndoView({
  href,
  authorized,
  state,
  busy,
  writeAvailable,
  csrfToken,
  attempts,
  locale,
  onRead,
  onMore,
  onPrevious,
  onFirst,
  onRetryRead,
  onRestore,
}: Props) {
  const showAttempts = authorized && state?.read !== 'forbidden';
  const readable = showAttempts && state?.read !== 'expired';
  const operation = readable ? state?.operation : undefined;
  const awaitingRestore =
    showAttempts && writeAvailable && (busy || [...attempts.values()].some((attempt) => attempt.status !== 'finished'));
  const visibleOutcomes = operation?.action === 'remove_from_library' && state?.page ? state.page.outcomes : [];
  const unconfirmed = showAttempts ? [...attempts].find(([, attempt]) => attempt.status === 'uncertain') : undefined;
  const [, refreshDeadlines] = useReducer((value) => value + 1, 0);
  const now = Date.now();
  const deadline = Math.min(
    ...visibleOutcomes.map((row) => Date.parse(row.deletion?.restoreUntil ?? '')).filter((end) => end > now),
  );
  useEffect(() => {
    if (!Number.isFinite(deadline)) return;
    const timeout = setTimeout(refreshDeadlines, Math.min(2_147_483_647, Math.max(1, deadline - Date.now())));
    return () => clearTimeout(timeout);
  }, [deadline, now]);
  const reading = state?.read === 'loading';
  useLoadingFeedback(reading);
  const visibleOrdinals = new Set(visibleOutcomes.map((outcome) => outcome.ordinal));
  const detachedAttempts = showAttempts ? [...attempts].filter(([ordinal]) => !visibleOrdinals.has(ordinal)) : [];
  const idPrefix = useId().replace(/:/g, '');
  const windowHeadingId = `${idPrefix}-window`;
  const effectsHeadingId = `${idPrefix}-effects`;
  const windowHeading = useRef<HTMLHeadingElement | null>(null);
  const outcomeTargets = useRef(new Map<string, HTMLLIElement>());
  const attemptTargets = useRef(new Map<string, HTMLElement>());
  const focusIntent = useRef<FocusIntent | undefined>(undefined);
  const restoreFailureOrdinal = useRef<string | undefined>(undefined);

  const outcomeTargetId = (ordinal: string) => `${idPrefix}-outcome-${stableToken(ordinal)}`;
  const outcomeLabelId = (ordinal: string) => `${idPrefix}-outcome-label-${stableToken(ordinal)}`;
  const attemptTargetId = (ordinal: string) => `${idPrefix}-attempt-${stableToken(ordinal)}`;

  function captureOrigin(fallback: HTMLElement) {
    const active = document.activeElement;
    return active instanceof HTMLElement && active !== document.body && fallback.contains(active) ? active : fallback;
  }

  function beginWindowAction(callback: () => void, origin: HTMLElement) {
    const element = captureOrigin(origin);
    restoreFailureOrdinal.current = undefined;
    focusIntent.current = { kind: 'window', origin: element, owner: element };
    callback();
  }

  function beginRestore(ordinal: string, callback: () => void, origin: HTMLElement) {
    const element = captureOrigin(origin);
    restoreFailureOrdinal.current = ordinal;
    focusIntent.current = { kind: 'restore', ordinal, origin: element, owner: element };
    callback();
  }

  useEffect(() => {
    function trackFocus(event: FocusEvent) {
      const intent = focusIntent.current;
      const target = event.target;
      if (!intent || !(target instanceof HTMLElement) || target === document.body) return;
      if (intent.origin === target || intent.owner === target) return;
      focusIntent.current = undefined;
    }

    document.addEventListener('focusin', trackFocus);
    return () => document.removeEventListener('focusin', trackFocus);
  }, []);

  useEffect(() => {
    const intent = focusIntent.current;
    if (!intent) return;

    if (intent.kind === 'window') {
      if (!state) return;
      const stage =
        state.read === 'loading'
          ? 'window:loading'
          : `window:${state.read}:${state.operation?.id ?? ''}:${state.cursor ?? ''}`;
      if (intent.stage !== stage) {
        const target = windowHeading.current;
        if (!target) return;
        intent.stage = stage;
        intent.owner = target;
        target.focus({ preventScroll: true });
      }
      if (state.read !== 'loading') focusIntent.current = undefined;
      return;
    }

    const attempt = attempts.get(intent.ordinal);
    if (state?.preparing === intent.ordinal) {
      if (intent.stage !== 'preparing') {
        const target = outcomeTargets.current.get(intent.ordinal);
        if (!target) return;
        intent.stage = 'preparing';
        intent.owner = target;
        target.focus({ preventScroll: true });
      }
      return;
    }

    if (attempt) {
      const stage = `attempt:${attempt.status}:${attempt.result ? 'result' : ''}`;
      if (intent.stage !== stage) {
        const target = attemptTargets.current.get(intent.ordinal) ?? outcomeTargets.current.get(intent.ordinal);
        if (!target) return;
        intent.stage = stage;
        intent.owner = target;
        target.focus({ preventScroll: true });
      }
      if (attempt.status !== 'sending') focusIntent.current = undefined;
      return;
    }

    if (intent.stage === 'preparing') {
      const stage = `outcome:${state?.failure ?? 'settled'}`;
      if (intent.stage !== stage) {
        const target = outcomeTargets.current.get(intent.ordinal);
        if (!target) return;
        intent.stage = stage;
        intent.owner = target;
        target.focus({ preventScroll: true });
      }
      focusIntent.current = undefined;
    }
  });

  function renderAttempt(ordinal: string, attempt: UndoAttempt) {
    const headingId = attemptTargetId(ordinal);
    return (
      <section
        key={ordinal}
        className="min-w-0 max-w-full space-y-2 border-l-2 border-foreground pl-3 text-sm [overflow-wrap:anywhere]"
        aria-labelledby={headingId}
      >
        <h3
          id={headingId}
          ref={(node) => {
            if (node) attemptTargets.current.set(ordinal, node);
            else attemptTargets.current.delete(ordinal);
          }}
          tabIndex={-1}
          className="scroll-mt-24 scroll-mb-40 text-sm font-semibold [overflow-wrap:anywhere]"
        >
          {m.library_bulk_undo_restore_attempts()} · <code className="break-all">{ordinal}</code> ·{' '}
          <code className="break-all">{attempt.command.subjectId}</code>
        </h3>
        {attempt.status === 'sending' ? (
          <p role="status">{m.library_bulk_undo_sending()}</p>
        ) : attempt.status === 'uncertain' ? (
          <>
            <p role="status">
              {writeAvailable ? m.library_bulk_undo_uncertain() : m.rwshelfoperation_restore_unknown()}
            </p>
            {writeAvailable ? (
              <EntryUndoForm
                undo={attempt.command}
                retry
                locale={locale}
                returnTo={href}
                csrfToken={attempt.headers.get('x-csrf-token')}
                disabled={busy || reading}
                onSubmit={(event) => {
                  event.preventDefault();
                  beginRestore(ordinal, () => onRestore(ordinal, true), event.currentTarget);
                }}
              />
            ) : null}
          </>
        ) : null}
        {attempt.result?.ok && (
          <p role="status" className="font-semibold">
            {m.library_bulk_undo_restored()}
          </p>
        )}
        {attempt.status === 'finished' &&
          attempt.result &&
          (!attempt.result.ok || attempt.result.entry.subject || attempt.result.entry.stateLabel) && (
            <EntryRestoreFeedback restore={attempt.result} locale={locale} />
          )}
      </section>
    );
  }

  return (
    <main className={operationLayout}>
      <header className="space-y-2">
        {!awaitingRestore ? (
          <div className="flex flex-wrap items-center gap-x-5">
            {operation ? <OperationReturn id={operation.id} /> : null}
            <OperationReturn />
          </div>
        ) : null}
        <PageHeading>{m.library_bulk_undo_title()}</PageHeading>
        {operation?.action === 'remove_from_library' && writeAvailable ? (
          <p className="max-w-prose">{m.library_bulk_undo_intro()}</p>
        ) : null}
      </header>
      {operation ? (
        <div className="space-y-3 border-y py-4">
          <OperationSummary operation={operation} canLeave={!awaitingRestore} />
          {operation.action === 'remove_from_library' ? (
            <div className="flex flex-wrap items-baseline gap-x-4 gap-y-1">
              <h2 className="font-semibold">{m.library_bulk_recovery_progress()}</h2>
              <dl className="flex flex-wrap gap-x-4 gap-y-1 text-sm">
                <div className="flex gap-2">
                  <dt>{m.library_bulk_recovery_target_count()}</dt>
                  <dd className="font-semibold tabular-nums">{operation.counts.targets}</dd>
                </div>
                <div className="flex gap-2">
                  <dt>{m.library_bulk_recovery_count_success()}</dt>
                  <dd className="font-semibold tabular-nums">{operation.counts.applied}</dd>
                </div>
              </dl>
            </div>
          ) : null}
          <OperationDates operation={operation} />
        </div>
      ) : null}
      {unconfirmed ? (
        <div className="flex min-w-0 flex-wrap items-center gap-2">
          <Button
            type="button"
            variant="outline"
            className={operationAction}
            aria-controls={attemptTargetId(unconfirmed[0])}
            aria-describedby={`${idPrefix}-unconfirmed-subject`}
            onClick={() => attemptTargets.current.get(unconfirmed[0])?.focus()}
          >
            {m.rwshelfoperation_restore_jump({ ordinal: unconfirmed[0] })}
          </Button>
          <code id={`${idPrefix}-unconfirmed-subject`} className="min-w-0 text-sm">
            {unconfirmed[1].command.subjectId}
          </code>
        </div>
      ) : null}
      <p role="status" className="empty:hidden">
        {!authorized
          ? m.bulk_operation_forbidden()
          : !state
            ? m.bulk_operation_recover_needed()
            : state.read === 'loading'
              ? m.bulk_operation_loading()
              : state.read === 'ready'
                ? ''
                : readMessage(state.read)}
      </p>
      <section
        aria-busy={reading}
        className="min-w-0 max-w-full space-y-3 [overflow-wrap:anywhere]"
        aria-labelledby={windowHeadingId}
      >
        <h2
          id={windowHeadingId}
          ref={windowHeading}
          tabIndex={-1}
          className={
            operation ? 'scroll-mt-24 text-xl font-semibold tracking-tight [overflow-wrap:anywhere]' : 'sr-only'
          }
        >
          {m.bulk_operation_results()}
        </h2>
        {readable ? (
          <nav className="flex min-w-0 flex-wrap gap-2" aria-label={m.bulk_operation_results()}>
            <Button
              className="ui-control-sm shrink"
              type="button"
              variant="outline"
              size="sm"
              disabled={!authorized || state?.read === 'loading' || busy}
              onClick={(event) => beginWindowAction(onRead, event.currentTarget)}
            >
              {m.managed_refresh()}
            </Button>
            <Button
              className="ui-control-sm shrink"
              type="button"
              variant="outline"
              size="sm"
              disabled={!authorized || state?.read === 'loading' || busy || !state?.previous}
              onClick={(event) => beginWindowAction(onPrevious, event.currentTarget)}
            >
              {m.library_window_previous()}
            </Button>
            <Button
              className="ui-control-sm shrink"
              type="button"
              variant="outline"
              size="sm"
              disabled={!authorized || state?.read === 'loading' || busy}
              onClick={(event) => beginWindowAction(onFirst, event.currentTarget)}
            >
              {m.library_window_first()}
            </Button>
            {state?.read === 'ready' && state.page?.next && (
              <Button
                className="ui-control-sm shrink"
                type="button"
                variant="outline"
                size="sm"
                disabled={!authorized || busy}
                onClick={(event) => beginWindowAction(onMore, event.currentTarget)}
              >
                {m.bulk_operation_more()}
              </Button>
            )}
          </nav>
        ) : null}
        {readable && state?.readRetry ? (
          <div className="flex flex-wrap items-center gap-2 border-l-2 pl-3 text-sm">
            {operation && state.page ? <p>{m.rwshelfoperation_read_retry()}</p> : null}
            <Button
              className="ui-control-sm shrink"
              type="button"
              variant="outline"
              size="sm"
              disabled={busy || reading}
              onClick={(event) => beginWindowAction(onRetryRead, event.currentTarget)}
            >
              {m.library_window_retry()}
            </Button>
          </div>
        ) : null}
        {readable && state?.failure && <p role="status">{readMessage(state.failure)}</p>}
        {operation && (
          <>
            {operation.action !== 'remove_from_library' ? (
              <p>{m.library_bulk_undo_other_action()}</p>
            ) : (
              <section
                className="min-w-0 max-w-full space-y-4 [overflow-wrap:anywhere]"
                aria-labelledby={effectsHeadingId}
              >
                <h3 id={effectsHeadingId} className="sr-only">
                  {m.library_bulk_undo_native_effects()}
                </h3>

                {state?.read === 'ready' && visibleOutcomes.length === 0 ? (
                  <EmptyState title={m.bulk_operation_empty_page()} headingLevel={4} density="compact" role="status" />
                ) : null}
                <ul className="divide-y border-y">
                  {visibleOutcomes.map((outcome) => {
                    const attempt = attempts.get(outcome.ordinal);
                    const operand = undoOperand(operation, outcome, now);
                    const expired = outcome.deletion && Date.parse(outcome.deletion.restoreUntil) <= now;
                    const targetId = outcomeTargetId(outcome.ordinal);
                    const labelId = outcomeLabelId(outcome.ordinal);
                    const preparationFailure =
                      state?.failure && restoreFailureOrdinal.current === outcome.ordinal && !attempt
                        ? state.failure
                        : undefined;
                    return (
                      <li
                        key={outcome.ordinal}
                        id={targetId}
                        ref={(node) => {
                          if (node) outcomeTargets.current.set(outcome.ordinal, node);
                          else outcomeTargets.current.delete(outcome.ordinal);
                        }}
                        tabIndex={-1}
                        aria-labelledby={labelId}
                        className="grid min-w-0 scroll-mt-24 items-start gap-3 py-4 [overflow-wrap:anywhere] sm:grid-cols-[minmax(0,1fr)_minmax(0,0.9fr)]"
                      >
                        <div className="min-w-0 space-y-1">
                          <p id={labelId} className="text-sm font-medium">
                            <code className="break-all">{outcome.ordinal}</code>
                            {' · '}
                            <code className="break-all">{outcome.subjectId}</code>
                            {' · '}
                            {m.bulk_operation_value({ value: outcome.state })}
                            {outcome.reason && <> · {m.bulk_operation_value({ value: outcome.reason })}</>}
                          </p>
                          {outcome.deletion && (
                            <p className="text-sm text-muted-foreground">
                              {m.library_bulk_undo_deadline()} <OperationTime value={outcome.deletion.restoreUntil} />
                            </p>
                          )}
                          {preparationFailure && <p>{readMessage(preparationFailure)}</p>}
                        </div>
                        <div className="min-w-0 text-sm sm:justify-self-end">
                          {state?.preparing === outcome.ordinal ? (
                            <p role="status">{m.library_bulk_undo_sending()}</p>
                          ) : attempt ? (
                            renderAttempt(outcome.ordinal, attempt)
                          ) : !attempt && operand && writeAvailable ? (
                            <Button
                              className="ui-control-sm shrink"
                              type="button"
                              variant="outline"
                              size="sm"
                              disabled={busy || !csrfToken || state?.read !== 'ready'}
                              aria-describedby={labelId}
                              onClick={(event) =>
                                beginRestore(outcome.ordinal, () => onRestore(outcome.ordinal), event.currentTarget)
                              }
                            >
                              {m.editor_undo()}
                            </Button>
                          ) : expired && outcome.state === 'applied' ? (
                            <p className="font-medium">{m.library_bulk_undo_expired()}</p>
                          ) : (
                            <p className="text-muted-foreground">{m.rw_portability_undo_unavailable()}</p>
                          )}
                        </div>
                      </li>
                    );
                  })}
                </ul>
              </section>
            )}
          </>
        )}
      </section>
      {authorized && detachedAttempts.length ? (
        <section className="space-y-4" aria-label={m.library_bulk_undo_restore_attempts()}>
          <h2 className="text-xl font-semibold">{m.library_bulk_undo_restore_attempts()}</h2>
          {detachedAttempts.map(([ordinal, attempt]) => renderAttempt(ordinal, attempt))}
        </section>
      ) : null}
    </main>
  );
}

type FocusIntent =
  | {
      kind: 'window';
      origin: HTMLElement;
      owner: HTMLElement;
      stage?: string;
    }
  | {
      kind: 'restore';
      ordinal: string;
      origin: HTMLElement;
      owner: HTMLElement;
      stage?: string;
    };

function stableToken(value: string) {
  return [...value].map((character) => character.codePointAt(0)!.toString(16)).join('-') || 'empty';
}

function readMessage(state: string) {
  return state === 'forbidden'
    ? m.bulk_operation_forbidden()
    : state === 'expired'
      ? m.bulk_operation_expired()
      : state === 'invalid'
        ? m.bulk_operation_invalid()
        : m.bulk_operation_unavailable();
}

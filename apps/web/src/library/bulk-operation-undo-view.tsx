import { DisclosureSection, NativeDisclosure } from '@rezics/ui/native-disclosure';
import { IdentifierDetail } from '../resource-identifier';
import { PreviewScope } from '../threads/subject-boards/preview-scope';
import { PageContent } from '../shell/page-content';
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
import { OperationItem, OutcomeTitle, itemLabel } from './bulk-operation-item';
import { OperationSummary } from './bulk-operation-recovery-summary';
import { EntryRestoreFeedback, EntryUndoForm } from './shelf/entry-undo';
import type { BulkUndoOutcome } from './bulk-operation-undo-evidence';
import { undoOffer, type UndoAttempt, type UndoState } from './bulk-operation-undo';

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
  const resultsEnd = Date.parse(operation?.resultsExpireAt ?? '');
  const deadline = Math.min(
    resultsEnd > now ? resultsEnd : Infinity,
    ...visibleOutcomes.map((row) => Date.parse(row.deletion?.restoreUntil ?? '')).filter((end) => end > now),
  );
  useEffect(() => {
    if (!Number.isFinite(deadline)) return;
    const timeout = setTimeout(refreshDeadlines, Math.min(2_147_483_647, Math.max(1, deadline - Date.now())));
    const resume = () => {
      if (Date.now() >= deadline) refreshDeadlines();
    };
    document.addEventListener('visibilitychange', resume);
    window.addEventListener('pageshow', resume);
    return () => {
      clearTimeout(timeout);
      document.removeEventListener('visibilitychange', resume);
      window.removeEventListener('pageshow', resume);
    };
  }, [deadline, now]);
  const reading = state?.read === 'loading';
  useLoadingFeedback(reading);
  const idPrefix = useId().replace(/:/g, '');
  const windowHeadingId = `${idPrefix}-window`;
  const effectsHeadingId = `${idPrefix}-effects`;
  const windowHeading = useRef<HTMLHeadingElement | null>(null);
  const outcomeTargets = useRef(new Map<string, HTMLLIElement>());
  const attemptTargets = useRef(new Map<string, HTMLElement>());
  const focusIntent = useRef<FocusIntent | undefined>(undefined);
  const restoreFailureOrdinal = useRef<string | undefined>(undefined);

  // Original removals are historical. Count only attempts and operands on this admitted page.
  const incomplete = state?.read === 'ready' && (!operation || !state.page);
  const retainedRead = operation && state?.page && state.read === 'unavailable' && state.readRetry;
  const rows = visibleOutcomes.map((outcome) => {
    const captured = attempts.get(outcome.ordinal);
    const attempt = captured && sameRemoval(outcome, captured) ? captured : undefined;
    const preparationFailed = !!state?.failure && restoreFailureOrdinal.current === outcome.ordinal && !captured;
    const startBefore =
      operation && !captured && !preparationFailed && writeAvailable
        ? undoOffer(operation, outcome, now)?.startBefore
        : undefined;
    return { outcome, attempt, startBefore, preparationFailed };
  });
  const attached = new Set(rows.filter((row) => row.attempt).map(({ outcome }) => outcome.ordinal));
  const detachedAttempts = showAttempts ? [...attempts].filter(([ordinal]) => !attached.has(ordinal)) : [];
  const restored = rows.filter(({ attempt }) => attempt?.status === 'finished' && attempt.result?.ok).length;
  const availableCount = rows.filter(({ startBefore }) => startBefore).length;
  const showAvailable = writeAvailable && csrfToken && !busy && state?.read === 'ready';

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
        target.focus();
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
        target.focus();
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
        target.focus();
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
        target.focus();
      }
      focusIntent.current = undefined;
    }
  });

  function renderAttempt(ordinal: string, attempt: UndoAttempt, outcome?: BulkUndoOutcome) {
    const headingId = attemptTargetId(ordinal);
    return (
      <section
        key={ordinal}
        className="min-w-0 max-w-full space-y-1 text-sm [overflow-wrap:anywhere]"
        aria-labelledby={headingId}
      >
        <h3
          id={headingId}
          aria-describedby={`${headingId}-result`}
          ref={(node) => {
            if (node) attemptTargets.current.set(ordinal, node);
            else attemptTargets.current.delete(ordinal);
          }}
          tabIndex={-1}
          className="scroll-mt-24 scroll-mb-40 text-sm font-semibold [overflow-wrap:anywhere]"
        >
          {outcome ? <OutcomeTitle outcome={outcome} /> : itemLabel(ordinal)}
        </h3>
        {attempt.status === 'sending' ? (
          <p id={`${headingId}-result`} role="status">
            {m.library_bulk_undo_sending()}
          </p>
        ) : attempt.status === 'uncertain' ? (
          <>
            <p role="status" id={`${headingId}-result`}>
              {writeAvailable ? m.library_bulk_undo_uncertain() : m.rwshelfoperation_restore_unknown()}
            </p>
            {writeAvailable ? (
              <>
                <p className="text-muted-foreground">{m.library_entry_restore_original_deadline()}</p>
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
              </>
            ) : null}
          </>
        ) : null}
        {attempt.status === 'finished' && attempt.result && (
          <div id={`${headingId}-result`}>
            <EntryRestoreFeedback restore={attempt.result} locale={locale} />
          </div>
        )}
        <RemovalHistory
          ordinal={ordinal}
          subjectId={attempt.command.subjectId}
          deadline={attempt.command.restoreUntil}
          reason={outcome?.reason}
        />
      </section>
    );
  }

  function renderRow({ outcome, attempt, startBefore, preparationFailed }: (typeof rows)[number]) {
    const targetId = outcomeTargetId(outcome.ordinal);
    const labelId = attempt ? attemptTargetId(outcome.ordinal) : outcomeLabelId(outcome.ordinal);
    const preparing = state?.preparing === outcome.ordinal;
    const cutoffId = `${labelId}-cutoff`;
    let expiryMessage: string | undefined;
    if (!attempt && !preparing && outcome.state === 'applied' && outcome.subjectId && outcome.deletion) {
      if (Date.parse(outcome.deletion.restoreUntil) <= now) expiryMessage = m.library_bulk_undo_expired();
      else if (resultsEnd <= now) expiryMessage = m.library_bulk_undo_results_ended();
    }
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
        aria-describedby={expiryMessage ? cutoffId : undefined}
        className="min-w-0 scroll-mt-24 py-3 text-sm [overflow-wrap:anywhere]"
      >
        {attempt ? (
          renderAttempt(outcome.ordinal, attempt, outcome)
        ) : outcome.state !== 'applied' || !outcome.subjectId ? (
          <>
            <OperationItem outcome={outcome} labelId={labelId} appliedLabel={m.library_bulk_undo_removal_applied()} />
            {outcome.state === 'applied' && (
              <p className="text-muted-foreground">{m.rw_portability_undo_unavailable()}</p>
            )}
          </>
        ) : (
          <>
            <div className="flex flex-wrap items-center justify-between gap-x-5 gap-y-2">
              <div className="min-w-0 space-y-1">
                <h3 id={labelId} className="font-semibold">
                  <OutcomeTitle outcome={outcome} />
                </h3>
                {preparing ? (
                  <p role="status">{m.library_bulk_undo_checking()}</p>
                ) : expiryMessage ? (
                  <p id={cutoffId} className="font-medium">
                    {expiryMessage}
                  </p>
                ) : preparationFailed ? (
                  <p role="status">{m.library_bulk_undo_recheck()}</p>
                ) : startBefore ? (
                  <p id={cutoffId} className="text-muted-foreground">
                    {m.library_bulk_undo_start_before()} <OperationTime value={startBefore} />
                  </p>
                ) : (
                  <p className="text-muted-foreground">{m.rw_portability_undo_unavailable()}</p>
                )}
              </div>
              {startBefore && !preparing && (
                <Button
                  className="ui-control shrink"
                  type="button"
                  variant="outline"
                  disabled={busy || !csrfToken || state?.read !== 'ready'}
                  aria-describedby={`${labelId} ${cutoffId}`}
                  ref={(button) => {
                    if (!button) return;
                    return () => {
                      if (button === document.activeElement && Date.parse(startBefore) <= Date.now())
                        button.closest('li')?.focus({ preventScroll: true });
                    };
                  }}
                  onClick={(event) => {
                    if (Date.parse(startBefore) <= Date.now()) return refreshDeadlines();
                    beginRestore(outcome.ordinal, () => onRestore(outcome.ordinal), event.currentTarget);
                  }}
                >
                  {m.editor_undo()}
                </Button>
              )}
            </div>
            <RemovalHistory
              ordinal={outcome.ordinal}
              subjectId={outcome.subjectId}
              deadline={outcome.deletion?.restoreUntil}
              reason={outcome.reason}
            />
          </>
        )}
      </li>
    );
  }

  return (
    <PageContent className={operationLayout}>
      <header className="space-y-2">
        {!awaitingRestore ? (
          <div className="flex flex-wrap items-center gap-x-5">
            {operation ? <OperationReturn id={operation.id} /> : null}
            <OperationReturn />
          </div>
        ) : null}
        <PageHeading>{m.library_bulk_undo_title()}</PageHeading>
        {availableCount > 0 && csrfToken && state?.read === 'ready' && operation && (
          <>
            <p className="max-w-prose text-sm">{m.library_bulk_undo_intro()}</p>
            <p className="text-sm text-muted-foreground">
              {m.library_bulk_recovery_results_deadline()} <OperationTime value={operation.resultsExpireAt} />
            </p>
          </>
        )}
      </header>
      {unconfirmed ? (
        <div className="flex min-w-0 flex-wrap items-center gap-2">
          <Button
            type="button"
            variant="outline"
            className={operationAction}
            aria-controls={attemptTargetId(unconfirmed[0])}
            onClick={() => attemptTargets.current.get(unconfirmed[0])?.focus()}
          >
            {m.rwshelfoperation_restore_jump({ ordinal: itemLabel(unconfirmed[0]) })}
          </Button>
        </div>
      ) : null}
      <p role="status" className="empty:hidden">
        {!authorized
          ? m.bulk_operation_forbidden()
          : !state
            ? m.bulk_operation_recover_needed()
            : incomplete
              ? m.bulk_operation_unavailable()
              : state.read === 'loading'
                ? m.bulk_operation_loading()
                : state.read === 'ready' || retainedRead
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
        {operation?.action === 'remove_from_library' && !operation.selectionComplete && (
          <p className="text-sm">{m.rwshelfoperation_incomplete()}</p>
        )}
        {(restored > 0 || (showAvailable && rows.some(({ outcome }) => outcome.deletion))) && (
          <dl className="flex flex-wrap items-baseline gap-x-5 gap-y-1 text-sm" aria-live="polite">
            {restored > 0 && (
              <div className="flex items-baseline gap-2">
                <dt>{m.library_bulk_undo_restored_page()}</dt>
                <dd className="font-semibold tabular-nums">{restored}</dd>
              </div>
            )}
            {showAvailable && (
              <div className="flex items-baseline gap-2">
                <dt>{m.library_bulk_undo_available()}</dt>
                <dd className="font-semibold tabular-nums">{availableCount}</dd>
              </div>
            )}
          </dl>
        )}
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
            {retainedRead ? <p role="status">{m.rwshelfoperation_read_retry()}</p> : null}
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

                {state?.read === 'ready' && state.page && rows.length === 0 ? (
                  <EmptyState title={m.bulk_operation_empty_page()} headingLevel={4} density="compact" role="status" />
                ) : null}
                <PreviewScope>
                  <ul className="divide-y border-y">{rows.map(renderRow)}</ul>
                </PreviewScope>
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
      {operation ? (
        <DisclosureSection
          label={
            <>
              {operation.action === 'remove_from_library' ? (
                <>
                  {m.library_bulk_undo_history()} · {m.library_bulk_recovery_progress()}
                </>
              ) : (
                m.library_bulk_recovery_heading()
              )}
            </>
          }
          className="text-sm"
          open={operation.action !== 'remove_from_library' || undefined}
        >
          <div className="space-y-3">
            <OperationSummary operation={operation} canLeave={!awaitingRestore} />
            {operation.action === 'remove_from_library' ? (
              <div className="flex flex-wrap items-baseline gap-x-4 gap-y-1">
                <h2 className="font-semibold">{m.library_bulk_recovery_progress()}</h2>
                <dl className="flex flex-wrap gap-x-4 gap-y-1 text-sm">
                  <div className="flex gap-2">
                    <dt>{m.library_bulk_recovery_target_count()}</dt>
                    <dd className="font-semibold tabular-nums">
                      {operation.counts?.targets ?? m.rwmultiresult_unknown()}
                    </dd>
                  </div>
                  <div className="flex gap-2">
                    <dt>{m.library_bulk_recovery_count_success()}</dt>
                    <dd className="font-semibold tabular-nums">
                      {operation.counts?.applied ?? m.rwmultiresult_unknown()}
                    </dd>
                  </div>
                </dl>
              </div>
            ) : null}
            <OperationDates operation={operation} />
          </div>
        </DisclosureSection>
      ) : null}
    </PageContent>
  );
}

// A later read may omit the deletion evidence. Never move a captured result to a different removal.
function sameRemoval(outcome: BulkUndoOutcome, { command }: UndoAttempt) {
  const evidence = outcome.deletion;
  return (
    outcome.state === 'applied' &&
    outcome.subjectId === command.subjectId &&
    (!evidence ||
      (evidence.deletionId === command.deletionId &&
        evidence.revision === command.revision &&
        evidence.restoreUntil === command.restoreUntil))
  );
}

function RemovalHistory({
  ordinal,
  subjectId,
  deadline,
  reason,
}: {
  ordinal: string;
  subjectId: string;
  deadline: string | undefined;
  reason: BulkUndoOutcome['reason'] | undefined;
}) {
  return (
    <NativeDisclosure label={m.library_bulk_undo_history()} className="text-muted-foreground">
      <div className="space-y-1">
        <p>{m.library_bulk_undo_removal_applied()}</p>
        {deadline && Number.isFinite(Date.parse(deadline)) && (
          <p>
            {m.library_bulk_undo_deadline()} <OperationTime value={deadline} />
          </p>
        )}
        <dl>
          <IdentifierDetail label={m.draft_preview_subject_id()} value={subjectId} />
        </dl>
        <p>
          <code>ordinal={ordinal}</code> · <code>applied</code>
          {reason && (
            <>
              {' '}
              · <code>{reason}</code>
            </>
          )}
        </p>
      </div>
    </NativeDisclosure>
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

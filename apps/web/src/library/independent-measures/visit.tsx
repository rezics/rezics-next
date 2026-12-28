import { measureText } from '../activity/progress/elapsed-time';
import { ReaderPositionFile } from '../activity/progress/reader-position';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { m } from '../../paraglide/messages.js';
import { usePublicationNoteDraftNavigation } from '../publication-note-draft-navigation';
import type { ProgressSessionPage, ProgressSessionView, ProgressSnapshot } from '../activity/progress/progress-reads';
import { progressDecimalIssue } from '../activity/progress/progress-decimal-input';
import { collectEdits, sameCommand, sessionHasIndependentMeasures, type IndependentVisit } from './contract';
import {
  acknowledgeIndependentRetry,
  applyIndependentOutcome,
  cancelIndependentReview,
  editMeasure,
  independentDirty,
  independentLocked,
  readyVisit,
  resolveMeasure,
  refreshIndependentVisit,
  stageIndependentReview,
  submitIndependentVisit,
} from './controller';
import { recordProgressSession } from '../activity/progress/progress-server';
import { bindMeasureCommand, outcomeFromResult, retryOriginal, type MeasureSender } from './commands';
import { IndependentMeasuresEditor } from './editor';
import { IndependentMeasuresReview } from './review';
import { IndependentMeasuresResult } from './result';
import { IndependentMeasuresRecovery } from './recovery';
import { projectIndependentMeasures } from './contract';

export type IndependentMeasuresHost = {
  session: ProgressSessionView;
  credential: () => HeadersInit | null;
  isCurrent: () => boolean;
  onAcknowledged: (snapshot: ProgressSnapshot) => void;
  onRefresh: () => Promise<ProgressSessionPage | undefined>;
  sender?: MeasureSender;
  unavailable?: boolean;
};

function invalidMeasureUnits(visit: IndependentVisit): string[] {
  return collectEdits(visit.measures, visit.drafts).flatMap((edit) => {
    if (edit.kind !== 'amount') return [];
    const measure = visit.measures.find((item) => item.unit === edit.unit);
    return measure?.recording === 'supported' && progressDecimalIssue(edit.amount ?? '', measure.inputRules ?? {}, true)
      ? [edit.unit]
      : [];
  });
}

export function IndependentMeasuresVisit({
  session,
  credential,
  isCurrent,
  onAcknowledged,
  onRefresh,
  sender = recordProgressSession,
  unavailable = false,
}: IndependentMeasuresHost) {
  const [visit, setVisit] = useState<IndependentVisit>(() =>
    readyVisit(session.id, session.revision, projectIndependentMeasures(session)),
  );
  const [refreshing, setRefreshing] = useState(false);
  const [validationSubmitted, setValidationSubmitted] = useState(false);
  const refreshingRef = useRef(false);
  const [refreshFailed, setRefreshFailed] = useState(false);
  const [retrying, setRetrying] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const refreshCycle = useRef(0);
  const commands = useRef<ReturnType<typeof bindMeasureCommand>[]>([]);
  const mounted = useRef(false);
  const identity = useRef({ sessionId: session.id, generation: 0 });
  if (identity.current.sessionId !== session.id) {
    identity.current = { sessionId: session.id, generation: identity.current.generation + 1 };
  }
  const actionIdentity = identity.current;
  const isCurrentRef = useRef(isCurrent);
  const onRefreshRef = useRef(onRefresh);
  const onAcknowledgedRef = useRef(onAcknowledged);
  isCurrentRef.current = isCurrent;
  onRefreshRef.current = onRefresh;
  onAcknowledgedRef.current = onAcknowledged;
  const current = () => mounted.current && identity.current === actionIdentity && isCurrentRef.current();
  useLayoutEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  useEffect(() => {
    const next = projectIndependentMeasures(session);
    if (commands.current.some((command) => command.operands.sessionId !== session.id)) commands.current = [];
    setVisit((current) => {
      if (current.sessionId !== session.id) return readyVisit(session.id, session.revision, next);
      if (session.revision >= current.revision && current.kind !== 'submitting') {
        return refreshIndependentVisit(current, session.revision, next);
      }
      return current;
    });
  }, [session.id, session.revision, session.unit, session.mode, session.measures]);
  useEffect(() => {
    refreshCycle.current += 1;
    refreshingRef.current = false;
    setRefreshing(false);
    setRefreshFailed(false);
    setRetrying(false);
  }, [session.id]);
  useEffect(() => setValidationSubmitted(false), [session.id, visit.revision]);
  usePublicationNoteDraftNavigation({
    identity: actionIdentity,
    state: { active: visit.sessionId === session.id, dirty: independentDirty(visit), locked: independentLocked(visit) },
    discard: () => setVisit(readyVisit(session.id, session.revision, projectIndependentMeasures(session))),
  });

  // Replaced forms have no surviving focus target. Keep keyboard users at the decision or receipt.
  const step = refreshFailed
    ? 'failed'
    : visit.retry
      ? visit.outcome?.state
      : visit.drafts.some((draft) => draft.changedFrom !== undefined) || visit.withdrawn?.length
        ? 'reconcile'
        : (visit.outcome?.state ?? visit.kind);
  const prior = useRef(step);
  useLayoutEffect(() => {
    const changed = prior.current !== step;
    prior.current = step;
    if (!changed || step === 'submitting') return;
    if (document.activeElement instanceof HTMLInputElement && root.current?.contains(document.activeElement)) return;
    const target =
      root.current?.querySelector<HTMLElement>('[role="alert"]') ??
      root.current?.querySelector<HTMLElement>('[role="status"]') ??
      root.current?.querySelector<HTMLElement>('h3, input:not([disabled])');
    if (!target) return;
    if (target.tagName !== 'INPUT') target.tabIndex = -1;
    target.focus();
  }, [step]);

  async function refresh() {
    const sessionId = session.id;
    if (!current() || refreshingRef.current) return;
    refreshingRef.current = true;
    const cycle = ++refreshCycle.current;
    setRefreshing(true);
    try {
      const page = await onRefreshRef.current();
      if (!current()) return;
      if (!page?.signedIn || page.session.id !== sessionId || page.session.revision < visit.revision) {
        setRefreshFailed(true);
        return;
      }
      setRefreshFailed(false);
      setValidationSubmitted(false);
      setVisit((latest) => {
        if (latest.sessionId !== sessionId || latest.kind === 'submitting') return latest;
        const refreshed = refreshIndependentVisit(
          latest,
          page.session.revision,
          projectIndependentMeasures(page.session),
          undefined,
          true,
        );
        if (latest.retry && !refreshed.retry) commands.current = [];
        return refreshed;
      });
    } catch {
      if (current()) setRefreshFailed(true);
    } finally {
      if (refreshCycle.current === cycle) {
        refreshingRef.current = false;
        if (current()) setRefreshing(false);
      }
    }
  }

  function stageReview() {
    if (!current() || refreshingRef.current || unavailable || refreshFailed) return;
    if (invalidMeasureUnits(visit).length) {
      setValidationSubmitted(true);
      return;
    }
    setValidationSubmitted(false);
    setVisit((latest) => stageIndependentReview(latest));
  }

  async function submit() {
    if (!current() || visit.kind !== 'review' || visit.retry || unavailable || refreshFailed) return;
    const headers = credential();
    if (!headers) return;
    if (invalidMeasureUnits(visit).length) {
      setValidationSubmitted(true);
      return;
    }
    setValidationSubmitted(false);
    const staged = stageIndependentReview(visit);
    if (staged.kind !== 'review') {
      setVisit(staged);
      return;
    }
    setVisit({ ...staged, kind: 'submitting' });
    const result = await submitIndependentVisit(staged, headers, current, sender, commands.current);
    if (!current()) return;
    commands.current = result.visit.retry ? result.commands : [];
    setVisit((latest) =>
      latest.sessionId === result.visit.sessionId && latest.kind === 'submitting' ? result.visit : latest,
    );
    if (result.accepted) onAcknowledgedRef.current(result.accepted);
  }

  async function retry() {
    if (!current() || !visit.retry || retrying || visit.outcome?.state === 'conflict') return;
    setRetrying(true);
    const original = visit.retry;
    const command =
      commands.current.find((candidate) => sameCommand(candidate, original)) ?? bindMeasureCommand(original, sender);
    try {
      const result = await retryOriginal(command, current);
      if (!result || !current()) return;
      if (result.ok) {
        onAcknowledgedRef.current(result.session);
        commands.current = [];
        setVisit((latest) => {
          if (latest.sessionId !== session.id) return latest;
          return acknowledgeIndependentRetry(latest, original.operands.measureId!, result.session);
        });
        return;
      }
      const outcome = outcomeFromResult(original, result, visit.edits);
      if (!['conflict', 'uncertain', 'unavailable'].includes(outcome.state)) commands.current = [];
      setVisit((latest) => (latest.sessionId === session.id ? applyIndependentOutcome(latest, outcome) : latest));
    } catch {
      if (current()) {
        setVisit((latest) =>
          latest.sessionId === session.id
            ? applyIndependentOutcome(latest, { state: 'uncertain', command: original })
            : latest,
        );
      }
    } finally {
      if (current()) setRetrying(false);
    }
  }

  const correctionUnits = invalidMeasureUnits(visit).filter(
    (unit) => visit.drafts.find((draft) => draft.unit === unit)?.rulesChanged,
  );

  if (visit.sessionId !== session.id) return <IndependentMeasuresRecovery kind="preparing" />;
  if (!sessionHasIndependentMeasures(session) && !independentDirty(visit) && !visit.retry) {
    return <IndependentMeasuresRecovery kind="empty" />;
  }
  if (visit.kind === 'denied') {
    return <IndependentMeasuresRecovery kind="denied" onRetry={() => void refresh()} />;
  }
  if (visit.kind === 'unavailable') {
    return (
      <IndependentMeasuresRecovery
        kind="unavailable"
        {...(visit.seam === undefined ? {} : { seam: visit.seam })}
        onRetry={() => void refresh()}
      />
    );
  }
  if (visit.kind === 'preparing') {
    return <IndependentMeasuresRecovery kind="preparing" />;
  }

  const busy = visit.kind === 'submitting' || retrying;
  return (
    <div ref={root} className="space-y-3">
      {refreshFailed && !unavailable ? <p role="alert">{m.library_progress_unavailable()}</p> : null}
      <IndependentMeasuresResult
        outcome={visit.outcome}
        {...(visit.retry && !busy && visit.kind !== 'stale' ? { onRetry: () => void retry() } : {})}
        {...(!refreshing ? { onRefresh: () => void refresh() } : {})}
      />
      {visit.kind === 'ready' && visit.revision === session.revision && !visit.retry ? (
        <ReaderPositionFile
          session={session}
          disabled={unavailable || refreshFailed || refreshing || independentDirty(visit)}
          stage={(changes) => {
            if (!current() || refreshingRef.current) return;
            setValidationSubmitted(false);
            setVisit((latest) => {
              if (
                latest.sessionId !== session.id ||
                latest.kind !== 'ready' ||
                latest.retry ||
                independentDirty(latest) ||
                changes.some((change) => change.revision !== latest.revision)
              )
                return latest;
              return changes.reduce(
                (draft, change) =>
                  editMeasure(draft, change.measureId, {
                    text: measureText(
                      change.amount,
                      draft.measures.find((item) => item.unit === change.measureId)?.dimension,
                    ),
                  }),
                latest,
              );
            });
          }}
        />
      ) : null}
      {visit.kind === 'review' || visit.kind === 'stale' || visit.kind === 'submitting' ? (
        <IndependentMeasuresReview
          revision={visit.revision}
          measures={visit.measures}
          edits={visit.edits}
          busy={busy}
          correction={correctionUnits.length > 0}
          {...(visit.retry ? {} : { onConfirm: () => void submit() })}
          {...(visit.retry
            ? {}
            : { onCancel: () => current() && setVisit((latest) => cancelIndependentReview(latest)) })}
        />
      ) : (
        <IndependentMeasuresEditor
          visit={visit}
          onResolve={(unit, keep) => current() && setVisit((latest) => resolveMeasure(latest, unit, keep))}
          submitted={validationSubmitted}
          correctionUnits={correctionUnits}
          busy={busy || unavailable || refreshFailed}
          refreshing={refreshing}
          onRefresh={() => void refresh()}
          onDraft={(unit, text) =>
            current() && (setValidationSubmitted(false), setVisit((latest) => editMeasure(latest, unit, { text })))
          }
          onClear={(unit) =>
            current() &&
            (setValidationSubmitted(false), setVisit((latest) => editMeasure(latest, unit, { clear: true })))
          }
          onReview={stageReview}
        />
      )}
    </div>
  );
}

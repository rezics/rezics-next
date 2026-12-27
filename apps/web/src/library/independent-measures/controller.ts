import type { ProgressSnapshot } from '../activity/progress/progress-reads';
import {
  applySnapshot,
  collectEdits,
  draftFor,
  draftsFrom,
  draftDirty,
  replaceDraft,
  type IndependentCommand,
  type IndependentMeasure,
  type IndependentOutcome,
  type IndependentVisit,
  type MeasureDraft,
  type MeasureEdit,
} from './contract';
import { submitIndependentEdits, type BoundMeasureCommand, type MeasureSender } from './commands';

export type IndependentController = {
  visit: IndependentVisit;
  commands: BoundMeasureCommand[];
};

export function readyVisit(
  sessionId: string,
  revision: number,
  measures: IndependentMeasure[],
  drafts?: MeasureDraft[],
): IndependentVisit {
  return {
    kind: 'ready',
    sessionId,
    revision,
    measures,
    drafts: drafts ?? draftsFrom(measures),
    edits: [],
    outcome: null,
    retry: null,
  };
}

export function editMeasure(visit: IndependentVisit, unit: string, change: Partial<MeasureDraft>): IndependentVisit {
  if (visit.kind === 'submitting' || visit.retry) return visit;
  const drafts = replaceDraft(visit.drafts, unit, change);
  return {
    ...visit,
    kind: visit.kind === 'review' ? 'ready' : visit.kind === 'preparing' ? 'preparing' : 'ready',
    drafts,
    edits: collectEdits(visit.measures, drafts),
    outcome: null,
  };
}

export function needsReconciliation(visit: IndependentVisit) {
  return !!visit.withdrawn?.length || visit.drafts.some((draft) => draft.changedFrom !== undefined);
}

export function resolveMeasure(visit: IndependentVisit, unit: string, keep: boolean): IndependentVisit {
  const measure = visit.measures.find((item) => item.unit === unit);
  const drafts = visit.drafts.map((draft) => {
    if (!measure || draft.unit !== unit) return draft;
    if (!keep) return draftFor(measure);
    const { changedFrom: _prior, ...resolved } = draft;
    return resolved;
  });
  return {
    ...visit,
    drafts,
    edits: collectEdits(visit.measures, drafts),
    withdrawn: (visit.withdrawn ?? []).filter((item) => item.measure.unit !== unit),
  };
}

export function stageIndependentReview(visit: IndependentVisit): IndependentVisit {
  if (visit.retry || needsReconciliation(visit)) return visit;
  const edits = collectEdits(visit.measures, visit.drafts);
  if (!edits.length) return { ...visit, kind: 'ready', edits };
  return { ...visit, kind: 'review', edits, outcome: null };
}

export function cancelIndependentReview(visit: IndependentVisit): IndependentVisit {
  if (visit.retry) return visit;
  return { ...visit, kind: 'ready', edits: collectEdits(visit.measures, visit.drafts) };
}

function nextDrafts(measures: IndependentMeasure[], drafts: MeasureDraft[], remaining: MeasureEdit[]): MeasureDraft[] {
  const pending = new Set(remaining.map((edit) => edit.unit));
  return measures.map((measure) => {
    const draft = drafts.find((item) => item.unit === measure.unit);
    if (draft && pending.has(measure.unit)) return draft;
    return { unit: measure.unit, text: measure.amount ?? '', clear: false };
  });
}

export function applyIndependentOutcome(visit: IndependentVisit, outcome: IndependentOutcome): IndependentVisit {
  if (outcome.state === 'acknowledged') {
    const measures = applySnapshot(visit.measures, outcome.snapshot);
    return {
      kind: 'ready',
      sessionId: visit.sessionId,
      revision: outcome.revision,
      measures,
      drafts: draftsFrom(measures),
      edits: [],
      outcome,
      retry: null,
    };
  }
  if (outcome.state === 'partial') {
    const measures = applySnapshot(visit.measures, outcome.snapshot);
    const drafts = nextDrafts(measures, visit.drafts, outcome.remaining);
    if (outcome.rejection) {
      return applyIndependentOutcome(
        { ...visit, measures, drafts, revision: outcome.revision, edits: outcome.remaining },
        outcome.rejection.state === 'conflict' ? { ...outcome.rejection, partial: true } : outcome.rejection,
      );
    }
    return {
      kind: 'review',
      sessionId: visit.sessionId,
      revision: outcome.revision,
      measures,
      drafts,
      edits: outcome.remaining,
      outcome,
      retry: outcome.failed,
    };
  }
  if (outcome.state === 'conflict') {
    return { ...visit, kind: 'stale', outcome, retry: outcome.command };
  }
  if (outcome.state === 'uncertain' || outcome.state === 'unavailable') {
    return { ...visit, kind: visit.kind === 'submitting' ? 'review' : visit.kind, outcome, retry: outcome.command };
  }
  if (outcome.state === 'refused') {
    return { ...visit, kind: 'denied', outcome, retry: null };
  }
  if (outcome.state === 'unsupported') {
    return {
      ...visit,
      kind: 'unavailable',
      outcome,
      retry: null,
      ...(visit.seam === undefined ? {} : { seam: visit.seam }),
    };
  }
  return { ...visit, kind: 'ready', outcome, retry: null };
}

export function refreshIndependentVisit(
  visit: IndependentVisit,
  revision: number,
  measures: IndependentMeasure[],
  snapshot?: ProgressSnapshot,
  resolveConflict = false,
): IndependentVisit {
  if (visit.kind === 'submitting' || revision < visit.revision) return visit;
  const nextMeasures = snapshot ? applySnapshot(measures, snapshot) : measures;
  // A sparse refresh is not a decision to abandon a local edit. Never bind it to a replacement row.
  const pending = new Map((visit.withdrawn ?? []).map((item) => [item.measure.unit, item]));
  for (const measure of visit.measures) {
    const draft = visit.drafts.find((item) => item.unit === measure.unit);
    if (draft && draftDirty(measure, draft)) pending.set(measure.unit, { measure, draft });
  }
  const drafts = nextMeasures.map((measure) => {
    const local = pending.get(measure.unit);
    if (!local) return draftFor(measure);
    const { draft, measure: previous } = local;
    if (!draft.clear && measure.recording !== 'supported') return draftFor(measure);
    pending.delete(measure.unit);
    if (!draftDirty(measure, draft)) return draftFor(measure);
    const rulesChanged =
      previous.inputRules?.min !== measure.inputRules?.min ||
      previous.inputRules?.max !== measure.inputRules?.max ||
      previous.inputRules?.step !== measure.inputRules?.step;
    return {
      ...draft,
      ...(rulesChanged ? { rulesChanged: true } : {}),
      ...(previous.amount !== measure.amount && draft.changedFrom === undefined
        ? { changedFrom: previous.amount }
        : {}),
    };
  });
  const recovered = resolveConflict && visit.outcome?.state === 'conflict';
  const retry = recovered ? null : visit.retry;
  return {
    ...visit,
    kind: retry ? (visit.outcome?.state === 'conflict' ? 'stale' : 'review') : 'ready',
    withdrawn: [...pending.values()],
    revision,
    measures: nextMeasures,
    drafts,
    edits: collectEdits(nextMeasures, drafts),
    outcome: retry
      ? visit.outcome
      : visit.outcome?.state === 'acknowledged' && visit.outcome.revision === revision
        ? visit.outcome
        : null,
    retry,
  };
}

export function acknowledgeIndependentRetry(
  visit: IndependentVisit,
  unit: string,
  snapshot: ProgressSnapshot,
): IndependentVisit {
  const drafts = visit.drafts.map((draft) => {
    if (draft.unit !== unit) return draft;
    const measure = visit.measures.find((item) => item.unit === unit);
    return measure ? draftFor(measure) : draft;
  });
  const current = { ...visit, drafts, retry: null, outcome: null };
  const next =
    snapshot.revision < visit.revision
      ? refreshIndependentVisit(current, visit.revision, visit.measures)
      : refreshIndependentVisit(current, snapshot.revision, visit.measures, snapshot);
  if (next.edits.length || next.revision > snapshot.revision) return next;
  return { ...next, outcome: { state: 'acknowledged', revision: snapshot.revision, snapshot, remaining: [] } };
}

export async function submitIndependentVisit(
  visit: IndependentVisit,
  credential: HeadersInit,
  current: () => boolean,
  sender: MeasureSender,
  captured?: BoundMeasureCommand[],
): Promise<IndependentController & { accepted?: ProgressSnapshot }> {
  if (visit.retry || needsReconciliation(visit)) return { visit, commands: captured ?? [] };
  const edits = visit.edits.length ? visit.edits : collectEdits(visit.measures, visit.drafts);
  if (!edits.length) return { visit: { ...visit, kind: 'ready' }, commands: captured ?? [] };
  const submitting: IndependentVisit = { ...visit, kind: 'submitting', edits };
  const result = await submitIndependentEdits(
    visit.sessionId,
    visit.revision,
    edits,
    credential,
    current,
    sender,
    edits.map(() => crypto.randomUUID()),
    captured,
  );
  if (!current()) return { visit, commands: result.commands };
  return {
    visit: applyIndependentOutcome(submitting, result.outcome),
    commands: result.commands,
    ...('snapshot' in result.outcome ? { accepted: result.outcome.snapshot } : {}),
  };
}

export function independentDirty(visit: IndependentVisit): boolean {
  return (
    needsReconciliation(visit) ||
    visit.measures.some((measure) => {
      const draft = visit.drafts.find((item) => item.unit === measure.unit);
      return draft ? draftDirty(measure, draft) : false;
    })
  );
}

export function independentLocked(visit: IndependentVisit): boolean {
  return visit.kind === 'submitting' || (visit.retry !== null && visit.outcome?.state !== 'conflict');
}

import type { VndbOutcome } from './contract';
import type { VndbEffect, VndbJourneySnapshot } from './controller';

type ResultEvidence = Omit<VndbEffect, 'status'>;
export type VndbResultRow = ResultEvidence &
  (
    | { settled: true; status: VndbOutcome['status'] }
    | { settled: false; status: 'applying' | 'uncertain' | 'refused' | 'unattempted' }
  );

type ResultSource = Pick<
  VndbJourneySnapshot,
  'outcomes' | 'settledEffects' | 'pendingEffects' | 'unattemptedEffects' | 'retryCommand' | 'busy' | 'notice'
>;

function identity({ ordinal, kind, reviewId }: ResultEvidence) {
  return `${ordinal}:${kind}:${reviewId}`;
}

/** A reference is only usable for the same row, action and exact review. */
export function vndbReceiptRows(outcomes: readonly VndbOutcome[], effects: readonly VndbEffect[]): VndbResultRow[] {
  const settledTargets = new Map(effects.map((effect) => [identity(effect), effect.targetId]));
  return outcomes.map((outcome): VndbResultRow => {
    const score = 'scoreReviewId' in outcome;
    const evidence: ResultEvidence = {
      ordinal: outcome.ordinal,
      kind: score ? 'score' : 'entry-state',
      reviewId: score ? outcome.scoreReviewId : outcome.reviewId,
      targetId: null,
    };
    return {
      ...evidence,
      targetId: settledTargets.get(identity(evidence)) ?? null,
      settled: true,
      status: outcome.status,
    };
  });
}

/** Both the receipt list and download use the same currently disclosed effects. */
export function vndbResultRows(snap: ResultSource): VndbResultRow[] {
  const rows = vndbReceiptRows(snap.outcomes, snap.settledEffects);
  const pending = new Set(snap.pendingEffects.map(identity));
  for (const effect of snap.unattemptedEffects) {
    const dispatched = snap.retryCommand === 'apply' && pending.has(identity(effect));
    const status = !dispatched
      ? 'unattempted'
      : snap.busy
        ? 'applying'
        : snap.notice?.kind === 'unknown'
          ? 'uncertain'
          : 'refused';
    rows.push({
      ordinal: effect.ordinal,
      kind: effect.kind,
      reviewId: effect.reviewId,
      targetId: effect.targetId,
      settled: false,
      status,
    });
  }
  return rows;
}

export function sameVndbResultRows(left: readonly VndbResultRow[], right: readonly VndbResultRow[]) {
  return (
    left.length === right.length &&
    left.every((row, index) => {
      const other = right[index]!;
      return (
        row.ordinal === other.ordinal &&
        row.kind === other.kind &&
        row.reviewId === other.reviewId &&
        row.targetId === other.targetId &&
        row.settled === other.settled &&
        row.status === other.status
      );
    })
  );
}

export function vndbResultJson(rows: readonly VndbResultRow[], stopped: VndbJourneySnapshot['stopped']) {
  return (
    JSON.stringify(
      {
        provider: 'vndb',
        version: 1,
        scope: 'visible-results',
        stopped,
        results: rows.map(({ ordinal, kind, reviewId, targetId, status }) => ({
          ordinal,
          effect: kind,
          reviewId,
          targetId,
          outcome: status,
        })),
      },
      null,
      2,
    ) + '\n'
  );
}

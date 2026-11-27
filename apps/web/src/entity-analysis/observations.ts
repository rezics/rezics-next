import type { CommunityPresentation } from '../threads/board-community-source';

/** Values carry the producer's meaning. An unobserved value is never numeric zero. */
export type CountObservation =
  | { kind: 'exact'; value: number; version: string }
  | { kind: 'lower-bound' | 'estimate' | 'observed'; value: number }
  | { kind: 'preparing' | 'unavailable' };

export type AnalysisMetric = {
  id: string;
  label: string;
  observation: CountObservation;
};

export type AnalysisSection = {
  id: string;
  source: string;
  cohort: string;
  metrics: readonly AnalysisMetric[];
};

const unavailable = { kind: 'unavailable' } as const;
const isCount = (n: unknown): n is number => typeof n === 'number' && Number.isSafeInteger(n) && n >= 0;

/** Use only an already-admitted current presentation, not a membership-derived count. */
export function realmMemberObservation(members?: CommunityPresentation['members']): CountObservation {
  return members?.state === 'current' && isCount(members.count) && members.version
    ? { kind: 'exact', value: members.count, version: members.version }
    : unavailable;
}

/** A post point read only certifies a projected value. A missing kind has no coverage witness. */
export function postReactionObservation(
  counts: Readonly<Record<string, unknown>> | undefined,
  reaction: string,
): CountObservation {
  if (!counts || !Object.hasOwn(counts, reaction)) return unavailable;
  const n = counts[reaction];
  return isCount(n) && n > 0 ? { kind: 'observed', value: n } : unavailable;
}

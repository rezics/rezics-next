export type PredictionSide = 'yes' | 'no';
export type ObservedOutcome = PredictionSide | 'ambiguous';
export type ResolutionOutcome = PredictionSide | 'void';
export type ResolutionReason = 'source_confirmed' | 'missing_evidence' | 'disputed_evidence';

export function decidePrediction(observations: readonly ObservedOutcome[]): {
  outcome: ResolutionOutcome;
  reason: ResolutionReason;
} {
  const [first] = observations;
  if (first === undefined) return { outcome: 'void', reason: 'missing_evidence' };
  if (first === 'ambiguous' || observations.some((outcome) => outcome !== first))
    return { outcome: 'void', reason: 'disputed_evidence' };
  return { outcome: first, reason: 'source_confirmed' };
}

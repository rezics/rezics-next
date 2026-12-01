export type PredictionSide = 'yes' | 'no';
export type ObservedOutcome = PredictionSide | 'ambiguous';
export type ResolutionOutcome = PredictionSide | 'void';
export type ResolutionReason = 'source_confirmed' | 'missing_evidence' | 'disputed_evidence';
export declare function decidePrediction(observations: readonly ObservedOutcome[]): {
    outcome: ResolutionOutcome;
    reason: ResolutionReason;
};

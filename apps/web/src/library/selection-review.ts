export type SelectionReviewIdentity = Readonly<{
  subjectId: string;
  revision: number;
  incarnationId?: string | null;
  changeKey: string;
  removeKey: string;
  state?: string | null;
  audience?: 'private' | 'public';
}>;

export function hasOutstandingTargets(
  targets: readonly { subjectId: string }[],
  outcomes: readonly { subjectId: string }[],
): boolean {
  const reported = new Set(outcomes.map((outcome) => outcome.subjectId));
  return targets.some((target) => !reported.has(target.subjectId));
}

export function selectionReviewSignature(entries: readonly SelectionReviewIdentity[]): string {
  return JSON.stringify(
    entries.map(({ subjectId, revision, incarnationId, changeKey, removeKey, state, audience }) => [
      subjectId,
      revision,
      incarnationId ?? null,
      changeKey,
      removeKey,
      state ?? null,
      audience ?? null,
    ]),
  );
}

export type SelectionResultState =
  | 'applied'
  | 'no_effect'
  | 'conflict'
  | 'denied'
  | 'cancelled'
  | 'failed'
  | 'pending'
  | 'uncertain';

export type SelectionResultItem = Readonly<{
  key: string;
  subjectId: string;
  title: string;
  state: SelectionResultState;
  detail?: string;
  source?: 'bulk-status' | 'bulk-removal';
  sourceState?: string;
}>;

export const selectionResultStates: readonly SelectionResultState[] = [
  'applied',
  'no_effect',
  'conflict',
  'denied',
  'cancelled',
  'failed',
  'pending',
  'uncertain',
];

export function selectionResultState(value: string): SelectionResultState {
  return selectionResultStates.find((state) => state === value) ?? 'uncertain';
}

export function groupSelectionResults(
  results: readonly SelectionResultItem[],
): Readonly<Record<SelectionResultState, readonly SelectionResultItem[]>> {
  const groups: Record<SelectionResultState, SelectionResultItem[]> = {
    applied: [],
    no_effect: [],
    conflict: [],
    denied: [],
    cancelled: [],
    failed: [],
    pending: [],
    uncertain: [],
  };
  for (const result of results) groups[result.state].push(result);
  return groups;
}

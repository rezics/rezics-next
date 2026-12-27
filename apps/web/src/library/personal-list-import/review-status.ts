import { m } from '../../paraglide/messages.js';
import { getLocale } from '../../paraglide/runtime.js';
import type { VndbRow, VndbState } from './contract';

export function vndbStateLabel(state: VndbState): string {
  const locale = getLocale();
  const labels = Object.entries(state.labels);
  return (
    labels.find(([key]) => key === locale)?.[1] ??
    labels.find(([key]) => key === locale.split('-')[0])?.[1] ??
    labels[0]?.[1] ??
    state.id
  );
}

export function reviewedStateLabel(row: VndbRow, stateId: string): string {
  const state =
    row.target && row.target.targetId === row.decision?.targetId
      ? row.target.states.find((item) => item.id === stateId)
      : null;
  return state ? vndbStateLabel(state) : stateId;
}

type ReviewStatus = NonNullable<VndbRow['decision']>['status'] | NonNullable<VndbRow['scoreDecision']>['status'];

export function reviewStatus(status: ReviewStatus): string {
  switch (status) {
    case 'reviewed':
      return m.library_vndb_choice_saved();
    case 'applying':
      return m.library_vndb_choice_applying();
    case 'applied':
      return m.library_bangumi_result_applied();
    case 'skipped':
      return m.library_bangumi_result_skipped();
    case 'failed':
      return m.library_bangumi_label_outcome_failed();
    case 'stale':
      return m.library_bangumi_label_outcome_stale();
    case 'unsupported':
      return m.library_bangumi_result_unsupported();
    case 'unavailable':
      return m.library_mal_score_unavailable();
  }
}

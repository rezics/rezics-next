import { m } from '../../paraglide/messages.js';
import type { VndbRow } from './contract';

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

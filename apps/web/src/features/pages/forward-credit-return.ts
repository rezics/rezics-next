import type { PageOrder } from '../page-order';
import { relationEvidenceUuid } from './relation-evidence-address';

type CreditPosition = { statement: string; target: string; context: string; order: PageOrder };

/** The directory node and cursor stay in the query. The fragment identifies a single disclosed row. */
export function creditPositionFragment({ statement, target, context, order }: CreditPosition): string {
  return '#credit?' + new URLSearchParams({ statement, target, context, order });
}

export function forwardCreditReturn(fragment: string): CreditPosition | undefined {
  if (!fragment.startsWith('#credit?') || fragment.length > 200) return;
  const values = new URLSearchParams(fragment.slice('#credit?'.length));
  const statement = values.get('statement');
  const target = values.get('target');
  const context = values.get('context');
  const order = values.get('order');
  if (
    !statement || !relationEvidenceUuid.test(statement) ||
    !target || !relationEvidenceUuid.test(target) ||
    !context || !relationEvidenceUuid.test(context) ||
    (order !== 'original' && order !== 'title' && order !== 'title-desc')
  )
    return;
  const position: CreditPosition = { statement, target, context, order };
  if (creditPositionFragment(position) === fragment) return position;
}

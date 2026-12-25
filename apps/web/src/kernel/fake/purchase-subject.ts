import subject from '../recorded/subject.json';
import paid from '../recorded/order-paid.json';

// Commerce recordings and the browsable book come from separate fixture runs. Compose this one
// example with the Subject page's actual identity across every response, including captured terms.
export const purchaseSubjectId = subject.summary.id;
export function purchaseSubject(row: Record<string, unknown>) {
  if (row.targetSubjectId !== paid.order.targetSubjectId) return row;
  const result: Record<string, unknown> = { ...row, targetSubjectId: purchaseSubjectId };
  for (const key of ['contentEdition', 'contentPost'] as const) {
    const terms = row[key];
    if (
      terms &&
      typeof terms === 'object' &&
      'targetSubjectId' in terms &&
      terms.targetSubjectId === row.targetSubjectId
    )
      result[key] = { ...terms, targetSubjectId: purchaseSubjectId };
  }
  for (const key of ['summary', 'subject'] as const) {
    const summary = row[key];
    if (summary && typeof summary === 'object' && 'id' in summary && summary.id === row.targetSubjectId)
      result[key] = { ...summary, id: purchaseSubjectId, cover: subject.summary.cover };
  }
  return result;
}

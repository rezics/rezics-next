import type { WorkbenchCase } from './read';

export type RelatedReportSummary = Pick<WorkbenchCase, 'id' | 'outcome'> & { reporterId?: string };

/** Attach each group to its first report so the native queue order stays intact. */
export function relatedReportsOnPage(cases: readonly WorkbenchCase[]): ReadonlyMap<string, readonly WorkbenchCase[]> {
  const byTarget = new Map<string, Map<string, WorkbenchCase>>();
  for (const item of cases) {
    if (item.kind !== 'report') continue;
    const key = JSON.stringify([item.target.kind, item.target.id]);
    let reports = byTarget.get(key);
    if (!reports) {
      reports = new Map();
      byTarget.set(key, reports);
    }
    if (!reports.has(item.id)) reports.set(item.id, item);
  }

  const groups = new Map<string, readonly WorkbenchCase[]>();
  for (const reports of byTarget.values()) {
    if (reports.size < 2) continue;
    const items = [...reports.values()];
    groups.set(items[0]!.id, items);
  }
  return groups;
}

import type { WorkbenchCase } from './read';

export type RelatedReportSummary = Pick<WorkbenchCase, 'id' | 'outcome'> & { reporterId?: string };

/** Offer one on-demand read per exact target without regrouping the original queue. */
export function relatedReportAnchors(cases: readonly WorkbenchCase[]): ReadonlySet<string> {
  const targets = new Set<string>();
  const anchors = new Set<string>();
  for (const item of cases) {
    if (item.kind !== 'report') continue;
    const key = JSON.stringify([item.target.kind, item.target.id]);
    if (targets.has(key)) continue;
    targets.add(key);
    anchors.add(item.id);
  }
  return anchors;
}

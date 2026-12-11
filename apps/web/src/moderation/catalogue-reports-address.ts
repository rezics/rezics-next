import type { CatalogueReportInput } from './catalogue-reports-read';

export function catalogueReportsSearch(search: Record<string, unknown>): CatalogueReportInput {
  const filter = search.targetKind === 'account' ? ({ targetKind: 'account' } as const) : {};
  if (search.reportId !== undefined)
    return { ...filter, reportId: typeof search.reportId === 'string' ? search.reportId : '' };
  return typeof search.cursor === 'string' ? { ...filter, cursor: search.cursor } : filter;
}

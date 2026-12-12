import type { CatalogueReportInput } from './catalogue-reports-read';

export function catalogueReportFilter(kind: unknown): Pick<CatalogueReportInput, 'targetKind'> {
  return kind === 'account' || kind === 'manuscript' ? { targetKind: kind } : {};
}

export function catalogueReportsSearch(search: Record<string, unknown>): CatalogueReportInput {
  const filter = catalogueReportFilter(search.targetKind);
  if (search.reportId !== undefined)
    return { ...filter, reportId: typeof search.reportId === 'string' ? search.reportId : '' };
  return typeof search.cursor === 'string' ? { ...filter, cursor: search.cursor } : filter;
}

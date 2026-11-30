export function catalogueReportsSearch(search: Record<string, unknown>): { cursor?: string } {
  return typeof search.cursor === 'string' ? { cursor: search.cursor } : {};
}

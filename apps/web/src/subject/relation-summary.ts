const subjectId = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Native related summaries stay keyed by the original; a redirected summary identifies the exact survivor. */
export function relationSummaryId(original: string, summary: Record<string, unknown>): string | undefined {
  if (!Object.hasOwn(summary, 'id')) return;
  if (summary.redirect === undefined) return summary.id === original ? original : undefined;
  if (
    Object.hasOwn(summary, 'redirect') &&
    typeof summary.redirect === 'string' &&
    subjectId.test(original) &&
    subjectId.test(summary.redirect) &&
    summary.redirect !== original &&
    summary.id === summary.redirect
  )
    return summary.redirect;
}

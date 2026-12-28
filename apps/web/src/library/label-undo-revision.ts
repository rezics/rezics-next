/** Keep the exact Undo revision in the router's string-valued search state. */
export function labelUndoRevisionParam(value: unknown): string | undefined {
  if (typeof value !== 'number' && (typeof value !== 'string' || !/^\d+$/.test(value))) return;
  const revision = Number(value);
  if (Number.isSafeInteger(revision) && revision > 0) return String(revision);
}

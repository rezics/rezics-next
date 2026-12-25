import type { ProgressChange, ProgressRecordInput, ProgressSessionView } from './progress-reads';

export type HistoryRecord = Omit<ProgressRecordInput, 'sessionId' | 'revision' | 'idempotencyKey'>;

/** A correction must still address the same admitted unit on the latest read. */
export function acceptsProgressCorrection(session: ProgressSessionView, id: string | undefined, clear = false) {
  const measure = id === undefined ? undefined : session.measures?.find((item) => item.unit === id);
  if (id !== undefined && !measure && id !== session.unit) return false;
  const target = measure ?? session;
  return clear || (session.state === 'active' && target.meaning === 'known' && target.recordingState === 'supported');
}

/** Restore one retained intent as a new correction, never as a historical receipt or reconstructed snapshot. */
export function progressHistoryRecord(session: ProgressSessionView, change: ProgressChange): HistoryRecord | undefined {
  if (change.action) return;
  if (!acceptsProgressCorrection(session, change.measureId, change.cleared)) return;
  const target = change.measureId === undefined ? {} : { measureId: change.measureId };
  if (change.cleared) return { ...target, clear: true };
  if (session.mode === 'scalar_amount' && change.amount !== null) return { ...target, amount: change.amount };
  if (session.mode === 'cursor_position' && change.locator !== null && change.position !== null)
    return { locator: change.locator, position: change.position };
  if (session.mode === 'completed_units' && (change.add.length || change.remove.length))
    return {
      ...(change.add.length ? { add: [...change.add] } : {}),
      ...(change.remove.length ? { remove: [...change.remove] } : {}),
    };
}

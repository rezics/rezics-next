import { partitionOf } from '../route/route.ts';

// A wake and the work it schedules are ordered separately on the same home.
export function semanticErasureWorkKey(route: number) {
  return `semantic_erasure_local:${partitionOf(route)}:work`;
}

/** The opaque job is allocated once in the account's barrier transaction.
 * Neither the account identity nor the deletion time enters durable execution. */
export function erasureWorkId(jobId: string, turn: number, schedule: 'ready' | 'custody' = 'custody') {
  if (!Number.isSafeInteger(turn) || turn < 0) throw new TypeError('Invalid Semantic custody turn');
  const root = `semantic:erasure:${jobId}`;
  return turn === 0 ? root : `${root}:${schedule}:${turn}`;
}

export function erasureWorkTurn(jobId: string, id: string | null | undefined) {
  if (!id) return;
  if (id === erasureWorkId(jobId, 0)) return 0;
  const suffix = /:(ready|custody):([1-9][0-9]{0,15})$/.exec(id);
  if (!suffix) return;
  const turn = Number(suffix[2]);
  if (Number.isSafeInteger(turn) && id === erasureWorkId(jobId, turn, suffix[1] === 'ready' ? 'ready' : 'custody'))
    return turn;
}

import { partitionOf } from '../route/route.ts';

// A wake and the work it schedules are ordered separately on the same home.
export function semanticErasureWorkKey(route: number) {
  return `semantic_erasure_local:${partitionOf(route)}:work`;
}

export function erasureWorkId(accountId: string, at: string, turn: number) {
  if (!Number.isSafeInteger(turn) || turn < 0) throw new TypeError('Invalid Semantic custody turn');
  const root = `semantic:erasure:${accountId}:${at}`;
  return turn === 0 ? root : `${root}:custody:${turn}`;
}

/** Only the account and deletion time read from the native fence can name the owner. */
export function erasureWorkTurn(accountId: string, at: string, id: string | null | undefined) {
  if (!id) return;
  if (id === erasureWorkId(accountId, at, 0)) return 0;
  const suffix = /:custody:([1-9][0-9]{0,15})$/.exec(id);
  if (!suffix) return;
  const turn = Number(suffix[1]);
  if (Number.isSafeInteger(turn) && id === erasureWorkId(accountId, at, turn)) return turn;
}

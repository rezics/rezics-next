import { purchaseHistorySearch, type PurchaseHistoryPosition } from './purchase-return';

export type OrderHistorySearch = PurchaseHistoryPosition & { cursor?: unknown };

/** Keep malformed read positions available for served recovery, never as first-page input. */
export function orderHistorySearch(search: Record<string, unknown>): OrderHistorySearch {
  return {
    ...purchaseHistorySearch(search),
    ...(search.cursor === undefined || search.cursor === '' ? {} : { cursor: search.cursor }),
  };
}

export function orderHistoryAddress(cursor: unknown): { kind: 'ready'; cursor: string | null } | { kind: 'malformed' } {
  if (cursor === undefined || cursor === '') return { kind: 'ready', cursor: null };
  if (typeof cursor !== 'string' || cursor.length > 4096) return { kind: 'malformed' };
  return { kind: 'ready', cursor };
}

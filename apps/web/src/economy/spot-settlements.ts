import { useReceiptStatus } from './receipt-status';
import type { MarketSearch } from './address';
import type { FillVisit, SpotSettlementRead, SpotViewData } from './native';

type Selection = NonNullable<SpotViewData['selected']>;
type Rows = NonNullable<Selection['fills']>['fills'];
export type SettlementReader = (visit: FillVisit, signal: AbortSignal) => Promise<SpotSettlementRead>;

/** A revision covers every immutable row in order. Apply all transitions together,
 * rejecting a changed page or a contradiction of an already posted statement. */
function advance(rows: Rows, result: SpotSettlementRead, revision: string): Rows | null {
  if (result.kind !== 'current' || result.revision !== revision || result.settlements.length !== rows.length)
    return null;
  const next = rows.slice();
  for (const [index, row] of rows.entries()) {
    const status = result.settlements[index]!;
    if (row.status === 'settled') {
      if (
        status.status !== 'settled' ||
        status.settledAt !== row.settledAt ||
        status.statementOperations.base !== row.statementOperations.base ||
        status.statementOperations.quote !== row.statementOperations.quote
      )
        return null;
    } else if (status.status === 'settled') {
      next[index] = {
        ...row,
        status: 'settled',
        settledAt: status.settledAt,
        statementOperations: status.statementOperations,
      };
    }
  }
  return next;
}

export function useSpotSettlements(
  selected: Selection | null,
  search: MarketSearch,
  readAt: number | undefined,
  read: SettlementReader | undefined,
) {
  const { instrument, order, fills: cursor } = search;
  const page = useReceiptStatus(
    selected?.fills,
    readAt,
    ({ revision, fills }) =>
      !!revision &&
      !!instrument &&
      !!order &&
      selected?.instrument.instrumentId === instrument &&
      selected.order?.orderId === order &&
      selected.order.instrumentId === instrument &&
      fills.some((row) => row.status === 'pending'),
    read &&
      (async (current, signal) => {
        const { revision } = current;
        if (!instrument || !order || !revision) return null;
        const result = await read({ instrument, order, ...(cursor && { cursor }), revision }, signal);
        const fills = advance(current.fills, result, revision);
        return fills ? { ...current, fills } : null;
      }),
  );
  return page?.fills;
}

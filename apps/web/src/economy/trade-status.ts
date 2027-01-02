import { recordedTradeTerms, tradeTermsDigest, type TradeStatus } from './trade-terms';
import type { ItemViewData } from './native';
import { useReceiptStatus } from './receipt-status';

type Trade = NonNullable<ItemViewData['selected']>;
export type TradeReader = (tradeId: string, signal: AbortSignal) => Promise<TradeStatus>;

export function advancesSettlement(from: Trade['status'], to: Trade['status']) {
  if (from === to) return true;
  if (from === 'preparing') return ['committing', 'completed', 'aborting', 'aborted'].includes(to);
  return (from === 'committing' && to === 'completed') || (from === 'aborting' && to === 'aborted');
}

export function useTradeStatus(
  data: ItemViewData,
  receipt: string | undefined,
  readAt: number | undefined,
  read?: TradeReader,
) {
  const selected = useReceiptStatus(
    data.selected,
    readAt,
    (trade) => trade.tradeId === receipt && ['preparing', 'committing', 'aborting'].includes(trade.status),
    read &&
      (async (trade, signal) => {
        const result = await read(trade.tradeId, signal);
        if (
          result.kind !== 'current' ||
          result.tradeId !== trade.tradeId ||
          !advancesSettlement(trade.status, result.status) ||
          result.terms !== (await tradeTermsDigest(trade))
        )
          return null;
        return { ...trade, status: result.status };
      }),
  );
  if (!selected || selected.tradeId !== receipt) return data;
  const trades = data.trades.trades.map((row) =>
    row.tradeId === selected.tradeId &&
    recordedTradeTerms(row) === recordedTradeTerms(selected) &&
    advancesSettlement(row.status, selected.status)
      ? { ...row, status: selected.status }
      : row,
  );
  return { ...data, selected, trades: { ...data.trades, trades } };
}

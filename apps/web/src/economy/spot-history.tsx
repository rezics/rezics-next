import { m } from '../paraglide/messages.js';
import { formatEconomyAmount } from './amount';
import { MarketRecordTime } from './market-record-time';
import type { SpotViewData } from './native';

type Trades = NonNullable<SpotViewData['selected']>['trades']['trades'];

export function SpotHistory({ trades, locale }: { trades: Trades; locale: string }) {
  if (!trades.length) return <p className="text-muted-foreground">{m.economy_no_trades()}</p>;
  return (
    <table aria-labelledby="market-trades" className="w-full table-fixed text-sm tabular-nums">
      <thead className="border-b text-muted-foreground">
        <tr>
          <th scope="col" className="w-3/5 py-2 pe-2 text-start font-normal">
            {m.economy_settlement_time()}
          </th>
          <th scope="col" className="py-2 text-end font-normal">
            <span className="max-sm:sr-only">{m.economy_execution_price()}</span>
            <span className="sm:hidden" aria-hidden="true">
              {m.economy_spot_depth_price()}
            </span>
          </th>
          <th scope="col" className="py-2 ps-2 text-end font-normal">
            {m.economy_lots()}
          </th>
        </tr>
      </thead>
      <tbody className="divide-y">
        {trades.map((trade, index) => (
          <tr key={index}>
            <td className="py-2 pe-2">
              <MarketRecordTime time={trade.settledAt} locale={locale} />
            </td>
            <td className="py-2 text-end font-medium">{formatEconomyAmount(locale, trade.price)}</td>
            <td className="py-2 ps-2 text-end font-medium">{formatEconomyAmount(locale, trade.lots)}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

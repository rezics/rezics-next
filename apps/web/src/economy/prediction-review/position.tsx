import { NativeDisclosureSummary } from '@rezics/ui/native-disclosure';
import { IdentifierDetail, ResourceIdentifier } from '../../resource-identifier';
import { m } from '../../paraglide/messages.js';
import { WalletReceiptLink } from '../wallet-receipt-link';
import { formatEconomyAmount } from '../amount';
import { EconomyFacts, EconomySection, EconomyTime } from '../frame';
import type { PredictionViewData, SpotViewData } from '../native';

type SpotSelection = NonNullable<SpotViewData['selected']>;
type Side = NonNullable<PredictionViewData['position']>['side'];

/** Activity from the admitted reader for an instrument explicitly linked to this outcome. */
export type PredictionPositionActivity = Pick<SpotSelection, 'instrument' | 'quote' | 'order' | 'fills'> &
  Readonly<{ marketId: string; side: Side }>;

function outcome(side: Side) {
  return side === 'yes' ? m.economy_yes() : m.economy_no();
}

function QuotedLiquidity({
  activity,
  open,
  locale,
}: {
  activity: PredictionPositionActivity;
  open: boolean;
  locale: string;
}) {
  const { instrument, quote } = activity;
  const order = activity.order?.instrumentId === instrument.instrumentId ? activity.order : null;
  const settledBuys = order?.side === 'buy' ? activity.fills?.fills.filter((fill) => fill.status === 'settled') : null;
  const units = (value: string) => formatEconomyAmount(locale, value);
  // Spot prices already express quote units per lot. The tick constrains accepted prices.
  const bid = quote.bestBid === null ? m.economy_empty_bid() : units(quote.bestBid);
  const ask = quote.bestAsk === null ? m.economy_empty_ask() : units(quote.bestAsk);
  const latest = quote.latestTrade;
  const operations = settledBuys?.map((fill) => fill.statementOperations.quote);

  return (
    <>
      <EconomyFacts
        entries={[
          [m.economy_side(), outcome(activity.side)],
          [m.economy_best_bid(), open ? bid : m.economy_prediction_closed()],
          [m.economy_best_ask(), open ? ask : m.economy_prediction_closed()],
          [m.economy_latest_trade(), latest ? units(latest.price) : m.economy_no_trades()],
          ...(order ? [[m.economy_order_lots_left(), units(order.remainingLots)] as const] : []),
        ]}
      />
      <p className="text-sm text-muted-foreground">{m.economy_price_units({ asset: instrument.quoteAssetId })}</p>
      {!!settledBuys?.length && (
        <ul aria-label={m.economy_your_fills()} className="divide-y">
          {settledBuys.map((fill) => (
            <li key={fill.statementOperations.quote} className="space-y-2 py-3">
              <div className="flex flex-wrap items-baseline gap-x-2 text-sm">
                <span className="font-medium">{m.economy_settlement_time()}</span>
                <span className="text-muted-foreground">
                  <EconomyTime time={fill.settledAt} locale={locale} />
                </span>
                <ResourceIdentifier
                  value={fill.statementOperations.quote}
                  label={m.economy_statement_operation()}
                  peers={operations}
                  locale={locale}
                />
              </div>
              <EconomyFacts
                entries={[
                  [m.economy_execution_price(), units(fill.price)],
                  [m.economy_lots(), units(fill.lots)],
                  [
                    m.economy_prediction_basis(),
                    m.economy_amount_and_asset({
                      amount: units((BigInt(fill.quoteUnits) + BigInt(fill.quoteFeeUnits)).toString()),
                      asset: instrument.quoteAssetId,
                    }),
                  ],
                ]}
              />
            </li>
          ))}
        </ul>
      )}
    </>
  );
}

export function PredictionPositionReview({
  market,
  locale,
  canReadWallet,
}: {
  market: Pick<PredictionViewData, 'position' | 'assetId' | 'resolution'>;
  locale: string;
  canReadWallet?: boolean | undefined;
}) {
  const { position } = market;
  const marketUnits = (amount: string) =>
    m.economy_amount_and_asset({ amount: formatEconomyAmount(locale, amount), asset: market.assetId });
  const transactions: [string, string][] = [];
  if (position) transactions.push([m.economy_prediction_allocation(), position.allocationTransactionId]);
  if (position?.result) {
    transactions.push([m.economy_prediction_terminal_transaction(), position.result.terminalTransactionId]);
    if (position.result.payoutTransactionId)
      transactions.push([m.economy_prediction_payout_transaction(), position.result.payoutTransactionId]);
  }

  return (
    <EconomySection title={m.economy_prediction_your_position()}>
      {position ? (
        <>
          <EconomyFacts
            entries={[
              [m.economy_side(), outcome(position.side)],
              [m.economy_prediction_stake(), marketUnits(position.stake)],
            ]}
          />
          {position.result ? (
            <EconomyFacts
              entries={[
                [m.economy_status(), m.economy_settled()],
                [m.economy_prediction_returned(), marketUnits(position.result.returnedUnits)],
                [m.economy_prediction_paid(), marketUnits(position.result.paidUnits)],
              ]}
            />
          ) : (
            <p role="status" className="text-muted-foreground">
              {market.resolution ? m.economy_settlement_pending() : m.economy_prediction_stake_held()}
            </p>
          )}
          {canReadWallet && (
            <div className="flex flex-wrap items-center gap-x-4 text-sm">
              {transactions.map(([label, id]) => (
                <WalletReceiptLink key={label} locale={locale} asset={market.assetId} transaction={id} label={label} />
              ))}
            </div>
          )}
          <details className="space-y-2 text-sm">
            <NativeDisclosureSummary className="ui-control cursor-pointer font-medium">
              {m.economy_transaction_references()}
            </NativeDisclosureSummary>
            <dl className="grid min-w-0 gap-3">
              {position.result && (
                <IdentifierDetail label={m.economy_trade_receipt()} value={position.result.receiptId} locale={locale} />
              )}
              {transactions.map(([label, id]) => (
                <IdentifierDetail key={label} label={label} value={id} locale={locale} />
              ))}
            </dl>
          </details>
        </>
      ) : (
        <p className="text-muted-foreground">{m.economy_prediction_no_position()}</p>
      )}
    </EconomySection>
  );
}

export function PredictionLiquidity({
  activity,
  open,
  locale,
}: {
  activity: PredictionPositionActivity | undefined;
  open: boolean;
  locale: string;
}) {
  return (
    <EconomySection title={m.economy_prediction_liquidity()}>
      {activity ? (
        <QuotedLiquidity activity={activity} open={open} locale={locale} />
      ) : (
        <p className="text-sm text-muted-foreground">{m.economy_prediction_liquidity_unavailable()}</p>
      )}
    </EconomySection>
  );
}

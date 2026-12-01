import { m } from '../../paraglide/messages.js';
import { walletStatementEntryHref } from '../address';
import { formatEconomyAmount } from '../amount';
import { EconomyFacts, EconomyLink, EconomySection, EconomyTime } from '../frame';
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
  const price = (ticks: string) => units((BigInt(ticks) * BigInt(instrument.quoteUnitsPerPriceTick)).toString());
  const bid = quote.bestBid === null ? m.economy_empty_bid() : price(quote.bestBid);
  const ask = quote.bestAsk === null ? m.economy_empty_ask() : price(quote.bestAsk);
  const latest = quote.latestTrade;

  return (
    <>
      <EconomyFacts
        entries={[
          [m.economy_side(), outcome(activity.side)],
          [m.economy_best_bid(), open ? bid : m.economy_prediction_closed()],
          [m.economy_best_ask(), open ? ask : m.economy_prediction_closed()],
          [m.economy_latest_trade(), latest ? price(latest.price) : m.economy_no_trades()],
          ...(order ? [[m.economy_order_lots_left(), units(order.remainingLots)] as const] : []),
        ]}
      />
      <p className="text-sm text-muted-foreground">{m.economy_price_units({ asset: instrument.quoteAssetId })}</p>
      {!!settledBuys?.length && (
        <ul aria-label={m.economy_your_fills()} className="divide-y">
          {settledBuys.map((fill) => (
            <li key={fill.statementOperations.quote} className="py-3">
              <EconomyFacts
                entries={[
                  [m.economy_execution_price(), price(fill.price)],
                  [m.economy_lots(), units(fill.lots)],
                  [
                    m.economy_prediction_basis(),
                    m.economy_amount_and_asset({
                      amount: units((BigInt(fill.quoteUnits) + BigInt(fill.quoteFeeUnits)).toString()),
                      asset: instrument.quoteAssetId,
                    }),
                  ],
                  [m.economy_settlement_time(), <EconomyTime time={fill.settledAt} locale={locale} />],
                  [m.economy_statement_operation(), <code>{fill.statementOperations.quote}</code>],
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
  activity,
  locale,
  canReadWallet,
}: {
  market: Pick<PredictionViewData, 'position' | 'assetId' | 'resolution' | 'state'>;
  activity?: PredictionPositionActivity | undefined;
  locale: string;
  canReadWallet?: boolean | undefined;
}) {
  const { position } = market;
  const marketUnits = (amount: string) =>
    m.economy_amount_and_asset({ amount: formatEconomyAmount(locale, amount), asset: market.assetId });
  const transaction = (id: string) =>
    canReadWallet ? (
      <EconomyLink href={walletStatementEntryHref(locale, market.assetId, id)}>{id}</EconomyLink>
    ) : (
      <code>{id}</code>
    );

  return (
    <div className="min-w-0 space-y-4">
      <EconomySection title={m.economy_prediction_your_position()}>
        {position ? (
          <>
            <EconomyFacts
              entries={[
                [m.economy_side(), outcome(position.side)],
                [m.economy_prediction_stake(), marketUnits(position.stake)],
                [m.economy_prediction_allocation(), transaction(position.allocationTransactionId)],
              ]}
            />
            {position.result ? (
              <EconomyFacts
                entries={[
                  [m.economy_status(), m.economy_settled()],
                  [m.economy_prediction_returned(), marketUnits(position.result.returnedUnits)],
                  [m.economy_prediction_paid(), marketUnits(position.result.paidUnits)],
                  [m.economy_trade_receipt(), <code>{position.result.receiptId}</code>],
                  [m.economy_prediction_terminal_transaction(), transaction(position.result.terminalTransactionId)],
                  ...(position.result.payoutTransactionId
                    ? [
                        [
                          m.economy_prediction_payout_transaction(),
                          transaction(position.result.payoutTransactionId),
                        ] as const,
                      ]
                    : []),
                ]}
              />
            ) : (
              <p role="status" className="text-muted-foreground">
                {market.resolution ? m.economy_settlement_pending() : m.economy_prediction_stake_held()}
              </p>
            )}
          </>
        ) : (
          <p className="text-muted-foreground">{m.economy_prediction_no_position()}</p>
        )}
      </EconomySection>
      <EconomySection title={m.economy_prediction_liquidity()}>
        {activity ? (
          <QuotedLiquidity activity={activity} open={market.state === 'open'} locale={locale} />
        ) : (
          <p className="text-sm text-muted-foreground">{m.economy_prediction_liquidity_unavailable()}</p>
        )}
      </EconomySection>
    </div>
  );
}

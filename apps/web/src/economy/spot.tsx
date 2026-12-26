import { identityPeers } from '@rezics/ui/short-identifier';
import { WalletReceiptLink } from './wallet-receipt-link';
import { Button } from '@rezics/ui/shadcn/button';
import { useId, useRef, useState } from 'react';
import { m } from '../paraglide/messages.js';
import { economyHref, marketPages, spotOrdersHref, type MarketSearch } from './address';
import { formatEconomyAmount } from './amount';
import type { CommandOutcome } from './commands';
import { EconomyFacts, EconomyLink, EconomySection, EconomyTime, economyTimeText, PageMoves } from './frame';
import type { EconomyAdmission, SpotViewData } from './native';
import { CommandStatus, SpotOrderForm, type SubmitEconomyCommand } from './spot-order-form';

type Selection = NonNullable<SpotViewData['selected']>;
type Order = NonNullable<Selection['order']>;
type Fill = NonNullable<Selection['fills']>['fills'][number];
type Instrument = Selection['instrument'];
type Quote = Selection['quote'];

function SpotDepthSide({
  title,
  empty,
  levels,
  locale,
  unitsId,
}: {
  title: string;
  empty: string;
  levels: Quote['bids'];
  locale: string;
  unitsId: string;
}) {
  return (
    <table aria-describedby={unitsId} className="w-full min-w-0 table-fixed text-sm">
      <caption className="pb-2 text-start font-semibold">{title}</caption>
      <thead className="border-b text-muted-foreground">
        <tr>
          <th scope="col" className="w-2/5 py-1.5 pe-2 text-start font-normal">
            {m.economy_spot_depth_price()}
          </th>
          <th scope="col" className="py-1.5 text-end font-normal">
            {m.economy_spot_depth_remaining_lots()}
          </th>
        </tr>
      </thead>
      <tbody className="divide-y">
        {levels.length === 0 ? (
          <tr>
            <td colSpan={2} className="py-2 text-muted-foreground">
              {empty}
            </td>
          </tr>
        ) : (
          levels.map(({ price, remainingLots }) => (
            <tr key={price} className="tabular-nums">
              <td className="wrap-anywhere py-1.5 pe-2 align-top">{formatEconomyAmount(locale, price)}</td>
              <td className="wrap-anywhere py-1.5 text-end align-top">{formatEconomyAmount(locale, remainingLots)}</td>
            </tr>
          ))
        )}
      </tbody>
    </table>
  );
}

function SpotDepth({ quote, quoteAssetId, locale }: { quote: Quote; quoteAssetId: string; locale: string }) {
  const titleId = useId();
  const unitsId = useId();
  return (
    <section aria-labelledby={titleId} className="space-y-2 border-t pt-3">
      <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
        <h3 id={titleId} className="font-semibold">
          {m.economy_spot_depth_heading()}
        </h3>
        <p className="wrap-anywhere text-sm text-muted-foreground tabular-nums">
          {m.economy_spot_depth_revision({ revision: formatEconomyAmount(locale, quote.revision) })}
        </p>
      </div>
      <p id={unitsId} className="wrap-anywhere text-sm text-muted-foreground">
        {m.economy_price_units({ asset: quoteAssetId })}
      </p>
      <div className="grid items-start gap-4 sm:grid-cols-2">
        <SpotDepthSide
          title={m.economy_spot_depth_bids()}
          empty={m.economy_empty_bid()}
          levels={quote.bids}
          locale={locale}
          unitsId={unitsId}
        />
        <SpotDepthSide
          title={m.economy_spot_depth_asks()}
          empty={m.economy_empty_ask()}
          levels={quote.asks}
          locale={locale}
          unitsId={unitsId}
        />
      </div>
    </section>
  );
}

function orderState(order: Order) {
  switch (order.status) {
    case 'matching':
      return m.economy_matching();
    case 'resting':
      return order.lots === order.remainingLots ? m.economy_resting() : m.economy_partially_filled();
    case 'filled':
      return m.economy_filled();
    case 'cancelled':
      return m.economy_cancelled();
  }
}

function MarketMoves({
  search,
  name,
  next,
  locale,
}: {
  search: MarketSearch;
  name: 'instruments' | 'orders' | 'fills' | 'trades';
  next: string | null;
  locale: string;
}) {
  const sections = {
    instruments: { id: 'market-instruments', title: m.economy_instruments() },
    orders: { id: 'market-orders', title: m.economy_your_orders() },
    fills: { id: 'market-order', title: m.economy_your_fills() },
    trades: { id: 'market-trades', title: m.economy_settled_trades() },
  };
  return <PageMoves locale={locale} section={sections[name]} {...marketPages(search, name, next)} />;
}

function CancelOrder({
  instrument,
  order,
  submit,
  refresh,
}: {
  instrument: string;
  order: string;
  submit: SubmitEconomyCommand;
  refresh: () => void;
}) {
  const [status, setStatus] = useState<CommandOutcome['kind'] | null>(null);
  const [sending, setSending] = useState(false);
  const inFlight = useRef(false);

  async function cancel() {
    if (inFlight.current) return;
    inFlight.current = true;
    setSending(true);
    const result = await submit({ kind: 'cancel', instrument, order });
    setStatus(result.kind);
    setSending(false);
    inFlight.current = false;
    if (result.kind === 'accepted') refresh();
  }

  return (
    <div className="space-y-2">
      <Button className="ui-control-sm" size="sm" variant="outline" onClick={() => void cancel()} disabled={sending}>
        {sending ? m.economy_sending() : m.economy_cancel_order()}
      </Button>
      <CommandStatus status={status} />
    </div>
  );
}

function OrderFill({
  fill,
  instrument,
  peers,
  wallet,
  locale,
}: {
  fill: Fill;
  instrument: Instrument;
  peers: ReadonlyMap<string, readonly string[]>;
  wallet: boolean;
  locale: string;
}) {
  const units = (value: string) => formatEconomyAmount(locale, value);
  return (
    <div className="space-y-2 py-3">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
        <span className="font-semibold">
          {fill.status === 'settled' ? m.economy_settled() : m.economy_settlement_pending()}
        </span>
        {fill.status === 'settled' && (
          <span className="text-muted-foreground">
            <EconomyTime time={fill.settledAt} locale={locale} />
          </span>
        )}
      </div>
      <EconomyFacts
        entries={[
          [m.economy_execution_price(), units(fill.price)],
          [m.economy_lots(), units(fill.lots)],
          [m.economy_asset_minor_units({ asset: instrument.baseAssetId }), units(fill.baseUnits)],
          [m.economy_asset_minor_units({ asset: instrument.quoteAssetId }), units(fill.quoteUnits)],
          [m.economy_fee_units({ asset: instrument.quoteAssetId }), units(fill.quoteFeeUnits)],
        ]}
      />
      {wallet && fill.status === 'settled' && (
        <div className="flex flex-wrap gap-x-4 gap-y-2 text-sm">
          {(['base', 'quote'] as const).map((leg) => {
            const asset = leg === 'base' ? instrument.baseAssetId : instrument.quoteAssetId;
            const operation = fill.statementOperations[leg];
            return (
              <WalletReceiptLink
                key={leg}
                locale={locale}
                asset={asset}
                transaction={operation}
                peers={peers.get(operation)}
                label={m.economy_statement_asset({ asset })}
              />
            );
          })}
        </div>
      )}
    </div>
  );
}

export function SpotView({
  data,
  search,
  locale,
  subject,
  admission,
  submit,
  refresh,
  readAccepted,
}: {
  data: SpotViewData;
  search: MarketSearch;
  locale: string;
  subject: string;
  admission: EconomyAdmission;
  submit: SubmitEconomyCommand;
  refresh: () => void;
  readAccepted: (instrument: string, order: string) => void;
}) {
  const { selected, directory } = data;
  const { fills: _fillPosition, ...orderSearch } = search;
  const units = (value: string) => formatEconomyAmount(locale, value);
  const fillPeers = identityPeers(
    selected?.fills?.fills.flatMap((fill) =>
      fill.status === 'settled' ? (['base', 'quote'] as const).map((leg) => ({ fill, leg })) : [],
    ) ?? [],
    ({ fill, leg }) => fill.statementOperations[leg],
    ({ fill, leg }) => [
      leg,
      economyTimeText(fill.settledAt, locale),
      units(fill.price),
      units(fill.lots),
      units(fill.baseUnits),
      units(fill.quoteUnits),
      units(fill.quoteFeeUnits),
    ],
  );
  const detail = selected?.order && selected.fills && (
    <EconomySection
      id="market-order"
      title={m.economy_order_title({
        sequence: units(selected.order.sequence),
        side: selected.order.side === 'buy' ? m.economy_buy() : m.economy_sell(),
      })}
    >
      <EconomyLink href={spotOrdersHref(locale, search, selected.instrument.instrumentId)}>
        {m.economy_your_orders()}
      </EconomyLink>
      <EconomyFacts
        entries={[
          [m.economy_status(), orderState(selected.order)],
          [m.economy_limit_price(), units(selected.order.price)],
          [
            m.economy_order_lots_left(),
            m.economy_order_remaining({
              remaining: units(selected.order.remainingLots),
              total: units(selected.order.lots),
            }),
          ],
        ]}
      />
      {admission.cancel && selected.order.status === 'resting' && (
        <CancelOrder
          key={selected.order.orderId}
          instrument={selected.instrument.instrumentId}
          order={selected.order.orderId}
          submit={submit}
          refresh={refresh}
        />
      )}
      <h3 className="font-semibold">{m.economy_your_fills()}</h3>
      {selected.fills.fills.length ? (
        <ol className="divide-y">
          {selected.fills.fills.map((fill, index) => (
            <li key={index}>
              <OrderFill
                fill={fill}
                instrument={selected.instrument}
                peers={fillPeers}
                wallet={admission.wallet}
                locale={locale}
              />
            </li>
          ))}
        </ol>
      ) : (
        <p className="text-muted-foreground">{m.economy_no_fills()}</p>
      )}
      <MarketMoves name="fills" locale={locale} search={search} next={selected.fills.next} />
    </EconomySection>
  );
  const orders = selected && (
    <EconomySection id="market-orders" title={m.economy_your_orders()}>
      {selected.orders.orders.length ? (
        <ul className="divide-y">
          {selected.orders.orders.map((order) => (
            <li key={order.orderId} className="space-y-1 py-3 text-sm">
              <EconomyLink
                current={order.orderId === selected.order?.orderId}
                href={economyHref(locale, {
                  kind: 'market',
                  search: { ...orderSearch, instrument: order.instrumentId, order: order.orderId },
                })}
              >
                {m.economy_order_title({
                  sequence: units(order.sequence),
                  side: order.side === 'buy' ? m.economy_buy() : m.economy_sell(),
                })}
              </EconomyLink>
              <div className="text-muted-foreground">
                {orderState(order)} ·{' '}
                {m.economy_order_remaining({ remaining: units(order.remainingLots), total: units(order.lots) })}
              </div>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-muted-foreground">{m.economy_no_orders()}</p>
      )}
      <MarketMoves
        name="orders"
        locale={locale}
        search={{ ...search, instrument: selected.instrument.instrumentId }}
        next={selected.orders.next}
      />
    </EconomySection>
  );
  return (
    <>
      {detail && (
        <div className="grid items-start gap-8 @4xl:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
          {detail}
          {orders}
        </div>
      )}
      {selected && !detail && (
        <div className="flex flex-wrap gap-x-5 text-sm [&_a]:inline-flex [&_a]:min-h-9 [&_a]:items-center @4xl:hidden">
          {admission.place && <EconomyLink href="#market-new-order">{m.economy_new_order()}</EconomyLink>}
          <EconomyLink href="#market-orders">{m.economy_your_orders()}</EconomyLink>
          <EconomyLink href="#market-trades">{m.economy_settled_trades()}</EconomyLink>
        </div>
      )}
      {(!selected ||
        directory.instruments.length > 1 ||
        directory.next ||
        search.instruments ||
        directory.instruments[0]?.instrumentId !== selected.instrument.instrumentId) && (
        <EconomySection id="market-instruments" title={m.economy_instruments()}>
          {directory.instruments.length ? (
            <ul className="flex flex-wrap gap-x-5 gap-y-2 text-sm [&_a]:inline-flex [&_a]:min-h-9 [&_a]:items-center">
              {directory.instruments.map((instrument) => (
                <li key={instrument.instrumentId}>
                  <EconomyLink
                    current={selected?.instrument.instrumentId === instrument.instrumentId}
                    href={economyHref(locale, {
                      kind: 'market',
                      search: {
                        ...(search.instruments ? { instruments: search.instruments } : {}),
                        instrument: instrument.instrumentId,
                      },
                    })}
                  >
                    {m.economy_pair({ base: instrument.baseAssetId, quote: instrument.quoteAssetId })}
                  </EconomyLink>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-muted-foreground">{m.economy_no_instruments()}</p>
          )}
          <MarketMoves name="instruments" locale={locale} search={search} next={directory.next} />
        </EconomySection>
      )}
      {selected && (
        <>
          <div
            className={
              admission.place ? 'grid items-start gap-8 @4xl:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]' : 'min-w-0'
            }
          >
            <EconomySection
              title={m.economy_pair({ base: selected.instrument.baseAssetId, quote: selected.instrument.quoteAssetId })}
            >
              <dl className="grid grid-cols-3 gap-3">
                {[
                  [
                    m.economy_best_bid(),
                    selected.quote.bestBid ? units(selected.quote.bestBid) : m.economy_empty_bid(),
                  ],
                  [
                    m.economy_best_ask(),
                    selected.quote.bestAsk ? units(selected.quote.bestAsk) : m.economy_empty_ask(),
                  ],
                  [
                    m.economy_latest_trade(),
                    selected.quote.latestTrade ? units(selected.quote.latestTrade.price) : m.economy_no_trades(),
                  ],
                ].map(([label, value]) => (
                  <div key={label} className="min-w-0">
                    <dt className="text-sm text-muted-foreground">{label}</dt>
                    <dd className="mt-1 font-semibold tracking-tight tabular-nums sm:text-lg">{value}</dd>
                  </div>
                ))}
              </dl>
              <EconomyFacts
                entries={[
                  [
                    m.economy_units_per_lot({ asset: selected.instrument.baseAssetId }),
                    units(selected.instrument.baseUnitsPerLot),
                  ],
                  [m.economy_maker_fee(), m.economy_basis_points({ units: units(selected.instrument.makerFeeBps) })],
                  [m.economy_taker_fee(), m.economy_basis_points({ units: units(selected.instrument.takerFeeBps) })],
                ]}
              />
              <SpotDepth quote={selected.quote} quoteAssetId={selected.instrument.quoteAssetId} locale={locale} />
            </EconomySection>
            {admission.place && (
              <EconomySection id="market-new-order" title={m.economy_new_order()}>
                <SpotOrderForm
                  key={JSON.stringify([selected.instrument.instrumentId, selected.instrument.policyVersion])}
                  instrument={selected.instrument}
                  subject={subject}
                  locale={locale}
                  submit={submit}
                  readAccepted={(order) => readAccepted(selected.instrument.instrumentId, order)}
                />
              </EconomySection>
            )}
          </div>
          <div className={detail ? 'min-w-0' : 'grid items-start gap-8 @4xl:grid-cols-2'}>
            {!detail && orders}
            <EconomySection id="market-trades" title={m.economy_settled_trades()}>
              {selected.trades.trades.length ? (
                <ul className="divide-y">
                  {selected.trades.trades.map((trade, index) => (
                    <li className="py-3" key={index}>
                      <EconomyFacts
                        entries={[
                          [m.economy_settlement_time(), <EconomyTime time={trade.settledAt} locale={locale} />],
                          [m.economy_execution_price(), units(trade.price)],
                          [m.economy_lots(), units(trade.lots)],
                        ]}
                      />
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-muted-foreground">{m.economy_no_trades()}</p>
              )}
              <MarketMoves
                name="trades"
                locale={locale}
                search={{ ...search, instrument: selected.instrument.instrumentId }}
                next={selected.trades.next}
              />
            </EconomySection>
          </div>
        </>
      )}
    </>
  );
}

import { identityPeers, shortenIdentifier } from '@rezics/ui/short-identifier';
import { BuyerHistoryScope, OrderReference, buyerHistoryIdentities } from './buyer-history-identity';
import { BuyerHistoryControls } from './buyer-history-controls';
import type { BuyerHistoryNavigation } from './buyer-history-visit';
import { purchaseHistoryHref, type PurchaseHistoryPosition } from './purchase-return';
import { BuyerDirectory } from './buyer-layout';
import { ArrowRight, CircleCheck, CircleX, Clock, CircleHelp } from 'lucide-react';
import { ContentItem } from '@rezics/ui/content-item';
import { EmptyState } from '@rezics/ui/empty-state';
import { m } from '../paraglide/messages.js';
import type { BuyerOrder, BuyerOrderPage } from './orders';
import { formatMinorAmount } from './money';
import { recordedMoneyUnit, recordedTaxBehavior } from './money-schema';

function price(order: BuyerOrder, locale: string): string {
  return (
    formatMinorAmount(locale, order.currency, order.unitAmountMinor, recordedMoneyUnit(order), 'summary') ??
    m.statements_amount_unavailable()
  );
}

function settlementLabel(settlement: BuyerOrder['settlement']): string {
  if (settlement === 'paid') return m.orders_status_paid();
  if (settlement === 'failed') return m.orders_status_failed();
  if (settlement === 'pending') return m.orders_status_pending();
  return m.rw_buyer_payment_unknown();
}

function entitlementLabel(order: BuyerOrder): string {
  if (order.entitlementId) return m.orders_entitlement_recorded();
  if (order.settlement === 'pending' || order.settlement === 'unknown') return m.orders_entitlement_pending();
  return m.orders_entitlement_none();
}

export function OrdersPage({
  page,
  locale,
  history = {},
  navigation,
}: {
  page: BuyerOrderPage;
  locale: string;
  navigation?: BuyerHistoryNavigation | undefined;
  history?: PurchaseHistoryPosition;
}) {
  const placed = new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeStyle: 'short' });
  const identities = buyerHistoryIdentities(page.orders, (order) => order.title);
  const rows = page.orders.map((order, index) => ({
    order,
    identity: identities[index]!,
    time: placed.format(new Date(order.createdAt)),
    status: settlementLabel(order.settlement),
    amount: price(order, locale),
    access: entitlementLabel(order),
  }));
  const peers = identityPeers(
    rows,
    ({ order }) => order.id,
    ({ order, identity, time, status, amount, access }) => [
      order.title,
      identity.name,
      time,
      status,
      amount,
      order.currency,
      recordedTaxBehavior(order) === 'exclusive',
      access,
    ],
  );
  const records =
    page.orders.length === 0 ? (
      <EmptyState
        density="compact"
        title={history.ordersCursor || page.next ? m.orders_page_empty() : m.orders_empty()}
      />
    ) : (
      <ul className="min-w-0 divide-y">
        {rows.map(({ order, identity, time, status, amount, access }) => {
          const paid = order.settlement === 'paid';
          const failed = order.settlement === 'failed';
          const Icon = paid ? CircleCheck : failed ? CircleX : order.settlement === 'pending' ? Clock : CircleHelp;
          const action = paid ? m.order_receipt() : failed ? m.orders_details() : m.orders_check_status();
          const matches = peers.get(order.id);
          const reference = matches && m.order_reference() + ' ' + shortenIdentifier(order.id, matches);
          return (
            <ContentItem
              key={order.id}
              title={order.title}
              primaryLinkDataSlot="order-receipt"
              primaryLinkLabel={[order.title, identity.name, status, time, amount, access, reference, action]
                .filter(Boolean)
                .join(' · ')}
              headingLevel={2}
              href={purchaseHistoryHref(locale, `orders/${order.id}`, history)}
              className="wrap-anywhere [&_[data-content-item-slot=trailing]]:pointer-events-none [&_[data-content-item-slot=trailing]]:w-full"
              data-order-row
              data-order-id={order.id}
              data-settlement={order.settlement}
              data-entitlement={order.entitlementId ?? ''}
              context={
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-muted-foreground">
                  <span className="inline-flex items-center gap-1.5 font-semibold text-foreground">
                    <Icon aria-hidden size={16} className={failed ? 'text-destructive' : undefined} />
                    <span className="sr-only">{m.orders_status_label()}</span>
                    <span>{status}</span>
                  </span>
                  <time dateTime={order.createdAt}>
                    <span className="sr-only">{m.order_ordered_at()}</span>
                    {time}
                  </time>
                  {matches && <OrderReference value={order.id} peers={matches} />}
                </div>
              }
              metadata={
                <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-muted-foreground">
                  <BuyerHistoryScope identity={identity} />
                  <span>{access}</span>
                </div>
              }
              trailing={
                <div className="flex w-full min-w-0 flex-wrap items-center justify-between gap-x-4 gap-y-1 @min-[40rem]/content-item:max-w-64 @min-[40rem]/content-item:flex-col @min-[40rem]/content-item:items-end @min-[40rem]/content-item:text-end">
                  <div className="text-xs text-muted-foreground">
                    <div className="flex flex-wrap items-baseline gap-x-2 @min-[40rem]/content-item:justify-end">
                      <strong className="text-lg font-semibold tabular-nums text-foreground">{amount}</strong>
                      {order.currency.toUpperCase()}
                    </div>
                    {m.order_recorded_price()} ·{' '}
                    {recordedTaxBehavior(order) === 'exclusive' ? m.commerce_before_tax() : m.commerce_tax_unknown()}
                  </div>
                  <span className="inline-flex items-center gap-2 py-1 text-sm font-medium">
                    {action}
                    <ArrowRight aria-hidden size={16} />
                  </span>
                </div>
              }
            />
          );
        })}
      </ul>
    );
  const repeat = page.orders.length >= 5;
  const controls = (footer = false) => (
    <BuyerHistoryControls
      list="orders"
      locale={locale}
      history={history}
      footer={footer}
      next={page.next}
      navigation={navigation}
      label={m.orders_pagination()}
    />
  );
  return (
    <BuyerDirectory list="orders" locale={locale} history={history}>
      {controls()}
      {records}
      {repeat && controls(true)}
      <p className="sr-only" role="status">
        {m.buyer_history_ready()}
      </p>
    </BuyerDirectory>
  );
}

import { historyScopes } from './offer-identity';
import { BuyerHistoryControls } from './buyer-history-controls';
import type { BuyerHistoryNavigation } from './buyer-history-visit';
import { purchaseHistoryHref, type PurchaseHistoryPosition } from './purchase-return';
import { BuyerDirectory } from './buyer-layout';
import { Badge } from '@rezics/ui/shadcn/badge';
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
  continuation = false,
  history = {},
  navigation,
}: {
  page: BuyerOrderPage;
  locale: string;
  continuation?: boolean;
  navigation?: BuyerHistoryNavigation | undefined;
  history?: PurchaseHistoryPosition;
}) {
  const placed = new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeStyle: 'short' });
  const scopes = historyScopes(page.orders, (order) => order.title);
  const records =
    page.orders.length === 0 ? (
      <EmptyState density="compact" title={continuation || page.next ? m.orders_page_empty() : m.orders_empty()} />
    ) : (
      <ul className="min-w-0 divide-y">
        {page.orders.map((order, index) => {
          const scope = scopes[index];
          const time = placed.format(new Date(order.createdAt));
          const status = settlementLabel(order.settlement);
          return (
            <ContentItem
              key={order.id}
              title={order.title}
              primaryLinkLabel={[order.title, scope, status, time].filter(Boolean).join(' · ')}
              headingLevel={2}
              href={purchaseHistoryHref(locale, `orders/${order.id}`, history)}
              className="wrap-anywhere"
              data-order-row
              data-order-id={order.id}
              data-settlement={order.settlement}
              data-entitlement={order.entitlementId ?? ''}
              trailing={
                <p className="min-w-0 flex flex-wrap items-baseline gap-x-3 gap-y-1 text-lg tabular-nums @min-[40rem]/content-item:max-w-56 @min-[40rem]/content-item:flex-col @min-[40rem]/content-item:items-end @min-[40rem]/content-item:text-end">
                  <span className="text-xs text-muted-foreground">{m.order_recorded_price()}</span>
                  <strong className="font-semibold">{price(order, locale)}</strong>
                  <span className="block text-xs font-normal leading-relaxed text-muted-foreground">
                    {order.currency.toUpperCase()} ·{' '}
                    {recordedTaxBehavior(order) === 'exclusive' ? m.commerce_before_tax() : m.commerce_tax_unknown()}
                  </span>
                </p>
              }
              metadata={
                <div className="space-y-1">
                  {scope && <p className="text-sm">{scope}</p>}
                  <dl className="flex min-w-0 flex-wrap items-baseline gap-x-5 gap-y-2 text-sm [&>div]:flex [&>div]:flex-wrap [&>div]:items-baseline [&>div]:gap-x-1.5 [&_dd]:text-foreground">
                    <div>
                      <dt className="sr-only">{m.orders_status_label()}</dt>
                      <dd className="min-w-0">
                        <Badge
                          variant={order.settlement === 'paid' ? 'secondary' : 'outline'}
                          className="h-auto max-w-full whitespace-normal"
                        >
                          {status}
                        </Badge>
                      </dd>
                    </div>
                    <div>
                      <dt className="sr-only">{m.orders_entitlement_label()}</dt>
                      <dd className="min-w-0">{entitlementLabel(order)}</dd>
                    </div>
                    <div>
                      <dt className="sr-only">{m.order_ordered_at()}</dt>
                      <dd className="min-w-0">
                        <time dateTime={order.createdAt}>{time}</time>
                      </dd>
                    </div>
                  </dl>
                </div>
              }
            />
          );
        })}
      </ul>
    );
  return (
    <BuyerDirectory list="orders" locale={locale} history={history}>
      {records}
      <BuyerHistoryControls
        list="orders"
        locale={locale}
        history={history}
        continuation={continuation}
        next={page.next}
        navigation={navigation}
        label={m.orders_pagination()}
      />
      <p className="sr-only" role="status">
        {m.buyer_history_ready()}
      </p>
    </BuyerDirectory>
  );
}

import { BuyerHistoryControls } from './buyer-history-controls';
import type { BuyerHistoryNavigation } from './buyer-history-visit';
import { purchaseHistoryHref, type PurchaseHistoryPosition } from './purchase-return';
import { OrderHistoryDirectoryFrame } from './order-history-workspace';
import { buttonVariants } from '@rezics/ui/shadcn/button';
import { PageHeading } from '../shell/page-heading';
import { ContentItem } from '@rezics/ui/content-item';
import { Empty, EmptyDescription, EmptyHeader, EmptyTitle } from '@rezics/ui/shadcn/empty';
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
  return m.orders_status_unknown();
}

function entitlementLabel(order: BuyerOrder): string {
  if (order.entitlementId) return m.orders_entitlement_recorded();
  if (order.settlement === 'pending' || order.settlement === 'unknown') return m.orders_entitlement_pending();
  return m.orders_entitlement_none();
}

/** A document navigation makes the choice explicit and reloads with current reader authority. */
export function OrderHistoryAddressPage({ locale, history }: { locale: string; history: PurchaseHistoryPosition }) {
  return (
    <section className="max-w-4xl space-y-6" aria-labelledby="buyer-orders-address-heading">
      <PageHeading id="buyer-orders-address-heading">{m.buyer_orders_address_heading()}</PageHeading>
      <p>{m.buyer_orders_address_explanation()}</p>
      <a
        href={purchaseHistoryHref(locale, 'orders', { entitlementsCursor: history.entitlementsCursor })}
        className={buttonVariants({ variant: 'outline' })}
      >
        {m.buyer_orders_address_restart()}
      </a>
    </section>
  );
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
  const records =
    page.orders.length === 0 ? (
      <Empty className="border border-border">
        <EmptyHeader>
          <EmptyTitle>{continuation || page.next ? m.orders_page_empty() : m.orders_empty()}</EmptyTitle>
          <EmptyDescription>{m.orders_empty_hint()}</EmptyDescription>
        </EmptyHeader>
      </Empty>
    ) : (
      <ul className="divide-y rounded-xl border border-border bg-card text-card-foreground">
        {page.orders.map((order) => (
          <ContentItem
            key={order.id}
            title={order.title}
            headingLevel={2}
            href={purchaseHistoryHref(locale, `orders/${order.id}`, history)}
            data-order-row
            data-order-id={order.id}
            data-settlement={order.settlement}
            data-entitlement={order.entitlementId ?? ''}
            className="min-w-0 p-4"
            trailing={
              <p className="min-w-0 break-words text-lg font-semibold tabular-nums sm:max-w-56">
                <span className="sr-only">{m.order_recorded_price()}</span>
                <strong className="font-semibold">{price(order, locale)}</strong>
                <span className="block text-xs font-normal leading-relaxed text-muted-foreground">
                  {order.currency.toUpperCase()} ·{' '}
                  {recordedTaxBehavior(order) === 'exclusive' ? m.commerce_before_tax() : m.commerce_tax_unknown()}
                </span>
              </p>
            }
            metadata={
              <dl className="grid min-w-0 w-full grid-cols-[fit-content(42%)_minmax(0,1fr)] gap-x-3 gap-y-1 text-sm break-words">
                <dt className="text-muted-foreground">{m.orders_status_label()}</dt>
                <dd className="min-w-0 text-card-foreground">{settlementLabel(order.settlement)}</dd>
                <dt className="text-muted-foreground">{m.orders_entitlement_label()}</dt>
                <dd className="min-w-0 text-card-foreground">{entitlementLabel(order)}</dd>
                <dt className="text-muted-foreground">{m.order_ordered_at()}</dt>
                <dd className="min-w-0 text-card-foreground">
                  <time dateTime={order.createdAt}>
                    {new Intl.DateTimeFormat(locale, { dateStyle: 'medium' }).format(new Date(order.createdAt))}
                  </time>
                </dd>
              </dl>
            }
          />
        ))}
      </ul>
    );
  return (
    <OrderHistoryDirectoryFrame
      heading={m.orders_heading()}
      context={
        <p>
          <a
            href={purchaseHistoryHref(locale, 'entitlements', history)}
            className="inline-flex items-center text-primary underline underline-offset-4"
          >
            {m.entitlements_heading()}
          </a>
        </p>
      }
      records={records}
      controls={
        <BuyerHistoryControls
          list="orders"
          locale={locale}
          history={history}
          continuation={continuation}
          next={page.next}
          navigation={navigation}
          label={m.orders_pagination()}
        />
      }
      status={
        <p className="sr-only" role="status" aria-live="polite">
          {m.buyer_history_ready()}
        </p>
      }
    />
  );
}

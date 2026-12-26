import { ResourceIdentifier } from '../resource-identifier';
import { ResourceDetails } from '../resource-details';
import { m } from '../paraglide/messages.js';
import { BenefitReference } from './benefit-details';
import { formatMinorAmount } from './money';
import type { OrderPageData } from './order';

export function PurchaseAmountRow({
  label,
  value,
  emphasized = false,
}: {
  label: string;
  value: string;
  emphasized?: boolean;
}) {
  return (
    <div className="grid min-w-0 grid-cols-[minmax(0,1fr)_minmax(0,1fr)] items-baseline gap-x-4 py-3 wrap-anywhere">
      <dt className={emphasized ? 'font-medium text-foreground' : 'text-muted-foreground'}>{label}</dt>
      <dd className={emphasized ? 'text-lg font-semibold tabular-nums text-end' : 'tabular-nums text-end'}>{value}</dd>
    </div>
  );
}

/** Only known recorded units have a short form. Keep the exact amounts in the receipt evidence. */
export function ReceiptAmounts({ order, locale }: { order: OrderPageData; locale: string }) {
  const money = order.money;
  const charge = order.settlement === 'paid' ? money?.recordedCharge : null;
  const presentment = order.settlement === 'paid' ? money?.recordedPresentment : null;
  const priceLabel = money?.taxBehavior === 'exclusive' ? m.order_recorded_price_exclusive() : m.order_recorded_price();
  const references: { label: string; value: string }[] = [];
  function amount(
    label: string,
    source: { currency: string; moneyUnit: unknown },
    minor: number,
    showCurrency = false,
  ) {
    const { currency, moneyUnit } = source;
    const summary = formatMinorAmount(locale, currency, minor, moneyUnit, 'summary');
    const evidence = formatMinorAmount(locale, currency, minor, moneyUnit);
    const suffix = showCurrency && summary && summary !== evidence ? ` ${currency.toUpperCase()}` : '';
    if (evidence && evidence !== summary) references.push({ label, value: evidence + suffix });
    return summary && summary + suffix;
  }
  const price = money && amount(priceLabel, money, money.unitAmountMinor);
  const tax =
    order.settlement !== 'paid'
      ? null
      : charge?.amountTaxMinor != null
        ? amount(m.order_recorded_tax(), charge, charge.amountTaxMinor)
        : money?.amountTaxMinor != null
          ? amount(m.order_recorded_tax(), money, money.amountTaxMinor)
          : null;
  const total = charge && amount(m.order_paid_total(), charge, charge.amountTotalMinor);
  const customerTotal =
    presentment && amount(m.order_presentment_total(), presentment, presentment.amountTotalMinor, true);

  return (
    <>
      <div className="space-y-2">
        {order.settlement === 'paid' && (
          <h2 id="receipt-heading" className="mb-2 text-lg font-semibold">
            {m.order_receipt()}
          </h2>
        )}
        <dl className="min-w-0 divide-y divide-border text-sm">
          <PurchaseAmountRow
            label={m.order_currency()}
            value={money?.currency?.toUpperCase() || m.order_currency_unavailable()}
          />
          <PurchaseAmountRow label={priceLabel} value={price || m.statements_amount_unavailable()} />
          {order.settlement === 'paid' && (
            <>
              <PurchaseAmountRow label={m.order_recorded_tax()} value={tax || m.order_tax_unavailable()} />
              <PurchaseAmountRow
                label={m.order_paid_total()}
                value={total || m.order_paid_total_unavailable()}
                emphasized={!!total}
              />
              <PurchaseAmountRow
                label={m.order_presentment_total()}
                value={customerTotal || m.order_presentment_unavailable()}
              />
            </>
          )}
        </dl>
      </div>
      <ResourceDetails label={m.order_technical_details()}>
        <dl className="space-y-3">
          <div>
            <dt className="text-muted-foreground">{m.order_reference()}</dt>
            <dd className="mt-1">
              <ResourceIdentifier full label={m.order_reference()} value={order.id} />
            </dd>
          </div>
          {order.settlement === 'paid' && order.benefit && <BenefitReference benefit={order.benefit} />}
          {money?.taxCode ? (
            <div>
              <dt className="text-muted-foreground">{m.order_tax_code()}</dt>
              <dd className="mt-1 select-all font-mono">{money.taxCode}</dd>
            </div>
          ) : null}
        </dl>
        {references.map(({ label, value }) => (
          <p key={label} className="mt-3 text-muted-foreground">
            <span className="font-medium text-foreground">{label} · </span>
            {value}
          </p>
        ))}
      </ResourceDetails>
    </>
  );
}

import { identityPeers } from '@rezics/ui/short-identifier';
import { ResourceIdentifier } from '../../resource-identifier';
import { ListRow } from '@rezics/ui/list-row';
import { Button } from '@rezics/ui/shadcn/button';
import { Checkbox } from '@rezics/ui/shadcn/checkbox';
import { m } from '../../paraglide/messages.js';
import type { CreatorSale } from '../creator-sales';
import type { CreatorSaleReading } from '../creator-sale-reading';
import { creatorSaleSettlementLabel } from '../creator-sale-inspection';
import { formatMinorAmount } from '../money';
import { CREATOR_SALE_COMPARISON_LIMIT } from './model';

type Props = {
  sales: readonly CreatorSale[];
  locale: string;
  reading: CreatorSaleReading;
  comparable: boolean;
};

export function saleSummaries(sales: readonly CreatorSale[], locale: string) {
  const placed = new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeStyle: 'medium', timeZone: 'UTC' });
  const rows = sales.map((sale) => ({
    sale,
    status: creatorSaleSettlementLabel(sale.settlement),
    time: placed.format(new Date(sale.createdAt)) + ' UTC',
    amount:
      formatMinorAmount(locale, sale.currency, sale.unitAmountMinor, sale.moneyUnit, 'summary') ??
      m.statements_amount_unavailable(),
    tax: sale.taxBehavior === 'exclusive' ? m.commerce_before_tax() : m.commerce_tax_unknown(),
  }));
  const peers = identityPeers(
    rows,
    ({ sale }) => sale.orderId,
    ({ sale, status, time, amount, tax }) => [sale.title, status, time, amount, sale.moneyUnit && sale.currency, tax],
  );
  return rows.map((row) => ({ ...row, matches: peers.get(row.sale.orderId) }));
}

export function CreatorSalesReviewRows({ sales, locale, reading, comparable }: Props) {
  const full = reading.comparisonIds.length >= CREATOR_SALE_COMPARISON_LIMIT;
  return (
    <ul aria-label={m.creator_review_rows()} className="divide-y divide-border">
      {saleSummaries(sales, locale).map(({ sale, time, status, amount, tax, matches }) => {
        const selected = reading.comparisonIds.includes(sale.orderId);
        return (
          <ListRow
            key={sale.orderId}
            data-settlement={sale.settlement}
            forceOverlay={reading.selectedId === sale.orderId}
            className="@container/sale min-w-0 space-y-3 py-4"
          >
            <div className="grid min-w-0 items-center gap-2 @min-[38rem]/sale:grid-cols-[minmax(0,1fr)_auto]">
              <div
                id={`sale-summary-${sale.orderId}`}
                className="grid min-w-0 gap-2 @min-[34rem]/sale:grid-cols-[minmax(0,1fr)_minmax(10rem,35%)] @min-[34rem]/sale:gap-6"
              >
                <div className="min-w-0 space-y-2">
                  <h2 className="line-clamp-3 whitespace-pre-wrap text-lg leading-snug font-semibold wrap-anywhere">
                    {sale.title}
                  </h2>
                  <dl className="flex flex-wrap items-baseline gap-x-3 gap-y-1 text-sm">
                    <dt className="sr-only">{m.orders_status_label()}</dt>
                    <dd className="font-medium">{status}</dd>
                    <dt className="sr-only">{m.order_ordered_at()}</dt>
                    <dd className="text-muted-foreground tabular-nums">
                      <time dateTime={sale.createdAt}>{time}</time>
                    </dd>
                    {matches && (
                      <>
                        <dt className="sr-only">{m.creator_sales_reference()}</dt>
                        <dd>
                          <ResourceIdentifier
                            label={m.creator_sales_reference()}
                            value={sale.orderId}
                            peers={matches}
                          />
                        </dd>
                      </>
                    )}
                  </dl>
                </div>
                <div className="flex min-w-0 flex-wrap items-baseline gap-x-2 gap-y-1 @min-[34rem]/sale:block @min-[34rem]/sale:text-end">
                  <p className="text-base font-semibold wrap-anywhere tabular-nums">
                    <span className="sr-only">{m.creator_sale_unit_price()} </span>
                    <span>{amount}</span>{' '}
                    {sale.moneyUnit && <span className="text-sm">{sale.currency.toUpperCase()}</span>}
                  </p>
                  <p className="text-sm text-muted-foreground">{tax}</p>
                </div>
              </div>
              {comparable && (
                <label className="inline-flex min-h-10 min-w-0 cursor-pointer items-center gap-3 text-sm">
                  <Checkbox
                    checked={selected}
                    disabled={!reading.sourceIsCurrent() || (!selected && full)}
                    onCheckedChange={() => reading.toggleComparison(sale.orderId)}
                    aria-describedby={`sale-summary-${sale.orderId} creator-sales-comparison-bound`}
                  />
                  <span>{m.creator_review_select()}</span>
                </label>
              )}
            </div>
            <Button
              disabled={!reading.sourceIsCurrent()}
              variant="outline"
              className="ui-control w-full justify-start"
              id={`inspect-sale-${sale.orderId}`}
              aria-describedby={
                `sale-summary-${sale.orderId}` +
                (reading.selectedId === sale.orderId ? ' sale-inspection-position' : '')
              }
              aria-expanded={reading.selectedId === sale.orderId}
              aria-controls={reading.selectedId === sale.orderId ? 'creator-sale-inspection' : undefined}
              onClick={(event) => reading.select(sale.orderId, event.currentTarget)}
            >
              {m.creator_sale_inspect()}
            </Button>
            {reading.selectedId === sale.orderId && (
              <p className="sr-only" id="sale-inspection-position">
                {m.creator_review_inspection_below()}
              </p>
            )}
          </ListRow>
        );
      })}
    </ul>
  );
}

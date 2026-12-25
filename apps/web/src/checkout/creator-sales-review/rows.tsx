import { shortenIdentifier } from '@rezics/ui/short-identifier';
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

export function CreatorSalesReviewRows({ sales, locale, reading, comparable }: Props) {
  const full = reading.comparisonIds.length >= CREATOR_SALE_COMPARISON_LIMIT;
  const peers = sales.map((sale) => sale.orderId);
  return (
    <ul aria-label={m.creator_review_rows()} className="divide-y divide-border">
      {sales.map((sale) => {
        const selected = reading.comparisonIds.includes(sale.orderId);
        return (
          <ListRow
            key={sale.orderId}
            data-settlement={sale.settlement}
            forceOverlay={reading.selectedId === sale.orderId}
            className="@container/sale min-w-0 space-y-3 py-4"
          >
            <div className="grid min-w-0 gap-2 @min-[34rem]/sale:grid-cols-[minmax(0,1fr)_minmax(10rem,35%)] @min-[34rem]/sale:gap-6">
              <div className="min-w-0 space-y-2">
                <h2
                  id={`sale-title-${sale.orderId}`}
                  className="line-clamp-3 whitespace-pre-wrap text-lg leading-snug font-semibold wrap-anywhere"
                >
                  {sale.title}
                </h2>
                <dl className="flex flex-wrap items-baseline gap-x-3 gap-y-1 text-sm">
                  <dt className="sr-only">{m.orders_status_label()}</dt>
                  <dd className="font-medium">{creatorSaleSettlementLabel(sale.settlement)}</dd>
                  <dt className="sr-only">{m.order_ordered_at()}</dt>
                  <dd className="text-muted-foreground tabular-nums">
                    <time dateTime={sale.createdAt}>
                      {new Intl.DateTimeFormat(locale, {
                        dateStyle: 'medium',
                        timeStyle: 'medium',
                        timeZone: 'UTC',
                      }).format(new Date(sale.createdAt))}{' '}
                      UTC
                    </time>
                  </dd>
                </dl>
                <p className="text-sm text-muted-foreground">
                  {m.creator_sales_reference()}{' '}
                  <code className="text-xs wrap-anywhere" dir="ltr">
                    {shortenIdentifier(sale.orderId, peers)}
                  </code>
                </p>
              </div>
              <div className="flex min-w-0 flex-wrap items-baseline gap-x-2 gap-y-1 @min-[34rem]/sale:block @min-[34rem]/sale:text-end">
                <p className="text-base font-semibold wrap-anywhere tabular-nums">
                  <span className="sr-only">{m.creator_sale_unit_price()} </span>
                  <span>
                    {formatMinorAmount(locale, sale.currency, sale.unitAmountMinor, sale.moneyUnit, 'summary') ??
                      m.statements_amount_unavailable()}
                  </span>{' '}
                  {sale.moneyUnit && <span className="text-sm">{sale.currency.toUpperCase()}</span>}
                </p>
                <p className="text-sm text-muted-foreground">
                  {sale.taxBehavior === 'exclusive' ? m.commerce_before_tax() : m.commerce_tax_unknown()}
                </p>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-3">
              <Button
                disabled={!reading.sourceIsCurrent()}
                variant="outline"
                className="ui-control"
                id={`inspect-sale-${sale.orderId}`}
                aria-describedby={`sale-title-${sale.orderId}`}
                aria-expanded={reading.selectedId === sale.orderId}
                aria-controls={reading.selectedId === sale.orderId ? 'creator-sale-inspection' : undefined}
                onClick={(event) => reading.select(sale.orderId, event.currentTarget)}
              >
                {m.creator_sale_inspect()}
              </Button>
              {comparable && (
                <label className="inline-flex min-h-10 min-w-0 cursor-pointer items-center gap-3 text-sm">
                  <Checkbox
                    checked={selected}
                    disabled={!reading.sourceIsCurrent() || (!selected && full)}
                    onCheckedChange={() => reading.toggleComparison(sale.orderId)}
                    aria-describedby={`sale-title-${sale.orderId} creator-sales-comparison-bound`}
                  />
                  <span>{m.creator_review_select()}</span>
                  <span className="sr-only">
                    {m.creator_sales_reference()}: {sale.orderId}
                  </span>
                </label>
              )}
            </div>
            {reading.selectedId === sale.orderId && (
              <p className="text-sm text-muted-foreground xl:hidden">{m.creator_review_inspection_below()}</p>
            )}
          </ListRow>
        );
      })}
    </ul>
  );
}

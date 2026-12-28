import { ResourceIdentifier } from '../../resource-identifier';
import { NativeDisclosureSummary } from '@rezics/ui/native-disclosure';
import { useLayoutEffect, useRef } from 'react';
import { Button } from '@rezics/ui/shadcn/button';
import { m } from '../../paraglide/messages.js';
import type { CreatorSale } from '../creator-sales';
import type { CreatorSaleReading } from '../creator-sale-reading';
import { SaleFact, SaleUnitDetails, settlementMeaning } from '../creator-sale-inspection';
import { saleSummaries } from './rows';
import { CREATOR_SALE_COMPARISON_LIMIT, recordedUnitRelationship } from './model';

type ComparisonReading = Pick<
  CreatorSaleReading,
  'comparisonSales' | 'closeComparison' | 'select' | 'toggleComparison'
>;

function ComparisonSale({
  row,
  reading,
}: {
  row: ReturnType<typeof saleSummaries>[number];
  reading: ComparisonReading;
}) {
  const { sale, status, time, amount, tax, matches } = row;
  return (
    <article className="min-w-0 space-y-4 border-t border-border pt-4" aria-labelledby={`comparison-${sale.orderId}`}>
      <div id={`comparison-${sale.orderId}`} className="flex flex-wrap items-baseline gap-x-3">
        <h3 className="whitespace-pre-wrap font-semibold [overflow-wrap:anywhere]">{sale.title}</h3>
        {matches && <ResourceIdentifier value={sale.orderId} label={m.creator_sales_reference()} peers={matches} />}
      </div>
      <dl className="min-w-0 space-y-4">
        <SaleFact label={m.order_ordered_at()}>
          <time dateTime={sale.createdAt}>{time}</time>
        </SaleFact>
        <SaleFact label={m.creator_sale_unit_price()}>
          <span className="font-serif text-xl tabular-nums">{amount}</span>
        </SaleFact>
        <SaleFact label={m.creator_sale_currency()}>{sale.currency.toUpperCase()}</SaleFact>
        <SaleFact label={m.creator_sale_tax()}>{tax}</SaleFact>
        <SaleFact label={m.creator_sale_settlement()}>
          <span className="block font-medium">{status}</span>
          <span className="block text-sm text-muted-foreground">{settlementMeaning(sale.settlement)}</span>
        </SaleFact>
      </dl>
      <SaleUnitDetails sale={sale} />
      <div className="grid min-w-0 gap-2 border-t pt-4">
        <Button
          variant="outline"
          className="ui-control"
          aria-describedby={`comparison-${sale.orderId}`}
          onClick={(event) => reading.select(sale.orderId, event.currentTarget)}
        >
          {m.creator_sale_inspect()}
        </Button>
        <Button
          variant="ghost"
          className="ui-control"
          aria-describedby={`comparison-${sale.orderId}`}
          onClick={() => reading.toggleComparison(sale.orderId)}
        >
          {m.creator_review_remove()}
        </Button>
      </div>
    </article>
  );
}

/** Relate identity facts only. No monetary arithmetic or implied reconciliation enters the review. */
function ComparisonContext({ sales }: { sales: readonly CreatorSale[] }) {
  const workCount = new Set(sales.map((sale) => sale.targetSubjectId)).size;
  const offerCount = new Set(sales.map((sale) => sale.offerId)).size;
  const titleCount = new Set(sales.map((sale) => sale.title)).size;
  const settlementCount = new Set(sales.map((sale) => sale.settlement)).size;
  return (
    <details className="min-w-0 border-t border-border pt-3">
      <NativeDisclosureSummary className="cursor-pointer font-medium">
        {m.creator_review_comparison_context()}
      </NativeDisclosureSummary>
      <div className="min-w-0 space-y-4 pt-4">
        <dl className="grid min-w-0 gap-4 sm:grid-cols-2">
          <SaleFact label={m.creator_sale_work_reference()}>
            {workCount === 1 ? m.creator_review_same_work() : m.creator_review_different_works({ count: workCount })}
          </SaleFact>
          <SaleFact label={m.creator_sale_offer_reference()}>
            {offerCount === 1
              ? m.creator_review_same_offer()
              : m.creator_review_different_offers({ count: offerCount })}
          </SaleFact>
          <SaleFact label={m.creator_review_captured_title()}>
            {titleCount === 1
              ? m.creator_review_same_title()
              : m.creator_review_different_titles({ count: titleCount })}
          </SaleFact>
          <SaleFact label={m.creator_sale_settlement()}>
            {settlementCount === 1
              ? m.creator_review_same_settlement()
              : m.creator_review_different_settlements({ count: settlementCount })}
          </SaleFact>
        </dl>
        <p className="text-sm text-muted-foreground">{m.creator_review_identity_hint()}</p>
      </div>
    </details>
  );
}

export function CreatorSalesComparison({ reading, locale }: { reading: ComparisonReading; locale: string }) {
  const heading = useRef<HTMLHeadingElement>(null);
  useLayoutEffect(() => {
    heading.current?.focus();
  }, []);
  const relationship = recordedUnitRelationship(reading.comparisonSales);
  const meaning =
    relationship === 'unknown'
      ? m.creator_review_comparison_unknown()
      : relationship === 'different-currencies'
        ? m.creator_review_comparison_currencies()
        : relationship === 'different-units'
          ? m.creator_review_comparison_units()
          : m.creator_review_comparison_same_unit();
  return (
    <section
      id="creator-sales-comparison"
      aria-labelledby="creator-sales-comparison-heading"
      className="min-w-0 space-y-5 border-t border-border pt-5"
      onKeyDown={(event) => {
        if (event.key === 'Escape' && !event.defaultPrevented) {
          event.preventDefault();
          reading.closeComparison();
        }
      }}
    >
      <h2
        id="creator-sales-comparison-heading"
        ref={heading}
        tabIndex={-1}
        className="scroll-mt-24 text-lg font-semibold"
      >
        {m.creator_review_comparison_heading()}
      </h2>
      <p role="status" className="text-sm">
        {meaning}
      </p>
      <ComparisonContext sales={reading.comparisonSales} />
      <div className="grid min-w-0 grid-cols-[repeat(auto-fit,minmax(min(100%,16rem),1fr))] gap-4">
        {saleSummaries(reading.comparisonSales, locale).map((row) => (
          <ComparisonSale key={row.sale.orderId} row={row} reading={reading} />
        ))}
      </div>
    </section>
  );
}

export function CreatorSalesComparisonSelection({
  reading,
  visibleIds,
  locale,
}: {
  reading: CreatorSaleReading;
  visibleIds: ReadonlySet<string>;
  locale: string;
}) {
  const openButton = useRef<HTMLButtonElement>(null);
  const wasOpen = useRef(false);
  useLayoutEffect(() => {
    if (wasOpen.current && !reading.comparisonOpen && reading.sourceIsCurrent()) {
      if (openButton.current && !openButton.current.disabled) openButton.current.focus();
      else
        document
          .getElementById(
            reading.comparisonIds.length ? 'creator-sales-selection-heading' : 'creator-sales-review-heading',
          )
          ?.focus();
    }
    wasOpen.current = reading.comparisonOpen;
  }, [reading.comparisonOpen]);
  const hidden = reading.comparisonIds.filter((id) => !visibleIds.has(id)).length;
  return (
    <section
      aria-labelledby="creator-sales-selection-heading"
      className={reading.comparisonIds.length ? 'min-w-0 space-y-3 border-b pb-4' : 'sr-only'}
    >
      <div className="flex flex-wrap items-center justify-between gap-x-3">
        <h2 id="creator-sales-selection-heading" tabIndex={-1} className="font-semibold">
          {m.creator_review_selection_heading()}
        </h2>
        <Button
          variant="ghost"
          className="ui-control"
          disabled={reading.comparisonIds.length === 0}
          onClick={() => {
            if (!reading.sourceIsCurrent()) return;
            reading.clearComparison();
            document.getElementById('creator-sales-review-heading')?.focus();
          }}
        >
          {m.creator_review_clear_selection()}
        </Button>
      </div>
      <p id="creator-sales-comparison-bound" className="text-sm text-muted-foreground">
        {m.creator_review_selection_bound({ limit: CREATOR_SALE_COMPARISON_LIMIT })}
      </p>
      <p role="status" aria-live="polite" aria-atomic="true" className="text-sm">
        {m.creator_review_selected_count({ count: reading.comparisonIds.length, limit: CREATOR_SALE_COMPARISON_LIMIT })}
        {hidden > 0 && <span className="block">{m.creator_review_hidden_selection({ count: hidden })}</span>}
      </p>
      <Button
        ref={openButton}
        variant="outline"
        className="ui-control w-full justify-start"
        disabled={reading.comparisonIds.length < 2}
        aria-expanded={reading.comparisonOpen}
        aria-controls={reading.comparisonOpen ? 'creator-sales-comparison' : undefined}
        onClick={reading.comparisonOpen ? reading.closeComparison : reading.openComparison}
      >
        {reading.comparisonOpen ? m.creator_review_close_comparison() : m.creator_review_compare()}
      </Button>
      {!reading.comparisonOpen && reading.comparisonSales.length > 0 && (
        <ul className="grid min-w-0 grid-cols-[repeat(auto-fit,minmax(min(100%,15rem),1fr))] gap-3">
          {saleSummaries(reading.comparisonSales, locale).map(({ sale, status, time, amount, tax, matches }) => (
            <li key={sale.orderId} className="min-w-0 space-y-1 text-sm">
              <div id={`selected-sale-${sale.orderId}`} className="space-y-1 wrap-anywhere">
                <span className="line-clamp-2 whitespace-pre-wrap">{sale.title}</span>
                <p className="text-muted-foreground">
                  {status} · <time dateTime={sale.createdAt}>{time}</time>
                </p>
                <div className="flex flex-wrap items-baseline gap-x-2">
                  <span>
                    {amount} {sale.moneyUnit && sale.currency.toUpperCase()} · {tax}
                  </span>
                  {matches && (
                    <ResourceIdentifier value={sale.orderId} label={m.creator_sales_reference()} peers={matches} />
                  )}
                </div>
              </div>
              <Button
                className="ui-control"
                variant="ghost"
                onClick={() => {
                  if (!reading.sourceIsCurrent()) return;
                  reading.toggleComparison(sale.orderId);
                  document
                    .getElementById(
                      reading.comparisonIds.length === 1
                        ? 'creator-sales-review-heading'
                        : 'creator-sales-selection-heading',
                    )
                    ?.focus();
                }}
                aria-describedby={`selected-sale-${sale.orderId}`}
              >
                {m.creator_review_remove()}
              </Button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

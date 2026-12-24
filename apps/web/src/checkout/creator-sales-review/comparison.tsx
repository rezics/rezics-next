import { shortenIdentifier } from '@rezics/ui/short-identifier';
import { NativeDisclosureSummary } from '@rezics/ui/native-disclosure';
import { useLayoutEffect, useRef } from 'react';
import { Button } from '@rezics/ui/shadcn/button';
import { m } from '../../paraglide/messages.js';
import type { CreatorSale } from '../creator-sales';
import type { CreatorSaleReading } from '../creator-sale-reading';
import { creatorSaleSettlementLabel, SaleFact, SaleUnitDetails, settlementMeaning } from '../creator-sale-inspection';
import { formatMinorAmount } from '../money';
import { CREATOR_SALE_COMPARISON_LIMIT, recordedUnitRelationship } from './model';

type ComparisonReading = Pick<
  CreatorSaleReading,
  'comparisonSales' | 'closeComparison' | 'select' | 'toggleComparison'
>;

function ComparisonSale({ sale, locale, reading }: { sale: CreatorSale; locale: string; reading: ComparisonReading }) {
  const amount = formatMinorAmount(locale, sale.currency, sale.unitAmountMinor, sale.moneyUnit, 'summary');
  return (
    <article className="min-w-0 space-y-4 border-t border-border pt-4" aria-labelledby={`comparison-${sale.orderId}`}>
      <h3 id={`comparison-${sale.orderId}`} className="whitespace-pre-wrap font-semibold [overflow-wrap:anywhere]">
        {sale.title}
      </h3>
      <dl className="min-w-0 space-y-4">
        <SaleFact label={m.creator_sales_reference()}>
          <code dir="ltr" className="text-sm">
            {shortenIdentifier(
              sale.orderId,
              reading.comparisonSales.map((row) => row.orderId),
            )}
          </code>
        </SaleFact>
        <SaleFact label={m.order_ordered_at()}>
          <time dateTime={sale.createdAt}>
            {new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeStyle: 'long', timeZone: 'UTC' }).format(
              new Date(sale.createdAt),
            )}
          </time>
        </SaleFact>
        <SaleFact label={m.creator_sale_unit_price()}>
          <span className="font-serif text-xl tabular-nums">{amount ?? m.statements_amount_unavailable()}</span>
        </SaleFact>
        <SaleFact label={m.creator_sale_currency()}>{sale.currency.toUpperCase()}</SaleFact>
        <SaleFact label={m.creator_sale_tax()}>
          {sale.taxBehavior === 'exclusive' ? m.commerce_before_tax() : m.commerce_tax_unknown()}
        </SaleFact>
        <SaleFact label={m.creator_sale_settlement()}>
          <span className="block font-medium">{creatorSaleSettlementLabel(sale.settlement)}</span>
          <span className="block text-sm text-muted-foreground">{settlementMeaning(sale.settlement)}</span>
        </SaleFact>
      </dl>
      <SaleUnitDetails sale={sale} />
      <div className="flex flex-wrap gap-3 border-t pt-4">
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
        {reading.comparisonSales.map((sale) => (
          <ComparisonSale key={sale.orderId} sale={sale} locale={locale} reading={reading} />
        ))}
      </div>
    </section>
  );
}

export function CreatorSalesComparisonSelection({
  reading,
  visibleIds,
}: {
  reading: CreatorSaleReading;
  visibleIds: ReadonlySet<string>;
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
      <h2 id="creator-sales-selection-heading" tabIndex={-1} className="font-semibold">
        {m.creator_review_selection_heading()}
      </h2>
      <p id="creator-sales-comparison-bound" className="text-sm text-muted-foreground">
        {m.creator_review_selection_bound({ limit: CREATOR_SALE_COMPARISON_LIMIT })}
      </p>
      <p role="status" aria-live="polite" aria-atomic="true" className="text-sm">
        {m.creator_review_selected_count({ count: reading.comparisonIds.length, limit: CREATOR_SALE_COMPARISON_LIMIT })}
        {hidden > 0 && <span className="block">{m.creator_review_hidden_selection({ count: hidden })}</span>}
      </p>
      {!reading.comparisonOpen && reading.comparisonSales.length > 0 && (
        <ul className="grid min-w-0 grid-cols-[repeat(auto-fit,minmax(min(100%,15rem),1fr))] gap-3">
          {reading.comparisonSales.map((sale) => (
            <li key={sale.orderId} className="min-w-0 space-y-1 text-sm">
              <span className="line-clamp-2 whitespace-pre-wrap wrap-anywhere">{sale.title}</span>
              <code dir="ltr" className="block select-text text-muted-foreground [overflow-wrap:anywhere]">
                {shortenIdentifier(sale.orderId, reading.comparisonIds)}
              </code>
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
                aria-label={`${m.creator_review_remove()}: ${sale.orderId}`}
              >
                {m.creator_review_remove()}
              </Button>
            </li>
          ))}
        </ul>
      )}
      <div className="flex flex-wrap gap-3">
        <Button
          ref={openButton}
          variant="outline"
          className="ui-control"
          disabled={reading.comparisonIds.length < 2}
          aria-expanded={reading.comparisonOpen}
          aria-controls={reading.comparisonOpen ? 'creator-sales-comparison' : undefined}
          onClick={reading.comparisonOpen ? reading.closeComparison : reading.openComparison}
        >
          {reading.comparisonOpen ? m.creator_review_close_comparison() : m.creator_review_compare()}
        </Button>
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
    </section>
  );
}

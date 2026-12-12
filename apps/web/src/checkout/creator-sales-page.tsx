import { CreatorCommerceNavigation } from './creator-commerce-navigation';
import { NativeDisclosureSummary } from '@rezics/ui/native-disclosure';
import type { MouseEvent } from 'react';
import type { SalesCoordinate, SalesMovement } from './creator-sales-windows';
import { EmptyState } from '@rezics/ui/empty-state';
import { Button, buttonVariants } from '@rezics/ui/shadcn/button';
import { m } from '../paraglide/messages.js';
import { PageHeading } from '../shell/page-heading';
import type { CreatorSalesData } from './creator-sales';
import { CreatorSaleInspection } from './creator-sale-inspection';
import { useCreatorSaleReading } from './creator-sale-reading';
import { CreatorSalesReview } from './creator-sales-review';
import { CreatorSalesWorkspace } from './creator-sales-workspace';

export function creatorSalesHref(locale: string, cursor?: string): string {
  return `/${locale}/creator/sales${cursor ? `?cursor=${encodeURIComponent(cursor)}` : ''}`;
}

export function CreatorSalesPage({
  page,
  locale,
  cursor,
  source,
  isCurrent,
  refresh,
  refreshing = false,
  windows,
}: {
  page: CreatorSalesData;
  locale: string;
  cursor?: string;
  source?: object | undefined;
  isCurrent?: (() => boolean) | undefined;
  refresh?: (() => void) | undefined;
  refreshing?: boolean | undefined;
  windows?:
    | {
        previous: { cursor: SalesCoordinate } | undefined;
        staged: { movement: SalesMovement; cursor: SalesCoordinate } | undefined;
        move: (movement: SalesMovement, cursor: SalesCoordinate, keyboard: boolean, element: HTMLElement) => void;
        retry: () => void;
      }
    | undefined;
}) {
  const reading = useCreatorSaleReading(page, locale, cursor, source, isCurrent);
  const href = creatorSalesHref(locale, cursor);
  const paging = (movement: SalesMovement, target: SalesCoordinate) => (event: MouseEvent<HTMLAnchorElement>) => {
    if (!windows || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    windows.move(movement, target, event.detail === 0, event.currentTarget);
  };
  const previous = windows?.previous;
  const notice =
    page.kind === 'denied'
      ? m.creator_sales_denied()
      : page.kind === 'stale'
        ? m.creator_sales_stale()
        : page.kind === 'error'
          ? m.creator_sales_error()
          : page.kind === 'loading'
            ? m.creator_sales_loading()
            : m.creator_sales_unavailable();
  const context = (
    <>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <PageHeading id="creator-sales-heading">{m.creator_sales_heading()}</PageHeading>
        {page.kind === 'ready' &&
          (refresh ? (
            <Button variant="outline" disabled={refreshing} onClick={refresh}>
              {refreshing ? m.creator_review_refreshing_action() : m.statements_refresh()}
            </Button>
          ) : (
            <a className={buttonVariants({ variant: 'outline' })} href={href}>
              {m.statements_refresh()}
            </a>
          ))}
      </div>
      {page.kind === 'ready' && (
        <p className="max-w-prose text-sm leading-relaxed text-muted-foreground">{m.rw_creator_sales_meaning()}</p>
      )}
      {refreshing && (
        <p role="status" className="max-w-prose text-sm text-muted-foreground">
          {m.creator_review_refreshing_hint()}
        </p>
      )}
      {page.kind === 'ready' && (
        <CreatorCommerceNavigation
          section="sales"
          sectionHref={href}
          locale={locale}
          prepareDeparture={(target) => !reading.sale || reading.prepareDeparture(target)}
        />
      )}
    </>
  );
  const browsing =
    page.kind !== 'ready' ? (
      <div className="space-y-3" role={page.kind === 'loading' ? 'status' : 'alert'}>
        <p>{notice}</p>
        {page.kind !== 'loading' && windows?.staged && page.kind !== 'stale' ? (
          <Button variant="outline" onClick={windows.retry}>
            {m.creator_sales_retry()}
          </Button>
        ) : (
          page.kind !== 'loading' && (
            <a
              className={buttonVariants({ variant: 'outline' })}
              href={page.kind === 'stale' || page.kind === 'error' ? creatorSalesHref(locale) : href}
              onClick={paging(
                page.kind === 'stale' || page.kind === 'error' ? 'restart' : 'next',
                page.kind === 'stale' || page.kind === 'error' ? undefined : cursor,
              )}
            >
              {page.kind === 'stale' || page.kind === 'error' ? m.creator_sales_restart() : m.statements_retry()}
            </a>
          )
        )}
      </div>
    ) : (
      <>
        {page.projectionState === 'preparing' && (
          <div className="space-y-3" role="status">
            <p>{m.creator_sales_preparing()}</p>
          </div>
        )}
        {page.sales.length === 0 ? (
          page.projectionState === 'ready' && (
            <EmptyState
              density="compact"
              role="status"
              title={cursor || page.next ? m.creator_sales_page_empty() : m.creator_sales_empty()}
              description={m.creator_sales_empty_hint()}
            />
          )
        ) : (
          <CreatorSalesReview
            key={`review-${reading.sourceVersion}`}
            sales={page.sales}
            locale={locale}
            reading={reading}
          />
        )}
        {(previous || cursor || page.next) && (
          <nav aria-label={m.creator_sales_pagination()} className="flex flex-wrap gap-3">
            {previous && (
              <a
                className={buttonVariants({ variant: 'outline' })}
                href={creatorSalesHref(locale, previous.cursor)}
                onClick={paging('previous', previous.cursor)}
              >
                {m.creator_sales_previous()}
              </a>
            )}
            {cursor && (
              <a
                className={buttonVariants({ variant: 'outline' })}
                href={creatorSalesHref(locale)}
                onClick={paging('restart', undefined)}
              >
                {m.creator_sales_restart()}
              </a>
            )}
            {page.next && (
              <a
                className={buttonVariants({ variant: 'outline' })}
                href={creatorSalesHref(locale, page.next)}
                onClick={paging('next', page.next)}
              >
                {m.creator_sales_next()}
              </a>
            )}
          </nav>
        )}
      </>
    );
  const evidence =
    page.kind === 'ready' ? (
      <details className="min-w-0 border-t border-border pt-4">
        <NativeDisclosureSummary className="cursor-pointer font-medium">
          {m.creator_review_page_context()}
        </NativeDisclosureSummary>
        <div className="min-w-0 space-y-4 pt-4">
          <p className="max-w-prose text-sm text-muted-foreground">{m.creator_sales_intro()}</p>
          <p className="text-sm text-muted-foreground">{m.creator_sale_statements_hint()}</p>
          <p className="text-sm text-muted-foreground">{m.creator_review_page_context_hint()}</p>
          <dl className="min-w-0 space-y-4 text-sm">
            <div className="space-y-1">
              <dt className="text-muted-foreground">{m.creator_review_return_page()}</dt>
              <dd>{cursor ? m.creator_review_return_continuation() : m.creator_review_return_first_page()}</dd>
            </div>
            <div className="min-w-0 space-y-1">
              <dt className="text-muted-foreground">{m.creator_review_return_address()}</dt>
              <dd className="min-w-0 select-text font-mono [overflow-wrap:anywhere]">{href}</dd>
            </div>
            <div className="space-y-1">
              <dt className="text-muted-foreground">{m.creator_review_page_projection()}</dt>
              <dd>
                {page.projectionState === 'preparing'
                  ? m.creator_review_page_incomplete()
                  : m.creator_review_page_received()}
              </dd>
            </div>
            <div className="space-y-1">
              <dt className="text-muted-foreground">{m.creator_review_page_continuation()}</dt>
              <dd>{page.next ? m.creator_review_page_more() : m.creator_review_page_no_cursor()}</dd>
            </div>
          </dl>
          <p className="text-sm text-muted-foreground">{m.creator_review_page_cursor_hint()}</p>
          <p className="text-sm text-muted-foreground">{m.creator_review_refresh_reselection()}</p>
        </div>
      </details>
    ) : undefined;
  const inspection = reading.sale ? (
    <CreatorSaleInspection
      key={`inspection-${reading.selectionVersion}`}
      sale={reading.sale}
      locale={locale}
      close={reading.close}
      isCurrent={reading.isCurrent}
      prepareDeparture={reading.prepareDeparture}
      returned={reading.returned}
      cursor={cursor}
    />
  ) : undefined;
  return (
    <section className="min-w-0 wrap-anywhere text-foreground" aria-labelledby="creator-sales-heading">
      <CreatorSalesWorkspace context={context} browsing={browsing} inspection={inspection} evidence={evidence} />
    </section>
  );
}

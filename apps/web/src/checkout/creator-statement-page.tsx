import { CreatorCommerceNavigation } from './creator-commerce-navigation';
import { NativeDisclosure } from '@rezics/ui/native-disclosure';
import { ContentItemFrame, ContentItemHeading } from '@rezics/ui/content-item';
import { EmptyState } from '@rezics/ui/empty-state';
import { buttonVariants } from '@rezics/ui/shadcn/button';
import { ResourceIdentifier } from '../resource-identifier';
import { ResourceDetails } from '../resource-details';
import { Link } from '@tanstack/react-router';
import type { MouseEvent, ReactNode } from 'react';
import { m } from '../paraglide/messages.js';
import { PageHeading } from '../shell/page-heading';
import type { CreatorStatementData, CreatorStatementLine } from './creator-statements';
import type { StatementWindowControls } from './creator-statement-windows';
import { StatementAccountingSummaryFrame, StatementLineHistoryFrame } from './creator-statement-workspace';
import { recordedMoneyUnit } from './money-schema';
import {
  StatementAmount,
  StatementAmountDetails,
  StatementNotice,
  StatementPayment,
  StatementTime,
  statementHref,
  statementsHref,
  statementMonth,
} from './creator-statements-page';

function lineKind(kind: CreatorStatementLine['kind']): string {
  switch (kind) {
    case 'charge':
      return m.statements_charge();
    case 'refund':
      return m.statements_refund();
    case 'refund_reversal':
      return m.statements_refund_reversal();
    case 'dispute':
      return m.statements_dispute();
    case 'dispute_reversal':
      return m.statements_dispute_reversal();
  }
}

function lineAmounts(line: CreatorStatementLine) {
  return [
    [m.statements_gross(), line.grossMinor],
    [m.statements_tax(), line.taxMinor],
    [m.statements_fee(), line.feeMinor],
    [m.statements_dispute_fee(), line.disputeFeeMinor],
  ] as const;
}

export function CreatorStatementPage({
  page,
  id,
  locale,
  cursor,
  from,
  payment,
  navigation,
  onMovement,
  onRetry,
}: {
  page: CreatorStatementData | { kind: 'preparing' };
  id: string;
  locale: string;
  cursor?: string;
  from?: string;
  payment?: ReactNode;
  navigation?: StatementWindowControls;
  onMovement?: (event: MouseEvent<HTMLAnchorElement>) => void;
  onRetry?: () => void;
}) {
  const href = statementHref(locale, id, cursor, from);
  const noticeRetry = onRetry ? { onRetry } : {};
  const pagination = {
    ...(from !== undefined ? { from } : {}),
    ...(cursor !== undefined ? { cursor } : {}),
    ...(navigation ? { navigation } : {}),
    ...(onMovement ? { onMovement } : {}),
  };
  const statement = page.kind === 'ready' ? page.statement : undefined;
  const orderIds =
    page.kind === 'ready' && page.lines.kind === 'ready' ? page.lines.lines.map((line) => line.orderId) : [];
  const rate = new Intl.NumberFormat(locale, { style: 'percent', maximumFractionDigits: 2 });
  const royalties = statement
    ? ([
        [m.statements_creator_share(), statement.creatorShareMinor],
        [m.statements_net(), statement.netReceiptsMinor],
      ] as const)
    : [];
  const summary = statement
    ? ([
        [m.statements_gross(), statement.grossMinor],
        [m.statements_tax(), statement.taxMinor],
        [m.statements_fee(), statement.feeMinor],
        [m.statements_dispute_fee(), statement.disputeFeeMinor],
        [m.statements_refunds(), statement.refundsMinor],
        [m.statements_chargebacks(), statement.chargebacksMinor],
        [m.statements_platform_share(), statement.rezicsShareMinor],
      ] as const)
    : [];
  return (
    <section
      className="@container/statement min-w-0 space-y-5 wrap-anywhere text-foreground"
      aria-labelledby="statement-heading"
    >
      {statement && (
        <CreatorCommerceNavigation
          section="statements"
          detail
          locale={locale}
          sectionHref={statementsHref(locale, from)}
        />
      )}
      <Link
        data-statement-router-link=""
        preload={false}
        to="/creator/statements"
        search={from ? { cursor: from } : {}}
        className="inline-flex ui-control items-center text-primary underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-ring"
      >
        {m.statements_back()}
      </Link>
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0 space-y-2">
          <PageHeading id="statement-heading" tabIndex={-1}>
            {m.statements_detail_heading()}
          </PageHeading>
          {statement && (
            <p className="text-lg font-medium tabular-nums">
              {statementMonth(statement.period, locale)} · {statement.currency.toUpperCase()}
            </p>
          )}
        </div>
        {page.kind === 'ready' && (
          <a className={buttonVariants({ variant: 'outline', className: 'ui-control' })} href={href}>
            {m.statements_refresh()}
          </a>
        )}
      </div>
      {page.kind !== 'ready' ? (
        <>
          {page.kind === 'unavailable' && payment}
          <StatementNotice kind={page.kind} retryHref={href} {...noticeRetry} />
          <StatementLinePagination id={id} page={page} {...pagination} />
        </>
      ) : (
        <>
          <div className="flex flex-wrap gap-x-5 gap-y-1 text-sm font-medium">
            <a
              className="inline-flex ui-control items-center underline underline-offset-4"
              href="#statement-payment"
              target="_self"
            >
              {m.statements_payment_heading()}
            </a>
            <a
              className="inline-flex ui-control items-center underline underline-offset-4"
              href="#statement-lines"
              target="_self"
            >
              {m.statements_lines()}
            </a>
          </div>
          <div className="grid min-w-0 items-start gap-6 @min-[48rem]/statement:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)] @min-[48rem]/statement:gap-10">
            <section className="min-w-0 border-t pt-5" aria-labelledby="statement-summary">
              <StatementAccountingSummaryFrame>
                <h2 id="statement-summary" className="text-lg font-semibold">
                  {m.statements_summary()}
                </h2>
                <dl className="grid min-w-0 gap-3 @min-[48rem]/statement:grid-cols-2">
                  {royalties.map(([label, value]) => (
                    <div key={label} className="flex min-w-0 flex-col justify-between gap-1">
                      <dt className="text-sm font-medium text-muted-foreground">{label}</dt>
                      <dd>
                        <StatementAmount
                          emphasize
                          value={value}
                          currency={page.statement.currency}
                          moneyUnit={recordedMoneyUnit(page.statement)}
                          locale={locale}
                        />
                      </dd>
                    </div>
                  ))}
                </dl>
                <p className="text-sm leading-relaxed">{m.statements_amount_note()}</p>
                <div className="divide-y border-y">
                  <NativeDisclosure label={m.rw_creator_breakdown()}>
                    <dl className="min-w-0 divide-y text-sm">
                      {summary.map(([label, value]) => (
                        <div key={label} className="flex min-w-0 flex-wrap items-baseline gap-x-4 gap-y-1 py-2">
                          <dt className="text-muted-foreground">{label}</dt>
                          <dd className="ms-auto min-w-0 text-end font-medium">
                            <StatementAmount
                              value={value}
                              currency={page.statement.currency}
                              moneyUnit={recordedMoneyUnit(page.statement)}
                              locale={locale}
                            />
                          </dd>
                        </div>
                      ))}
                    </dl>
                  </NativeDisclosure>
                  <StatementAmountDetails
                    source={page.statement}
                    entries={[...royalties, ...summary]}
                    locale={locale}
                  />
                </div>
                <p className="text-sm leading-relaxed text-muted-foreground">{m.statements_accounting_note()}</p>
              </StatementAccountingSummaryFrame>
            </section>
            <div className="min-w-0">{payment ?? <StatementPayment statement={page.statement} locale={locale} />}</div>
          </div>
          <section className="min-w-0 space-y-3 border-t pt-5" aria-labelledby="statement-lines">
            <h2
              id="statement-lines"
              tabIndex={-1}
              className="scroll-mt-[calc(var(--shell-header-height,4rem)+1rem)] text-xl font-semibold"
            >
              {m.statements_lines()}
            </h2>
            <p className="max-w-prose text-sm leading-relaxed text-muted-foreground">{m.statements_lines_note()}</p>
            <StatementLineHistoryFrame>
              {page.lines.kind !== 'ready' ? (
                <>
                  <StatementNotice kind={page.lines.kind} retryHref={href} headingLevel={3} {...noticeRetry} />
                  <StatementLinePagination id={id} page={page} {...pagination} />
                </>
              ) : (
                <>
                  {page.lines.lines.length === 0 ? (
                    <EmptyState
                      density="compact"
                      headingLevel={3}
                      role="status"
                      title={
                        cursor || page.lines.next
                          ? m.statement_line_page_reader_page_empty()
                          : m.statement_line_page_reader_first_empty()
                      }
                      description={m.statements_lines_empty()}
                    />
                  ) : (
                    <ul className="min-w-0 divide-y divide-border">
                      {page.lines.lines.map((line) => (
                        <li key={line.balanceTransactionId} className="min-w-0">
                          <ContentItemFrame as="div" className="min-w-0 space-y-3 py-3 sm:py-4">
                            <div className="grid min-w-0 items-start gap-x-6 gap-y-2 @min-[38rem]/statement:grid-cols-2">
                              <div className="min-w-0 space-y-1">
                                <div className="flex min-w-0 flex-wrap items-baseline gap-x-3">
                                  <ContentItemHeading
                                    level={3}
                                    className="min-w-0 break-words text-[17px] leading-snug font-semibold sm:text-lg md:text-xl"
                                  >
                                    {lineKind(line.kind)}
                                  </ContentItemHeading>
                                  <ResourceIdentifier
                                    value={line.orderId}
                                    label={m.statements_order_source()}
                                    peers={orderIds}
                                    locale={locale}
                                  />
                                </div>
                                <dl className="min-w-0 text-sm">
                                  <dt className="text-muted-foreground">{m.statements_recorded()}</dt>
                                  <dd className="break-words tabular-nums">
                                    <StatementTime value={line.recordedAt} locale={locale} />
                                  </dd>
                                </dl>
                              </div>
                              <dl className="min-w-0 @min-[38rem]/statement:text-end">
                                <dt className="text-sm text-muted-foreground">{m.statements_net()}</dt>
                                <dd className="break-words text-base font-semibold tabular-nums">
                                  <StatementAmount
                                    emphasize
                                    moneyUnit={recordedMoneyUnit(line)}
                                    value={line.netReceiptsMinor}
                                    currency={line.currency}
                                    locale={locale}
                                  />
                                </dd>
                              </dl>
                            </div>
                            <dl className="min-w-0 text-sm">
                              <div className="flex flex-wrap items-baseline gap-x-2 @min-[38rem]/statement:justify-end">
                                <dt className="text-muted-foreground">{m.statements_recorded_rate()}</dt>
                                <dd className="tabular-nums">{rate.format(line.royaltyBasisPoints / 10000)}</dd>
                              </div>
                            </dl>
                            <ResourceDetails label={m.statements_line_source_details()} locale={locale}>
                              <dl className="grid min-w-0 gap-3 text-sm sm:grid-cols-2">
                                <div className="min-w-0">
                                  <dt className="text-muted-foreground">{m.statements_recording_month()}</dt>
                                  <dd className="break-words tabular-nums">{statementMonth(line.period, locale)}</dd>
                                </div>
                                <div className="min-w-0">
                                  <dt className="text-muted-foreground">{m.statements_royalty_basis()}</dt>
                                  <dd className="break-words tabular-nums">
                                    {new Intl.NumberFormat(locale).format(line.royaltyBasisPoints)}
                                  </dd>
                                </div>
                                <div className="min-w-0">
                                  <dt className="text-muted-foreground">{m.statements_created()}</dt>
                                  <dd className="break-words">
                                    <StatementTime value={line.created} locale={locale} />
                                  </dd>
                                </div>
                                {lineAmounts(line).map(([label, value]) => (
                                  <div key={label} className="min-w-0">
                                    <dt className="text-muted-foreground">{label}</dt>
                                    <dd className="break-words tabular-nums">
                                      <StatementAmount
                                        moneyUnit={recordedMoneyUnit(line)}
                                        value={value}
                                        currency={line.currency}
                                        locale={locale}
                                      />
                                    </dd>
                                  </div>
                                ))}
                              </dl>
                              <StatementAmountDetails
                                source={line}
                                entries={[[m.statements_net(), line.netReceiptsMinor], ...lineAmounts(line)]}
                                locale={locale}
                              />
                              <dl className="mt-4 grid min-w-0 gap-3 border-t pt-4 text-sm sm:grid-cols-2">
                                {(
                                  [
                                    [m.statements_transaction(), line.balanceTransactionId],
                                    [m.statements_order_source(), line.orderId],
                                    [m.statements_offer_source(), line.offerId],
                                  ] as const
                                ).map(([label, value]) => (
                                  <div key={label} className="min-w-0">
                                    <dt className="text-muted-foreground">{label}</dt>
                                    <dd>
                                      <ResourceIdentifier full label={label} value={value} locale={locale} />
                                    </dd>
                                  </div>
                                ))}
                              </dl>
                              <a
                                href={`/${locale}/offers/${line.offerId}`}
                                className="inline-flex items-center text-primary underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-ring"
                              >
                                {m.creator_sale_open_offer()}
                              </a>
                            </ResourceDetails>
                          </ContentItemFrame>
                        </li>
                      ))}
                    </ul>
                  )}
                  <StatementLinePagination id={id} page={page} {...pagination} />
                </>
              )}
            </StatementLineHistoryFrame>
          </section>
          <ResourceDetails label={m.statements_provenance()} locale={locale}>
            <dl className="space-y-3 text-sm">
              <div>
                <dt className="text-muted-foreground">{m.statements_id()}</dt>
                <dd>
                  <ResourceIdentifier full label={m.statements_id()} value={page.statement.id} locale={locale} />
                </dd>
              </div>
              <div>
                <dt className="text-muted-foreground">{m.statements_revision()}</dt>
                <dd>{page.statement.revision}</dd>
              </div>
              <div>
                <dt className="text-muted-foreground">{m.statements_weighted()}</dt>
                <dd className="break-all tabular-nums">{page.statement.weightedNetMinor}</dd>
              </div>
            </dl>
          </ResourceDetails>
        </>
      )}
    </section>
  );
}

function StatementLinePagination({
  id,
  from,
  cursor,
  page,
  navigation,
  onMovement,
}: {
  id: string;
  from?: string;
  cursor?: string;
  page: CreatorStatementData | { kind: 'preparing' };
  navigation?: StatementWindowControls;
  onMovement?: (event: MouseEvent<HTMLAnchorElement>) => void;
}) {
  const hasPrevious = navigation ? navigation.previous !== undefined : false;
  const restart = navigation ? navigation.restart && navigation.previous !== null : !!cursor;
  const next = page.kind === 'ready' && page.lines.kind === 'ready' ? page.lines.next : null;
  if (!hasPrevious && !restart && !next) return null;
  return (
    <nav aria-label={m.statements_line_pagination()} className="flex min-w-0 flex-wrap gap-3">
      {hasPrevious && (
        <Link
          data-statement-router-link=""
          className={buttonVariants({
            variant: 'outline',
            className: 'ui-control',
          })}
          preload={false}
          to="/creator/statements/$id"
          params={{ id }}
          search={{ ...(navigation!.previous ? { cursor: navigation!.previous } : {}), ...(from ? { from } : {}) }}
          onClick={onMovement}
        >
          {m.statements_previous_lines()}
        </Link>
      )}
      {restart && (
        <Link
          data-statement-router-link=""
          className={buttonVariants({
            variant: 'outline',
            className: 'ui-control',
          })}
          preload={false}
          to="/creator/statements/$id"
          params={{ id }}
          search={from ? { from } : {}}
          onClick={onMovement}
        >
          {m.statements_restart_lines()}
        </Link>
      )}
      {next && (
        <Link
          data-statement-router-link=""
          className={buttonVariants({
            variant: 'outline',
            className: 'ui-control',
          })}
          preload={false}
          to="/creator/statements/$id"
          params={{ id }}
          search={{ cursor: next, ...(from ? { from } : {}) }}
          onClick={onMovement}
        >
          {m.statements_next_lines()}
        </Link>
      )}
    </nav>
  );
}

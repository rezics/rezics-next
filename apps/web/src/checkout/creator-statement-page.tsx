import { CreatorCommerceNavigation } from './creator-commerce-navigation';
import { NativeDisclosure } from '@rezics/ui/native-disclosure';
import { CreatorStatementLines } from './creator-statement-lines';
import { EmptyState } from '@rezics/ui/empty-state';
import { buttonVariants } from '@rezics/ui/shadcn/button';
import { ResourceIdentifier } from '../resource-identifier';
import { ResourceDetails } from '../resource-details';
import { Link } from '@tanstack/react-router';
import type { MouseEvent, ReactNode } from 'react';
import { m } from '../paraglide/messages.js';
import { PageHeading } from '../shell/page-heading';
import type { CreatorStatementData } from './creator-statement-admission';
import type { StatementWindowControls } from './creator-statement-windows';
import { StatementAccountingSummaryFrame, StatementLineHistoryFrame } from './creator-statement-workspace';
import { recordedMoneyUnit } from './money-schema';
import {
  StatementAmount,
  StatementAmountDetails,
  StatementNotice,
  StatementPayment,
  statementHref,
  statementsHref,
  statementMonth,
} from './creator-statements-page';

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
                    <CreatorStatementLines
                      key={JSON.stringify([locale, id, cursor, page.statement.revision])}
                      lines={page.lines.lines}
                      locale={locale}
                    />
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

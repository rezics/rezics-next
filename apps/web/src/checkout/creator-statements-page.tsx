import { CreatorCommerceNavigation } from './creator-commerce-navigation';
import { ContentItem } from '@rezics/ui/content-item';
import { EmptyState } from '@rezics/ui/empty-state';
import { NativeDisclosure } from '@rezics/ui/native-disclosure';
import { Button, buttonVariants } from '@rezics/ui/shadcn/button';
import { Link } from '@tanstack/react-router';
import type { MouseEvent } from 'react';
import { m } from '../paraglide/messages.js';
import { PageHeading } from '../shell/page-heading';
import type {
  CreatorStatement,
  CreatorStatementLine,
  CreatorStatementsData,
  StatementFailure,
} from './creator-statement-admission';
import { StatementDirectoryFrame } from './creator-statement-workspace';
import { formatMinorAmount } from './money';
import { recordedMoneyUnit } from './money-schema';
import type { StatementWindowControls } from './creator-statement-windows';

export function statementsHref(locale: string, cursor?: string): string {
  return `/${locale}/creator/statements${cursor ? `?cursor=${encodeURIComponent(cursor)}` : ''}`;
}

export function statementHref(locale: string, id: string, cursor?: string, from?: string): string {
  const query = new URLSearchParams({ ...(cursor ? { cursor } : {}), ...(from ? { from } : {}) });
  return `/${locale}/creator/statements/${id}${query.size ? `?${query}` : ''}`;
}

export function StatementAmount({
  value,
  currency,
  locale,
  moneyUnit,
  emphasize = false,
}: {
  value: number;
  currency: string;
  locale: string;
  moneyUnit?: unknown;
  emphasize?: boolean;
}) {
  const display = formatMinorAmount(locale, currency, value, moneyUnit, 'summary');
  if (emphasize && display && moneyUnit) {
    return <strong className="text-2xl font-semibold tracking-tight text-foreground tabular-nums">{display}</strong>;
  }
  return <span className="tabular-nums">{display ?? m.statements_amount_unavailable()}</span>;
}

/** Keep each source's exact recorded amounts together. Raw-only readings are already visible. */
export function StatementAmountDetails({
  source,
  entries,
  locale,
}: {
  source: CreatorStatement | CreatorStatementLine;
  entries: readonly (readonly [string, number])[];
  locale: string;
}) {
  const unit = recordedMoneyUnit(source);
  if (!unit) return null;
  const records = entries.flatMap(([label, value]) => {
    const evidence = formatMinorAmount(locale, source.currency, value, unit);
    const display = formatMinorAmount(locale, source.currency, value, unit, 'summary');
    return evidence && evidence !== display ? [{ label, evidence }] : [];
  });
  if (!records.length) return null;
  return (
    <NativeDisclosure label={m.rwstatement_units()}>
      <dl className="space-y-3 text-start font-normal">
        {records.map(({ label, evidence }) => (
          <div key={label} className="space-y-1">
            <dt className="text-muted-foreground">{label}</dt>
            <dd className="select-all tabular-nums">{evidence}</dd>
          </div>
        ))}
      </dl>
    </NativeDisclosure>
  );
}

export function statementMonth(period: string, locale: string): string {
  return new Intl.DateTimeFormat(locale, { month: 'long', year: 'numeric', timeZone: 'UTC' }).format(
    new Date(`${period}-01T00:00:00Z`),
  );
}

export function StatementTime({ value, locale }: { value: string; locale: string }) {
  return (
    <time dateTime={value}>
      {new Intl.DateTimeFormat(locale, {
        dateStyle: 'medium',
        timeStyle: 'short',
        timeZone: 'UTC',
      }).format(new Date(value))}
    </time>
  );
}

export function StatementNotice({
  kind,
  retryHref,
  onRetry,
  headingLevel = 2,
}: {
  kind: StatementFailure['kind'] | 'preparing';
  retryHref: string;
  onRetry?: () => void;
  headingLevel?: 2 | 3;
}) {
  const label =
    kind === 'denied'
      ? m.statements_denied()
      : kind === 'stale'
        ? m.statements_stale()
        : kind === 'error'
          ? m.statements_error()
          : kind === 'preparing'
            ? m.statements_preparing()
            : m.statements_unavailable();
  return (
    <EmptyState
      density="compact"
      title={label}
      headingLevel={headingLevel}
      tone={kind === 'preparing' ? 'default' : 'attention'}
      role={kind === 'preparing' ? 'status' : 'alert'}
      actions={
        kind !== 'preparing' &&
        (onRetry ? (
          <Button className="ui-control" type="button" variant="outline" onClick={onRetry}>
            {m.statements_retry()}
          </Button>
        ) : (
          <a className={buttonVariants({ variant: 'outline', className: 'ui-control' })} href={retryHref}>
            {m.statements_retry()}
          </a>
        ))
      }
    />
  );
}

export function StatementPayment({
  statement,
  locale,
  saved = false,
  unresolved = false,
}: {
  statement: Pick<CreatorStatement, 'state' | 'paidReference' | 'paidAt'>;
  locale: string;
  saved?: boolean;
  unresolved?: boolean;
}) {
  return (
    <section className="min-w-0 space-y-3 border-t border-border pt-5" aria-labelledby="statement-payment">
      <h2
        id="statement-payment"
        tabIndex={-1}
        className="scroll-mt-[calc(var(--shell-header-height,4rem)+1rem)] text-lg font-semibold"
      >
        {m.statements_payment_heading()}
      </h2>
      {statement.state === 'paid' ? (
        <p role="status">{saved ? m.payment_attestation_saved() : m.statements_paid()}</p>
      ) : (
        !unresolved && <p>{m.statements_open()}</p>
      )}
      {statement.state === 'paid' && (
        <>
          <dl className="grid min-w-0 gap-1 text-sm [&_dd]:mb-2 [&_dd]:wrap-anywhere">
            <dt className="text-muted-foreground">{m.statements_paid_reference()}</dt>
            <dd className="break-words whitespace-pre-wrap">
              {statement.paidReference?.trim() ? statement.paidReference : m.statements_unknown()}
            </dd>
            <dt className="text-muted-foreground">{m.statements_paid_at()}</dt>
            <dd>
              {statement.paidAt ? <StatementTime value={statement.paidAt} locale={locale} /> : m.statements_unknown()}
            </dd>
          </dl>
          {!saved && <p className="text-sm leading-relaxed text-muted-foreground">{m.statements_payment_meaning()}</p>}
        </>
      )}
      <p className="text-sm text-muted-foreground">{m.statements_funds_unknown()}</p>
    </section>
  );
}

export function CreatorStatementsPage({
  page,
  locale,
  cursor,
  navigation,
  onMovement,
  onRetry,
}: {
  page: CreatorStatementsData | { kind: 'preparing' };
  locale: string;
  cursor?: string;
  navigation?: StatementWindowControls;
  onMovement?: (event: MouseEvent<HTMLAnchorElement>) => void;
  onRetry?: () => void;
}) {
  const href = statementsHref(locale, cursor);
  const noticeRetry = onRetry ? { onRetry } : {};
  const pagination = {
    ...(cursor !== undefined ? { cursor } : {}),
    ...(navigation ? { navigation } : {}),
    ...(onMovement ? { onMovement } : {}),
  };
  return (
    <section className="min-w-0 space-y-4 wrap-anywhere text-foreground" aria-labelledby="statements-heading">
      {page.kind === 'ready' && <CreatorCommerceNavigation section="statements" locale={locale} sectionHref={href} />}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <PageHeading id="statements-heading" tabIndex={-1}>
          {m.statements_heading()}
        </PageHeading>
        {page.kind === 'ready' && (
          <a className={buttonVariants({ variant: 'outline', className: 'ui-control' })} href={href}>
            {m.statements_refresh()}
          </a>
        )}
      </div>
      {page.kind === 'ready' && page.payoutStatements.length > 0 && (
        <p className="max-w-prose text-sm leading-relaxed text-muted-foreground">{m.statements_intro()}</p>
      )}
      <StatementDirectoryFrame>
        {page.kind !== 'ready' ? (
          <>
            <StatementNotice kind={page.kind} retryHref={href} {...noticeRetry} />
            <StatementListPagination page={page} {...pagination} />
          </>
        ) : (
          <>
            {page.payoutStatements.length === 0 ? (
              <EmptyState
                density="compact"
                role="status"
                title={cursor || page.next ? m.statements_page_empty() : m.statements_empty()}
                description={m.statements_empty_hint()}
              />
            ) : (
              <ul className="divide-y divide-border border-y">
                {page.payoutStatements.map((statement) => (
                  <ContentItem
                    key={statement.id}
                    id={'statement-row-' + statement.id}
                    primaryLinkDataSlot="statement"
                    title={`${statementMonth(statement.period, locale)} · ${statement.currency.toUpperCase()}`}
                    headingLevel={2}
                    className="py-4 [&_h2]:text-xl [&_h2]:underline [&_h2]:decoration-1 [&_h2]:underline-offset-4 [&_[data-content-item-slot=trailing]]:basis-full"
                    href={statementHref(locale, statement.id, undefined, cursor)}
                    state={
                      <span className="text-sm font-medium">
                        {statement.state === 'paid' ? m.statements_paid() : m.statements_open()}
                      </span>
                    }
                    trailing={
                      <div className="min-w-0 flex-1 space-y-1 @min-[40rem]/content-item:text-end">
                        <p className="text-sm text-muted-foreground">{m.statements_creator_share()}</p>
                        <p className="break-words font-semibold">
                          <StatementAmount
                            emphasize
                            value={statement.creatorShareMinor}
                            moneyUnit={recordedMoneyUnit(statement)}
                            currency={statement.currency}
                            locale={locale}
                          />
                        </p>
                        <StatementAmountDetails
                          source={statement}
                          entries={[[m.statements_creator_share(), statement.creatorShareMinor]]}
                          locale={locale}
                        />
                      </div>
                    }
                  />
                ))}
              </ul>
            )}
            <StatementListPagination page={page} {...pagination} />
          </>
        )}
      </StatementDirectoryFrame>
    </section>
  );
}

function StatementListPagination({
  cursor,
  page,
  navigation,
  onMovement,
}: {
  cursor?: string;
  page: CreatorStatementsData | { kind: 'preparing' };
  navigation?: StatementWindowControls;
  onMovement?: (event: MouseEvent<HTMLAnchorElement>) => void;
}) {
  const hasPrevious = navigation ? navigation.previous !== undefined : false;
  const restart = navigation ? navigation.restart && navigation.previous !== null : !!cursor;
  const next = page.kind === 'ready' ? page.next : null;
  if (!hasPrevious && !restart && !next) return null;
  return (
    <nav aria-label={m.statements_pagination()} className="flex flex-wrap gap-3">
      {hasPrevious && (
        <Link
          className={buttonVariants({ variant: 'outline', className: 'ui-control' })}
          preload={false}
          to="/creator/statements"
          search={navigation!.previous ? { cursor: navigation!.previous } : {}}
          onClick={onMovement}
        >
          {m.statements_previous()}
        </Link>
      )}
      {restart && (
        <Link
          className={buttonVariants({ variant: 'outline', className: 'ui-control' })}
          preload={false}
          to="/creator/statements"
          search={{}}
          onClick={onMovement}
        >
          {m.statements_restart()}
        </Link>
      )}
      {next && (
        <Link
          className={buttonVariants({ variant: 'outline', className: 'ui-control' })}
          preload={false}
          to="/creator/statements"
          search={{ cursor: next }}
          onClick={onMovement}
        >
          {m.statements_next()}
        </Link>
      )}
    </nav>
  );
}

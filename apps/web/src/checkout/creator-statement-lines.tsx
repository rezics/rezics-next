import { ContentItemFrame, ContentItemHeading } from '@rezics/ui/content-item';
import { Button } from '@rezics/ui/shadcn/button';
import { Input } from '@rezics/ui/shadcn/input';
import { shortenIdentifier } from '@rezics/ui/short-identifier';
import { X } from 'lucide-react';
import { useRef, useState } from 'react';
import { m } from '../paraglide/messages.js';
import { ResourceDetails } from '../resource-details';
import { ResourceIdentifier } from '../resource-identifier';
import type { CreatorStatementLine } from './creator-statement-admission';
import { StatementAmount, StatementAmountDetails, StatementTime, statementMonth } from './creator-statements-page';
import { recordedMoneyUnit } from './money-schema';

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

// Sales copies a localized label with its UUID. Provider references are opaque and case-sensitive.
function matchingLines(lines: readonly CreatorStatementLine[], query: string) {
  const text = query.trim();
  if (!text) return lines;
  for (const [label, field] of [
    [m.creator_sales_reference(), 'orderId'],
    [m.creator_sale_offer_reference(), 'offerId'],
  ] as const) {
    const prefix = label + ': ';
    if (text.startsWith(prefix)) {
      const id = text.slice(prefix.length).trim().toLowerCase();
      return lines.filter((line) => line[field].toLowerCase() === id);
    }
  }
  const folded = text.toLowerCase();
  const exact = lines.filter(
    (line) =>
      line.balanceTransactionId === text ||
      line.orderId.toLowerCase() === folded ||
      line.offerId.toLowerCase() === folded,
  );
  return exact.length
    ? exact
    : lines.filter(
        (line) =>
          line.balanceTransactionId.includes(text) ||
          line.orderId.toLowerCase().includes(folded) ||
          line.offerId.toLowerCase().includes(folded),
      );
}

export function CreatorStatementLines({ lines, locale }: { lines: readonly CreatorStatementLine[]; locale: string }) {
  const [query, setQuery] = useState('');
  const input = useRef<HTMLInputElement>(null);
  const visible = matchingLines(lines, query);
  const orderIds = lines.map((line) => line.orderId);
  const rate = new Intl.NumberFormat(locale, { style: 'percent', maximumFractionDigits: 2 });
  const occurrences = new Map<string, number>();
  return (
    <>
      {(lines.length > 1 || query) && (
        <div className="min-w-0 space-y-1.5">
          <label htmlFor="statement-line-find" className="block text-sm font-medium">
            {m.statements_line_find()}
          </label>
          <div className="flex max-w-lg items-center gap-1">
            <Input
              id="statement-line-find"
              ref={input}
              type="search"
              autoComplete="off"
              spellCheck={false}
              className="ui-control min-w-0 flex-1 [&::-webkit-search-cancel-button]:hidden"
              value={query}
              onChange={(event) => setQuery(event.currentTarget.value)}
            />
            {query && (
              <Button
                type="button"
                variant="ghost"
                size="icon"
                aria-label={m.header_search_clear()}
                className="ui-touch-target"
                onClick={() => {
                  setQuery('');
                  input.current?.focus();
                }}
              >
                <X aria-hidden="true" />
              </Button>
            )}
          </div>
          <p role="status" className="text-sm text-muted-foreground">
            {visible.length
              ? m.statements_line_matches({ shown: visible.length, total: lines.length })
              : m.statements_line_none()}
          </p>
        </div>
      )}
      {visible.length > 0 && (
        <ul className="min-w-0 divide-y divide-border">
          {visible.map((line) => {
            const occurrence = occurrences.get(line.balanceTransactionId) ?? 0;
            occurrences.set(line.balanceTransactionId, occurrence + 1);
            return (
              <li key={JSON.stringify([line.balanceTransactionId, occurrence])} className="min-w-0">
                <SourceLine line={line} locale={locale} orderIds={orderIds} rate={rate} />
              </li>
            );
          })}
        </ul>
      )}
    </>
  );
}

function SourceLine({
  line,
  locale,
  orderIds,
  rate,
}: {
  line: CreatorStatementLine;
  locale: string;
  orderIds: string[];
  rate: Intl.NumberFormat;
}) {
  const kind = lineKind(line.kind);
  const reference = shortenIdentifier(line.orderId, orderIds);
  const basis = (
    <div className="flex min-w-0 flex-wrap items-baseline justify-between gap-x-2 @min-[38rem]/statement:block">
      <dt className="text-sm text-muted-foreground">{m.statements_net()}</dt>
      <dd className="text-lg font-semibold tabular-nums">
        <StatementAmount
          moneyUnit={recordedMoneyUnit(line)}
          value={line.netReceiptsMinor}
          currency={line.currency}
          locale={locale}
        />
      </dd>
    </div>
  );
  return (
    <ContentItemFrame
      as="div"
      className="grid min-w-0 grid-cols-[minmax(0,1fr)_auto] items-start gap-x-3 gap-y-2 py-3 @min-[38rem]/statement:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto]"
    >
      <div className="min-w-0">
        <div className="flex min-w-0 flex-wrap items-center gap-x-3">
          <ContentItemHeading level={3} className="min-w-0 text-base font-semibold">
            {kind}
          </ContentItemHeading>
          <dl className="min-w-0">
            <dt className="sr-only">{m.statements_order_source()}</dt>
            <dd>
              <ResourceIdentifier
                value={line.orderId}
                label={m.statements_order_source()}
                peers={orderIds}
                locale={locale}
              />
            </dd>
          </dl>
        </div>
        <dl className="flex flex-wrap items-baseline gap-x-2 text-sm">
          <dt className="text-muted-foreground">{m.statements_recorded()}</dt>
          <dd className="tabular-nums">
            <StatementTime value={line.recordedAt} locale={locale} />
          </dd>
        </dl>
      </div>
      <dl className="col-span-full row-start-2 min-w-0 @min-[38rem]/statement:col-span-1 @min-[38rem]/statement:row-start-1 @min-[38rem]/statement:col-start-2 @min-[38rem]/statement:text-end">
        {basis}
        <div className="flex flex-wrap items-baseline justify-between gap-x-2 text-sm @min-[38rem]/statement:justify-end">
          <dt className="text-muted-foreground">{m.statements_recorded_rate()}</dt>
          <dd className="tabular-nums">{rate.format(line.royaltyBasisPoints / 10000)}</dd>
        </div>
      </dl>
      <div className="col-start-2 row-start-1 @min-[38rem]/statement:col-start-3">
        <ResourceDetails
          label={m.statements_line_source_details()}
          className="@container/statement"
          triggerLabel={[m.statements_line_source_details(), kind, reference].join(' · ')}
          locale={locale}
        >
          <p className="text-lg font-semibold">
            {kind} · <bdi className="font-mono text-sm">{reference}</bdi>
          </p>
          <dl className="grid min-w-0 gap-3 text-sm sm:grid-cols-2">
            {basis}
            <div>
              <dt className="text-muted-foreground">{m.statements_recording_month()}</dt>
              <dd className="tabular-nums">{statementMonth(line.period, locale)}</dd>
            </div>
            <div>
              <dt className="text-muted-foreground">{m.statements_created()}</dt>
              <dd className="tabular-nums">
                <StatementTime value={line.created} locale={locale} />
              </dd>
            </div>
            <div>
              <dt className="text-muted-foreground">{m.statements_recorded()}</dt>
              <dd className="tabular-nums">
                <StatementTime value={line.recordedAt} locale={locale} />
              </dd>
            </div>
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
            <div>
              <dt className="text-muted-foreground">{m.statements_royalty_basis()}</dt>
              <dd className="tabular-nums">{new Intl.NumberFormat(locale).format(line.royaltyBasisPoints)}</dd>
            </div>
          </dl>
          <dl className="grid min-w-0 gap-3 border-t pt-3 text-sm sm:grid-cols-2">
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
          <a
            href={`/${locale}/offers/${line.offerId}`}
            className="inline-flex ui-control items-center text-primary underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-ring"
          >
            {m.creator_sale_open_offer()}
          </a>
        </ResourceDetails>
      </div>
    </ContentItemFrame>
  );
}

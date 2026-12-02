import { Button } from '@rezics/ui/shadcn/button';
import type { ReactNode } from 'react';
import { m } from '../paraglide/messages.js';
import { economyHref, walletStatementEntryHref, type WalletSearch } from './address';
import { formatEconomyAmount } from './amount';
import { EconomyFacts, EconomyLink, EconomyTime, PageMoves } from './frame';
import type { WalletViewData } from './native';
import { WalletStatementDownload, type ReadStatementForExport } from './wallet-statement-download';

const balanceFields = [
  ['available', m.economy_available],
  ['held', m.economy_held],
  ['posted', m.economy_posted],
  ['restricted', m.economy_restricted],
  ['pending', m.economy_pending],
] as const;

const statementKinds = {
  issue: m.economy_issue,
  transfer: m.economy_transfer,
  reserve: m.economy_reserve,
  capture: m.economy_capture,
  release: m.economy_release,
  expire: m.economy_expire,
  deposit: m.economy_deposit,
  withdrawal: m.economy_withdrawal,
  withdrawal_return: m.economy_withdrawal_return,
  chargeback: m.economy_chargeback,
  withdrawal_refusal: m.economy_withdrawal_refusal,
  redeem: m.economy_redeem,
  credit_expiry: m.economy_credit_expiry,
};

type WalletStatementEntry = NonNullable<WalletViewData['statement']>['entries'][number];

const statementExplanations: Partial<Record<WalletStatementEntry['kind'], () => string>> = {
  reserve: m.economy_reserve_explanation,
  deposit: m.economy_deposit_explanation,
  withdrawal_return: m.economy_withdrawal_return_explanation,
  chargeback: m.economy_chargeback_explanation,
  withdrawal_refusal: m.economy_withdrawal_refusal_explanation,
};

export const walletSectionIds = ['wallet-balances', 'wallet-statement', 'wallet-transfer', 'wallet-funding'] as const;
const [balancesId, statementId] = walletSectionIds;

function WalletSection({
  id,
  title,
  actions,
  children,
}: {
  id: string;
  title: string;
  actions: ReactNode;
  children: ReactNode;
}) {
  return (
    <section aria-labelledby={id} className="min-w-0 scroll-mt-[var(--shell-header-height,0px)]">
      <div className="sticky top-[var(--shell-header-height,0px)] z-10 flex flex-wrap items-center justify-between gap-x-4 border-y bg-background py-2">
        <h2
          id={id}
          tabIndex={-1}
          className="scroll-mt-[var(--shell-header-height,0px)] py-1 wrap-anywhere text-lg font-semibold"
        >
          {title}
        </h2>
        {actions}
      </div>
      {children}
    </section>
  );
}

export function WalletView({
  data,
  search,
  locale,
  refresh,
  readForExport,
  transfer,
  funding,
}: {
  data: WalletViewData;
  search: WalletSearch;
  locale: string;
  refresh: () => void;
  readForExport: ReadStatementForExport;
  transfer?: ReactNode;
  funding?: ReactNode;
}) {
  const { directory, balance, statement } = data;
  const { before, after, transaction, ...selection } = search;
  const statementTitle = balance ? m.economy_statement_asset({ asset: balance.asset.id }) : '';
  const balancesTitle = m.economy_balances();
  const statementOperations = new Set(statement?.entries.map((entry) => entry.operationId));
  return (
    <>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <Button size="sm" variant="outline" onClick={refresh}>
          {m.economy_refresh()}
        </Button>
        {statement && <EconomyLink href={`#${statementId}`}>{statementTitle}</EconomyLink>}
        {transfer && <EconomyLink href="#wallet-transfer">{m.economy_wallet_send()}</EconomyLink>}
        {funding && <EconomyLink href="#wallet-funding">{m.economy_funding_heading()}</EconomyLink>}
      </div>
      <WalletSection
        id={balancesId}
        title={balancesTitle}
        actions={
          <PageMoves
            locale={locale}
            first={
              after
                ? {
                    kind: 'wallet',
                    search: { ...selection, ...(before ? { before } : {}), ...(transaction ? { transaction } : {}) },
                  }
                : undefined
            }
            next={directory.next ? { kind: 'wallet', search: { ...search, after: directory.next } } : undefined}
            section={{ id: balancesId, title: balancesTitle }}
          />
        }
      >
        {directory.balances.length ? (
          <ul className="divide-y">
            {directory.balances.map((row) => (
              <li
                className="grid min-w-0 gap-2 py-3 md:grid-cols-[minmax(0,1fr)_minmax(0,3fr)] md:gap-4"
                key={row.asset.id}
              >
                <div className="min-w-0 font-semibold">
                  <EconomyLink
                    href={
                      economyHref(locale, {
                        kind: 'wallet',
                        search: { ...(after ? { after } : {}), asset: row.asset.id },
                      }) + `#${statementId}`
                    }
                  >
                    {row.asset.id}
                  </EconomyLink>
                </div>
                <dl className="grid grid-cols-2 gap-x-4 gap-y-2 text-sm min-[380px]:grid-cols-3 md:grid-cols-5">
                  {balanceFields.map(([field, label]) => (
                    <div key={field} className="min-w-0">
                      <dt className="wrap-anywhere text-muted-foreground">{label()}</dt>
                      <dd className={`wrap-anywhere tabular-nums ${field === 'available' ? 'font-semibold' : ''}`}>
                        {formatEconomyAmount(locale, row[field], row.asset.scale)}
                      </dd>
                    </div>
                  ))}
                </dl>
              </li>
            ))}
          </ul>
        ) : (
          <p className="py-3 text-muted-foreground">{m.economy_no_balances()}</p>
        )}
      </WalletSection>
      {transfer}
      {funding}
      {balance && statement && (
        <WalletSection
          id={statementId}
          title={statementTitle}
          actions={
            <div className="flex flex-wrap items-start gap-2">
              <PageMoves
                locale={locale}
                first={
                  before || transaction
                    ? { kind: 'wallet', search: { ...selection, ...(after ? { after } : {}) } }
                    : undefined
                }
                next={statement.next ? { kind: 'wallet', search: { ...search, before: statement.next } } : undefined}
                section={{ id: statementId, title: statementTitle }}
              />
              {!transaction && statement.entries.length > 0 && (
                <WalletStatementDownload
                  key={`${balance.asset.id}/${before ?? ''}/${statement.entries.map((entry) => entry.position).join(',')}`}
                  data={data}
                  readForExport={readForExport}
                />
              )}
            </div>
          }
        >
          {balance.pending !== '0' && (
            <p className="py-3 wrap-anywhere text-sm text-muted-foreground">
              {m.economy_pending_deposit_summary({
                amount: formatEconomyAmount(locale, balance.pending, balance.asset.scale),
                asset: balance.asset.id,
              })}
            </p>
          )}
          {!transaction && search.operation && !statementOperations.has(search.operation) && (
            <p className="py-3 wrap-anywhere text-sm text-muted-foreground">
              {m.economy_operation_other_page({ operation: search.operation })}
            </p>
          )}
          {statement.entries.length ? (
            <ul className="divide-y">
              {statement.entries.map((entry) => {
                const explain = statementExplanations[entry.kind];
                const related = entry.relatedOperationId;
                const selected = !!transaction || search.operation === entry.operationId;
                return (
                  <li
                    key={entry.position}
                    aria-current={selected || undefined}
                    className={`grid min-w-0 gap-3 py-3 sm:grid-cols-[minmax(0,1fr)_minmax(0,2fr)] ${selected ? 'rounded-md bg-muted px-2' : ''}`}
                  >
                    <div className="min-w-0 text-sm">
                      <p className="font-semibold">{statementKinds[entry.kind]()}</p>
                      <p className="text-muted-foreground">
                        <EconomyTime time={entry.recordedAt} locale={locale} />
                      </p>
                      {explain && <p className="mt-1 text-muted-foreground">{explain()}</p>}
                      {!transaction && entry.transactionId && (
                        <p className="mt-2">
                          <EconomyLink
                            href={walletStatementEntryHref(locale, balance.asset.id, entry.transactionId, after)}
                          >
                            {m.economy_wallet_view_receipt()}
                          </EconomyLink>
                        </p>
                      )}
                    </div>
                    <EconomyFacts
                      entries={[
                        [
                          m.economy_posted_change(),
                          formatEconomyAmount(locale, entry.postedDelta, balance.asset.scale),
                        ],
                        [m.economy_held_change(), formatEconomyAmount(locale, entry.heldDelta, balance.asset.scale)],
                        [m.economy_statement_operation(), <code>{entry.operationId}</code>],
                        ...(related
                          ? ([
                              [
                                m.economy_related_operation(),
                                <EconomyLink href={walletStatementEntryHref(locale, balance.asset.id, related, after)}>
                                  <code>{related}</code>
                                </EconomyLink>,
                              ],
                            ] as const)
                          : []),
                      ]}
                    />
                  </li>
                );
              })}
            </ul>
          ) : (
            <p className="py-3 text-muted-foreground">{m.economy_no_statement()}</p>
          )}
        </WalletSection>
      )}
    </>
  );
}

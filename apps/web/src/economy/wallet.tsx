import { ChevronRight } from 'lucide-react';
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

export const walletSectionIds = [
  'wallet-balances',
  'wallet-statement',
  'wallet-transfer',
  'wallet-funding',
  'wallet-shop',
] as const;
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
    <section aria-labelledby={id} className="@container/ledger min-w-0 scroll-mt-[var(--shell-header-height,0px)]">
      <div className="flex flex-wrap items-center justify-between gap-x-4 border-b pb-2">
        <h2
          id={id}
          tabIndex={-1}
          className="scroll-mt-[var(--shell-header-height,0px)] py-1 wrap-anywhere text-lg font-semibold tracking-tight"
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
  readForExport,
  transfer,
  funding,
  shop,
}: {
  data: WalletViewData;
  search: WalletSearch;
  locale: string;
  readForExport: ReadStatementForExport;
  transfer?: ReactNode;
  funding?: ReactNode;
  shop?: ReactNode;
}) {
  const { directory, balance, statement } = data;
  const { before, after, transaction, ...selection } = search;
  const statementTitle = balance ? m.economy_statement_asset({ asset: balance.asset.id }) : '';
  const balancesTitle = m.economy_balances();
  const statementOperations = new Set(statement?.entries.map((entry) => entry.operationId));
  const balances = (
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
              className="grid min-w-0 gap-2 py-4 @3xl/ledger:grid-cols-[minmax(0,1fr)_minmax(0,3fr)] @3xl/ledger:gap-4"
              key={row.asset.id}
            >
              <div className="flex min-w-0 items-start justify-between gap-2 font-semibold">
                <EconomyLink
                  current={row.asset.id === balance?.asset.id}
                  href={
                    economyHref(locale, {
                      kind: 'wallet',
                      search: { ...(after ? { after } : {}), asset: row.asset.id },
                    }) + `#${statementId}`
                  }
                >
                  {row.asset.id}
                </EconomyLink>
                <ChevronRight
                  aria-hidden="true"
                  className="mt-1 size-4 shrink-0 text-muted-foreground rtl:rotate-180"
                />
              </div>
              <dl className="grid grid-cols-2 gap-x-4 gap-y-2 text-sm @3xl/ledger:grid-cols-5 @3xl/ledger:text-end">
                {balanceFields.map(([field, label]) => (
                  <div
                    key={field}
                    className={field === 'available' ? 'col-span-2 min-w-0 @3xl/ledger:col-span-1' : 'min-w-0'}
                  >
                    <dt className="wrap-anywhere text-muted-foreground">{label()}</dt>
                    <dd
                      className={`wrap-anywhere tabular-nums ${field === 'available' ? 'text-xl font-semibold tracking-tight @3xl/ledger:text-base' : ''}`}
                    >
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
  );
  const actionLinks = (
    <>
      {shop && <EconomyLink href="#wallet-shop">{m.economy_shop_title()}</EconomyLink>}
      {transfer && <EconomyLink href="#wallet-transfer">{m.economy_wallet_send()}</EconomyLink>}
      {funding && (
        <EconomyLink href="#wallet-funding">
          {search.intent ? m.economy_funding_progress() : m.economy_funding_heading()}
        </EconomyLink>
      )}
    </>
  );
  const activity = balance && statement && (
    <WalletSection
      id={statementId}
      title={statementTitle}
      actions={
        <div className="flex min-w-0 flex-wrap items-center gap-2">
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
      <div className="space-y-2 border-b py-4">
        <p className="text-sm text-muted-foreground">{m.economy_available()}</p>
        <p className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
          <strong className="text-3xl font-semibold tracking-tight tabular-nums sm:text-4xl">
            {formatEconomyAmount(locale, balance.available, balance.asset.scale)}
          </strong>
          <span className="font-medium text-muted-foreground">{balance.asset.id}</span>
        </p>
        <div
          className={`flex flex-wrap items-center gap-x-5 gap-y-2 text-sm ${shop ? '' : '@4xl:hidden'} [&_a]:inline-flex [&_a]:min-h-9 [&_a]:items-center`}
        >
          <EconomyLink href={`#${balancesId}`}>{balancesTitle}</EconomyLink>
          {actionLinks}
        </div>
      </div>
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
            const related = entry.relatedOperationId;
            const selected = !!transaction || search.operation === entry.operationId;
            const routine = entry.kind === 'deposit' || entry.kind === 'reserve';
            const explain = !routine || selected || !entry.transactionId ? statementExplanations[entry.kind] : null;
            return (
              <li
                key={entry.position}
                aria-current={selected || undefined}
                className={`grid min-w-0 gap-3 py-4 @xl/ledger:grid-cols-[minmax(0,2fr)_minmax(0,3fr)] ${selected ? 'border-s-2 border-s-foreground ps-3' : ''}`}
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
                    [m.economy_posted_change(), formatEconomyAmount(locale, entry.postedDelta, balance.asset.scale)],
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
  );
  const actions = (transfer || funding) && (
    <div className="grid min-w-0 items-start gap-6">
      {transfer}
      {funding}
    </div>
  );

  const body = !activity ? (
    actions || shop ? (
      <div
        className={actions ? 'grid min-w-0 items-start gap-8 @4xl:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]' : 'min-w-0'}
      >
        <div className="min-w-0 space-y-4">
          <div
            className={`flex flex-wrap gap-3 text-sm ${shop ? '' : '@4xl:hidden'} [&_a]:inline-flex [&_a]:min-h-9 [&_a]:items-center`}
          >
            {actionLinks}
          </div>
          {balances}
        </div>
        {actions}
      </div>
    ) : (
      balances
    )
  ) : (
    <div className="grid min-w-0 items-start gap-8 @4xl:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
      {activity}
      <div className="min-w-0 space-y-8">
        {actions}
        {balances}
      </div>
    </div>
  );
  return (
    <>
      {body}
      {shop}
    </>
  );
}

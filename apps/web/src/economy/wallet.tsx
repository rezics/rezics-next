import { identityPeers, identifierPreview } from '@rezics/ui/short-identifier';
import { useContext } from 'react';
import { Menu } from '@rezics/ui/menu';
import { Button } from '@rezics/ui/shadcn/button';
import { ChevronDown, ChevronRight } from 'lucide-react';
import type { ReactNode } from 'react';
import { ResourceIdentifier } from '../resource-identifier';
import { m } from '../paraglide/messages.js';
import { economyHref, walletStatementEntryHref, type WalletSearch } from './address';
import { formatEconomyAmount } from './amount';
import { EconomyDirectory, EconomyLink, EconomyPreviewContext, EconomyTime, economyTimeText, PageMoves } from './frame';
import type { WalletViewData } from './native';
import { WalletInference, walletInferenceId } from './wallet-inference';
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
  walletInferenceId,
] as const;
const [balancesId, statementId] = walletSectionIds;

export function WalletView({
  data,
  search,
  locale,
  readForExport,
  retry,
  transfer,
  funding,
  shop,
}: {
  data: WalletViewData;
  search: WalletSearch;
  locale: string;
  readForExport: ReadStatementForExport;
  retry: () => void;
  transfer?: ReactNode;
  funding?: ReactNode;
  shop?: ReactNode;
}) {
  const { directory, balance, statement, usage } = data;
  const { before, after, transaction, ...selection } = search;
  const statementTitle = balance ? m.economy_statement_asset({ asset: balance.asset.id }) : '';
  const balancesTitle = m.economy_balances();
  const statementOperations = new Set(statement?.entries.map((entry) => entry.operationId));
  const selectedPreview = useContext(EconomyPreviewContext);
  const signed = (value: string) =>
    (BigInt(value) > 0n ? '+' : '') + formatEconomyAmount(locale, value, balance?.asset.scale ?? 0);
  const tied = identityPeers(
    statement?.entries ?? [],
    (entry) => entry.operationId,
    (entry) => [
      statementKinds[entry.kind](),
      entry.postedDelta !== '0' || entry.heldDelta === '0' ? signed(entry.postedDelta) : null,
      entry.heldDelta !== '0' ? signed(entry.heldDelta) : null,
      economyTimeText(entry.recordedAt, locale),
      !!entry.transactionId,
      !!entry.relatedOperationId,
    ],
  );
  const balances = (
    <EconomyDirectory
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
                      search: {
                        ...(after ? { after } : {}),
                        ...(search.usage ? { usage: search.usage } : {}),
                        asset: row.asset.id,
                      },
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
              <dl
                className={
                  balanceFields.some(([field]) => row[field].length > 14)
                    ? 'grid gap-x-4 gap-y-2 text-sm @xl/ledger:grid-cols-2'
                    : 'grid grid-cols-2 gap-x-4 gap-y-2 text-sm @3xl/ledger:grid-cols-5 @3xl/ledger:text-end'
                }
              >
                {balanceFields.map(([field, label]) => (
                  <div
                    key={field}
                    className={field === 'available' ? 'col-span-full min-w-0 @3xl/ledger:col-span-1' : 'min-w-0'}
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
    </EconomyDirectory>
  );
  const actionLinks = (
    <>
      {usage && <EconomyLink href={`#${walletInferenceId}`}>{m.economy_inference_history()}</EconomyLink>}
      {shop && <EconomyLink href="#wallet-shop">{m.economy_shop_title()}</EconomyLink>}
      {transfer && <EconomyLink href="#wallet-transfer">{m.economy_wallet_send()}</EconomyLink>}
      {funding && (
        <EconomyLink href="#wallet-funding">
          {search.intent ? m.economy_funding_progress() : m.economy_funding_heading()}
        </EconomyLink>
      )}
    </>
  );
  const available = balance ? formatEconomyAmount(locale, balance.available, balance.asset.scale) : '';
  const activity = balance && statement && (
    <EconomyDirectory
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
        <p className="@container flex flex-wrap items-baseline gap-x-3 gap-y-1">
          <strong
            className={`font-semibold tracking-tight tabular-nums ${available.length > 17 ? 'text-[clamp(1rem,6.25cqi,2rem)]' : 'text-3xl sm:text-4xl'}`}
          >
            {available}
          </strong>
          <span className="font-medium text-muted-foreground">{balance.asset.id}</span>
        </p>
        <div
          className={`flex flex-wrap items-center gap-x-5 gap-y-2 text-sm ${shop || usage ? '' : '@4xl:hidden'} [&_a]:inline-flex [&_a]:min-h-9 [&_a]:items-center`}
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
        <p className="py-3 wrap-anywhere text-sm text-muted-foreground">{m.economy_operation_other_page()}</p>
      )}
      {statement.entries.length ? (
        <ul className="divide-y">
          {statement.entries.map((entry) => {
            const related = entry.relatedOperationId;
            const selected = !!transaction || search.operation === entry.operationId;
            const posted = entry.postedDelta !== '0';
            const held = entry.heldDelta !== '0';
            const explain = statementExplanations[entry.kind];
            const time = <EconomyTime time={entry.recordedAt} locale={locale} />;
            const matches = tied.get(entry.operationId);
            const cue = matches && identifierPreview(entry.operationId, matches);
            const reference = (
              <ResourceIdentifier
                value={entry.operationId}
                preview={cue ?? (selected ? selectedPreview : undefined)}
                peers={[...statementOperations]}
                locale={locale}
                label={m.economy_statement_operation()}
              />
            );
            const details = (
              <dl
                tabIndex={selected ? undefined : 0}
                aria-label={m.economy_transaction_references()}
                className="min-w-0 space-y-1 rounded-sm py-1 text-sm text-foreground focus-visible:outline-2 focus-visible:outline-ring"
              >
                <div className="flex flex-wrap items-baseline gap-x-2">
                  <dt className="text-muted-foreground">{m.statements_recorded()}</dt>
                  <dd className="tabular-nums">
                    <EconomyTime time={entry.recordedAt} locale={locale} timeZone="UTC" timeStyle="medium" />
                  </dd>
                </div>
                <div className="flex flex-wrap items-baseline gap-x-2">
                  <dt className="text-muted-foreground">{m.economy_statement_operation()}</dt>
                  <dd className="min-w-0">
                    {selected ? (
                      reference
                    ) : (
                      <ResourceIdentifier
                        full
                        value={entry.operationId}
                        locale={locale}
                        label={m.economy_statement_operation()}
                      />
                    )}
                  </dd>
                </div>
                {entry.transactionId && (
                  <div className="flex flex-wrap items-baseline gap-x-2">
                    <dt className="text-muted-foreground">{m.economy_statement_transaction()}</dt>
                    <dd className="min-w-0">
                      <ResourceIdentifier
                        full
                        value={entry.transactionId}
                        label={m.economy_statement_transaction()}
                        locale={locale}
                      />
                    </dd>
                  </div>
                )}
              </dl>
            );
            const delta = (value: string) => <bdi className="font-semibold tabular-nums">{signed(value)}</bdi>;
            return (
              <li
                key={entry.position}
                aria-current={selected || undefined}
                className={`min-w-0 space-y-1 py-3 ${selected ? 'border-s-2 border-s-foreground ps-3' : ''}`}
              >
                <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
                  <p className="font-medium">{statementKinds[entry.kind]()}</p>
                  <dl className="ms-auto space-y-1 text-end">
                    {(posted || !held) && (
                      <div>
                        <dt className="sr-only">{m.economy_posted_change()}</dt>
                        <dd>{delta(entry.postedDelta)}</dd>
                      </div>
                    )}
                    {held && (
                      <div className="flex flex-wrap items-baseline justify-end gap-x-2">
                        <dt className="text-sm text-muted-foreground">{m.economy_held_change()}</dt>
                        <dd>{delta(entry.heldDelta)}</dd>
                      </div>
                    )}
                  </dl>
                </div>
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-muted-foreground md:pointer-fine:[&_a]:min-h-8">
                  {selected ? (
                    time
                  ) : (
                    <Menu
                      title={m.economy_transaction_references()}
                      sheetDescription={statementKinds[entry.kind]()}
                      trigger={
                        <Button type="button" size="sm" variant="ghost" className="ui-control-sm px-0 text-start">
                          {time}
                          <span className="sr-only"> · {m.economy_transaction_references()}</span>
                          <ChevronDown aria-hidden />
                        </Button>
                      }
                      content={
                        <div className="min-w-0 text-sm wrap-anywhere">
                          {details}
                          {!cue && !entry.transactionId && explain && <p className="pt-1">{explain()}</p>}
                        </div>
                      }
                    />
                  )}
                  {!selected && cue && reference}
                  {!selected && entry.transactionId && (
                    <EconomyLink
                      href={walletStatementEntryHref(locale, balance.asset.id, entry.transactionId, after)}
                      preview={cue}
                    >
                      {m.economy_wallet_view_receipt()}
                      {cue && <span className="sr-only"> · {cue.text}</span>}
                    </EconomyLink>
                  )}
                  {related && (
                    <EconomyLink href={walletStatementEntryHref(locale, balance.asset.id, related, after)}>
                      {m.economy_related_operation()}
                      {cue && <span className="sr-only"> · {cue.text}</span>}
                    </EconomyLink>
                  )}
                </div>
                {selected && details}
                {(selected || entry.transactionId || cue) && explain && (
                  <p className="text-sm text-muted-foreground">{explain()}</p>
                )}
              </li>
            );
          })}
        </ul>
      ) : (
        <p className="py-3 text-muted-foreground">{m.economy_no_statement()}</p>
      )}
    </EconomyDirectory>
  );
  const actions = (transfer || funding) && (
    <div className="grid min-w-0 items-start gap-6">
      {transfer}
      {funding}
    </div>
  );

  const body = !activity ? (
    actions || shop || usage ? (
      <div
        className={actions ? 'grid min-w-0 items-start gap-8 @4xl:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]' : 'min-w-0'}
      >
        <div className="min-w-0 space-y-4">
          <div
            className={`flex flex-wrap gap-3 text-sm ${shop || usage ? '' : '@4xl:hidden'} [&_a]:inline-flex [&_a]:min-h-9 [&_a]:items-center`}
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
      {usage && <WalletInference usage={usage} search={search} locale={locale} retry={retry} />}
      {shop}
    </>
  );
}

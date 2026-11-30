import { m } from '../paraglide/messages.js';
import { economyHref, type WalletSearch } from './address';
import { formatEconomyAmount } from './amount';
import { EconomyFacts, EconomyLink, EconomySection, EconomyTime, PageMoves } from './frame';
import type { WalletViewData } from './native';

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

export function WalletView({ data, search, locale }: { data: WalletViewData; search: WalletSearch; locale: string }) {
  const { directory, balance, statement } = data;
  const position = {
    ...(search.after ? { after: search.after } : {}),
    ...(search.asset ? { asset: search.asset } : {}),
  };
  const statementHasOperation =
    search.operation && statement?.entries.some((entry) => entry.operationId === search.operation);
  return (
    <>
      <EconomySection title={m.economy_balances()}>
        {directory.balances.length ? (
          <ul className="divide-y">
            {directory.balances.map((row) => (
              <li
                className="grid min-w-0 gap-2 py-3 sm:grid-cols-[minmax(0,1fr)_minmax(0,3fr)] sm:gap-4"
                key={row.asset.id}
              >
                <div className="min-w-0 font-semibold">
                  <EconomyLink
                    href={economyHref(locale, { kind: 'wallet', search: { ...position, asset: row.asset.id } })}
                  >
                    {row.asset.id}
                  </EconomyLink>
                </div>
                <dl className="grid gap-x-4 gap-y-1 text-sm sm:grid-cols-5">
                  {balanceFields.map(([field, label]) => (
                    <div key={field} className="grid min-w-0 grid-cols-2 gap-2 sm:block">
                      <dt className="text-muted-foreground">{label()}</dt>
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
          <p className="text-muted-foreground">{m.economy_no_balances()}</p>
        )}
        <PageMoves
          locale={locale}
          first={search.after ? { kind: 'wallet', search: search.asset ? { asset: search.asset } : {} } : undefined}
          next={directory.next ? { kind: 'wallet', search: { ...position, after: directory.next } } : undefined}
        />
      </EconomySection>
      {balance && statement && (
        <EconomySection title={m.economy_statement_asset({ asset: balance.asset.id })}>
          {search.operation && !statementHasOperation && (
            <p className="text-sm text-muted-foreground">
              {m.economy_operation_other_page({ operation: search.operation })}
            </p>
          )}
          {statement.entries.length ? (
            <ul className="divide-y">
              {statement.entries.map((entry) => (
                <li
                  key={entry.position}
                  className={`grid min-w-0 gap-3 py-3 sm:grid-cols-[minmax(0,1fr)_minmax(0,2fr)] ${search.operation === entry.operationId ? 'rounded-md bg-muted px-2' : ''}`}
                >
                  <div className="min-w-0 text-sm">
                    <p className="font-semibold">{statementKinds[entry.kind]()}</p>
                    <p className="text-muted-foreground">
                      <EconomyTime time={entry.recordedAt} locale={locale} />
                    </p>
                  </div>
                  <EconomyFacts
                    entries={[
                      [m.economy_posted_change(), formatEconomyAmount(locale, entry.postedDelta, balance.asset.scale)],
                      [m.economy_held_change(), formatEconomyAmount(locale, entry.heldDelta, balance.asset.scale)],
                      [m.economy_statement_operation(), <code>{entry.operationId}</code>],
                      ...(entry.relatedOperationId
                        ? ([
                            [
                              m.economy_related_operation(),
                              <EconomyLink
                                href={economyHref(locale, {
                                  kind: 'wallet',
                                  search: { asset: balance.asset.id, operation: entry.relatedOperationId },
                                })}
                              >
                                <code>{entry.relatedOperationId}</code>
                              </EconomyLink>,
                            ],
                          ] as const)
                        : []),
                    ]}
                  />
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-muted-foreground">{m.economy_no_statement()}</p>
          )}
          <PageMoves
            locale={locale}
            first={
              search.before
                ? {
                    kind: 'wallet',
                    search: { ...position, ...(search.operation ? { operation: search.operation } : {}) },
                  }
                : undefined
            }
            next={
              statement.next
                ? {
                    kind: 'wallet',
                    search: {
                      ...position,
                      before: statement.next,
                      ...(search.operation ? { operation: search.operation } : {}),
                    },
                  }
                : undefined
            }
          />
        </EconomySection>
      )}
    </>
  );
}

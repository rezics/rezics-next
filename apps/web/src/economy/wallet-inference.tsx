import { NativeDisclosureSummary } from '@rezics/ui/native-disclosure';
import { m } from '../paraglide/messages.js';
import { IdentifierDetail } from '../resource-identifier';
import type { WalletSearch } from './address';
import { assetAmount } from './amount';
import { EconomyDirectory, EconomyNotice, EconomyTime, PageMoves } from './frame';
import type { WalletViewData } from './native';

export const walletInferenceId = 'wallet-inference';

const purpose = {
  book_plan: m.economy_inference_plan,
  book_shortlist: m.economy_inference_shortlist,
  book_preview: m.economy_inference_preview,
  feed_tuning: m.economy_inference_feed,
  list_order: m.economy_inference_list_order,
};
const status = {
  captured: m.economy_inference_charged,
  released: m.economy_inference_released,
  reserved: m.economy_held,
  uncertain: m.economy_inference_review,
};

export function WalletInference({
  usage,
  search,
  locale,
  retry,
}: {
  usage: NonNullable<WalletViewData['usage']>;
  search: WalletSearch;
  locale: string;
  retry: () => void;
}) {
  const title = m.economy_inference_history();
  const { usage: cursor, ...first } = search;
  const page = usage.kind === 'ready' ? usage.value : null;
  const count = new Intl.NumberFormat(locale);
  return (
    <EconomyDirectory
      id={walletInferenceId}
      title={title}
      actions={
        <PageMoves
          locale={locale}
          first={cursor ? { kind: 'wallet', search: first } : undefined}
          next={page?.next ? { kind: 'wallet', search: { ...search, usage: page.next } } : undefined}
          section={{ id: walletInferenceId, title }}
        />
      }
    >
      {usage.kind !== 'ready' ? (
        <EconomyNotice kind={usage.kind} retry={retry} message={m.economy_inference_unavailable()} />
      ) : usage.value.entries.length === 0 ? (
        <p className="py-3 text-muted-foreground">{m.economy_inference_empty()}</p>
      ) : (
        <ul className="divide-y">
          {usage.value.entries.map((entry) => (
            <li
              className="flex min-w-0 flex-wrap items-start justify-between gap-x-4 gap-y-1 py-3 text-sm wrap-anywhere @3xl/ledger:grid @3xl/ledger:grid-cols-[minmax(0,3fr)_minmax(0,4fr)_minmax(0,3fr)]"
              key={entry.quoteId}
            >
              <div className="min-w-0">
                <p className="font-medium">{purpose[entry.purpose]()}</p>
                <p className="text-muted-foreground">
                  <bdi>{entry.model}</bdi>
                </p>
              </div>
              <div className="ms-auto min-w-0 text-end @3xl/ledger:col-start-3 @3xl/ledger:row-start-1">
                <p className="font-semibold tabular-nums">
                  <bdi>{assetAmount(locale, entry, entry.cost ?? entry.maximum)}</bdi>
                </p>
                <p>{status[entry.status]()}</p>
              </div>
              {entry.inputTokens !== null && entry.outputTokens !== null && (
                <p className="w-full tabular-nums @3xl/ledger:col-start-2 @3xl/ledger:row-start-1">
                  {m.economy_inference_tokens({
                    input: count.format(entry.inputTokens),
                    output: count.format(entry.outputTokens),
                  })}
                </p>
              )}
              <details className="col-span-full w-full min-w-0 text-muted-foreground">
                <NativeDisclosureSummary className="ui-control-sm">
                  <EconomyTime time={entry.reservedAt} locale={locale} />
                  <span className="sr-only"> · {m.economy_inference_details()}</span>
                </NativeDisclosureSummary>
                <dl className="grid min-w-0 gap-3 py-2 text-foreground @3xl/ledger:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_minmax(0,2fr)]">
                  <div>
                    <dt className="text-muted-foreground">{m.economy_inference_maximum()}</dt>
                    <dd className="tabular-nums">
                      <bdi>{assetAmount(locale, entry, entry.maximum)}</bdi>
                    </dd>
                  </div>
                  <div>
                    <dt className="text-muted-foreground">{m.economy_inference_version()}</dt>
                    <dd>
                      <bdi>{entry.priceVersion}</bdi>
                    </dd>
                  </div>
                  <IdentifierDetail label={m.economy_inference_reference()} value={entry.quoteId} locale={locale} />
                </dl>
              </details>
            </li>
          ))}
        </ul>
      )}
    </EconomyDirectory>
  );
}

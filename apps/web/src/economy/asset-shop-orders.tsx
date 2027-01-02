import { NativeDisclosure, NativeDisclosureSummary } from '@rezics/ui/native-disclosure';
import { shortenIdentifier } from '@rezics/ui/short-identifier';
import { ResourceIdentifier } from '../resource-identifier';
import { sellerSummary } from '@rezics/client';
import { ChoiceField } from '@rezics/ui/choice-field';
import { Button } from '@rezics/ui/shadcn/button';
import { FieldLabel } from '@rezics/ui/shadcn/field';
import { Input } from '@rezics/ui/shadcn/input';
import { useEffect, useId, useRef, useState } from 'react';
import { previewTool } from '../features/asset-tools/catalogue';
import { FilePreview } from '../features/asset-tools/workspace';
import { m } from '../paraglide/messages.js';
import { economyHref, isShopSubject } from './address';
import { WalletReceiptLink } from './wallet-receipt-link';
import { formatEconomyAmount, parseEconomyAmount, economyAmountInput } from './amount';
import { shopWebFileLimit, type ShopAdmission, type ShopFile, type ShopOrder, type ShopPage } from './asset-shop';
import { BuyerTerms, Terms, type SubmitShop } from './asset-shop-offers';
import { EconomyFacts, EconomyTime } from './frame';

const statuses = { held: m.economy_settlement_pending, settled: m.economy_settled, refunded: m.economy_shop_refunded };

export function matchingPurchases(orders: ShopOrder[], query: string, peers: readonly string[]) {
  const text = query.trim().toLowerCase();
  if (!text) return orders;
  return orders.filter(({ offer, orderId, transactions }) =>
    [
      offer.title,
      offer.version,
      offer.license.name,
      offer.id,
      offer.productId,
      offer.targetId,
      ...offer.files.map((file) => file.name),
      orderId,
      shortenIdentifier(orderId, peers),
      ...transactions,
      ...transactions.map((id) => shortenIdentifier(id, transactions)),
    ].some((value) => value.toLowerCase().includes(text)),
  );
}

export function PurchaseFilter({
  value,
  change,
  locale,
}: {
  locale: string;
  value: string;
  change: (text: string) => void;
}) {
  const id = useId();
  const input = useRef<HTMLInputElement>(null);
  return (
    <div className="flex flex-wrap items-end gap-2">
      <div className="min-w-0 max-w-xl flex-auto space-y-1">
        <FieldLabel htmlFor={id}>{m.economy_shop_find_order()}</FieldLabel>
        <Input
          ref={input}
          type="search"
          id={id}
          autoComplete="off"
          maxLength={144}
          value={value}
          onChange={(event) => change(event.currentTarget.value)}
        />
      </div>
      {isShopSubject(value.trim()) && (
        <a
          className="ui-touch-target underline underline-offset-4"
          href={economyHref(locale, { kind: 'wallet', search: { shopOrder: value.trim() } }) + '#wallet-shop'}
        >
          {m.economy_shop_order_details()}
        </a>
      )}
      {value && (
        <Button
          size="sm"
          variant="ghost"
          className="ui-control-sm"
          onClick={() => {
            change('');
            input.current?.focus();
          }}
        >
          {m.refinement_clear()}
        </Button>
      )}
    </div>
  );
}

function ReceiptLinks({
  order,
  locale,
  asset,
  seller,
}: {
  order: ShopOrder;
  locale: string;
  asset: string;
  seller: boolean;
}) {
  return (
    <>
      {/* The buyer's charge comes first, followed by refunds. Sellers only receive their payout. */}
      {order.transactions.map((transaction, index) => (
        <div key={transaction}>
          <WalletReceiptLink
            locale={locale}
            asset={asset}
            transaction={transaction}
            peers={order.transactions}
            label={
              seller
                ? m.economy_wallet_view_receipt()
                : index === 0
                  ? m.economy_shop_payment_receipt()
                  : m.economy_shop_refund_receipt()
            }
          />
        </div>
      ))}
    </>
  );
}

export function DeliverySource({
  offer,
  page,
  locale,
  admission,
  download,
}: {
  offer: ShopPage['offers'][number];
  page: ShopPage;
  locale: string;
  admission: ShopAdmission;
  download: (source: string, file: ShopFile, open?: (file: File) => void, offerId?: string) => void;
}) {
  const source = offer.delivery;
  if (!source) return null;
  const order = source.kind === 'order';
  const reference = order ? source.orderId : source.subscriptionId;
  const admitted = order ? admission.file : admission.benefit;
  return (
    <div className="space-y-2 text-sm">
      <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
        <span>
          {order ? (
            statuses[source.status]()
          ) : source.kind === 'claim' ? (
            m.economy_membership_claimed()
          ) : (
            <>
              {m.economy_membership_period_only()} · {m.economy_shop_ends()}{' '}
              <EconomyTime time={source.endsAt} locale={locale} />
            </>
          )}
        </span>
        <ResourceIdentifier value={reference} label={offer.title} locale={locale} />
        {order && (
          <a
            className="ui-touch-target underline underline-offset-4"
            href={economyHref(locale, { kind: 'wallet', search: { shopOrder: source.orderId } }) + '#wallet-shop'}
          >
            {m.economy_shop_order_details()}
          </a>
        )}
        <WalletReceiptLink
          locale={locale}
          asset={page.assetId}
          transaction={source.transactionId}
          label={m.economy_shop_payment_receipt()}
        />
      </div>
      {admitted && (
        <div className="flex max-w-full flex-wrap gap-2">
          {offer.files.map((file) =>
            file.size > shopWebFileLimit ? (
              <p key={file.sha256}>{m.economy_shop_large_file({ file: file.name })}</p>
            ) : (
              <Button
                key={file.sha256}
                className="ui-control-sm h-auto max-w-full whitespace-normal"
                size="sm"
                variant="outline"
                onClick={() => download(reference, file, undefined, order ? undefined : offer.id)}
              >
                {m.economy_shop_download({ file: file.name })}
              </Button>
            ),
          )}
        </div>
      )}
    </div>
  );
}

export function MatchingOrders({
  offer,
  page,
  locale,
  peers,
}: {
  offer: ShopOrder['offer'];
  page: ShopPage;
  locale: string;
  peers: readonly string[];
}) {
  const matches = page.orders.filter(
    ({ offer: captured }) =>
      captured.id === offer.id && captured.productId === offer.productId && captured.targetId === offer.targetId,
  );
  if (!matches.length) return null;
  return (
    <details>
      <NativeDisclosureSummary className="w-fit min-h-8 py-1 text-sm font-medium">
        <span>
          {m.economy_shop_matching_orders()} ({matches.length})
        </span>
        <span className="sr-only">
          {' '}
          · {offer.title} · {offer.version} · {offer.license.name}
        </span>
      </NativeDisclosureSummary>
      <ul className="divide-y border-s-2 ps-3">
        {matches.map((order) => (
          <li key={order.orderId} className="space-y-1 py-2 text-sm">
            <div className="flex flex-wrap items-baseline gap-x-3">
              <span className="font-semibold">{statuses[order.status]()}</span>
              <EconomyTime locale={locale} time={order.createdAt} />
              <ResourceIdentifier value={order.orderId} peers={peers} label={order.offer.title} locale={locale} />
            </div>
            <BuyerTerms offer={order.offer} locale={locale} />
            <div className="flex flex-wrap gap-x-4">
              <ReceiptLinks order={order} locale={locale} asset={page.assetId} seller={false} />
            </div>
          </li>
        ))}
      </ul>
    </details>
  );
}

/** A returned dependency can also be reached through a shared child or a cycle. */
export function affectedOffers(offers: ShopPage['offers'], id: string) {
  const seen = new Set([id]);
  for (const child of seen) for (const offer of offers) if (offer.requires.includes(child)) seen.add(offer.id);
  return offers.filter((offer) => offer.id !== id && offer.owned && seen.has(offer.id));
}

const issues = {
  file: m.economy_shop_missing_file,
  launch: m.economy_shop_launch_issue,
  refund: m.entitlements_refund,
};
const diagnostics = { none: m.economy_shop_no_method, web: () => 'Web', cli: () => 'CLI', launcher: () => 'Launcher' };
export function supportFacts(issue: keyof typeof issues, diagnostic: keyof typeof diagnostics) {
  return [issues[issue](), diagnostics[diagnostic]()];
}

function OrderSupport({
  order,
  locale,
  canSend,
  submit,
}: {
  order: ShopOrder;
  locale: string;
  canSend: boolean;
  submit: SubmitShop;
}) {
  const { support, orderId, revision } = order;
  const [issue, setIssue] = useState<keyof typeof issues>(support?.issue ?? 'file');
  const [diagnostic, setDiagnostic] = useState<keyof typeof diagnostics>('none');
  const statuses = {
    pending: m.economy_pending,
    details: m.economy_shop_more_info,
    answered: m.board_question_answered,
  };
  return (
    <div className="space-y-2 text-sm">
      {support && (
        <div>
          <p className="font-medium">
            {m.economy_shop_help()} · {statuses[support.status]()}
          </p>
          <p>
            {supportFacts(support.issue, support.diagnostic).join(' · ')} ·{' '}
            <EconomyTime locale={locale} time={support.updatedAt} />
          </p>
          {support.reply && (
            <p className="wrap-anywhere">
              <bdi>{support.reply}</bdi>
            </p>
          )}
        </div>
      )}
      {canSend && support?.status !== 'pending' && (
        <NativeDisclosure label={support ? m.economy_shop_follow_up() : m.economy_shop_help()}>
          <div className="space-y-3 py-2">
            <p>{m.economy_shop_help_notice()}</p>
            <div className="flex flex-wrap gap-3">
              <ChoiceField
                label={m.economy_shop_issue_type()}
                value={issue}
                onValueChange={setIssue}
                items={(Object.keys(issues) as (keyof typeof issues)[]).map((value) => ({
                  value,
                  label: issues[value](),
                }))}
              />
              <ChoiceField
                label={m.economy_shop_method()}
                value={diagnostic}
                onValueChange={setDiagnostic}
                items={(Object.keys(diagnostics) as (keyof typeof diagnostics)[]).map((value) => ({
                  value,
                  label: diagnostics[value](),
                }))}
              />
            </div>
            <Button
              size="sm"
              className="ui-control-sm"
              onClick={() =>
                submit({ kind: 'support', orderId, revision, key: crypto.randomUUID(), issue, diagnostic })
              }
            >
              {m.economy_shop_request_help()}
            </Button>
          </div>
        </NativeDisclosure>
      )}
    </div>
  );
}

export function SellerReport({ page, locale }: { page: ShopPage; locale: string }) {
  const summary = sellerSummary(page);
  const units = (value: string) => formatEconomyAmount(locale, value, page.scale);
  return (
    <NativeDisclosure label={m.economy_shop_report() + ' · ' + summary.assetId}>
      <div className="space-y-2 text-sm">
        <p>{m.economy_shop_projection()}</p>
        <EconomyFacts
          entries={[
            [m.economy_shop_discount(), units(summary.discount)],
            [m.economy_shop_paid(), units(summary.paid)],
            [m.economy_shop_refunded(), units(summary.refunded)],
            [m.economy_shop_net(), units(summary.net)],
            [m.economy_market_fee(), units(summary.fee)],
            [m.economy_auction_seller_proceeds(), units(summary.proceeds)],
            [m.economy_shop_share() + ' · ' + m.economy_settlement_pending(), units(summary.projectedShare)],
            [m.economy_shop_share() + ' · ' + m.economy_settled(), units(summary.settledShare)],
          ]}
        />
      </div>
    </NativeDisclosure>
  );
}

export function ShopReceipt({
  order,
  offers,
  peers,
  locale,
  asset,
  scale,
  seller,
  admission,
  submit,
  download,
  opening,
}: {
  order: ShopOrder;
  offers: ShopPage['offers'];
  peers: readonly string[];
  locale: string;
  asset: string;
  scale: number;
  seller: boolean;
  admission: ShopAdmission;
  submit: SubmitShop;
  download: (orderId: string, file: ShopFile, open?: (file: File) => void) => void;
  opening: boolean;
}) {
  const [draft, setDraft] = useState('');
  const credit = parseEconomyAmount(locale, draft, scale);
  const [decision, setDecision] = useState<'refund' | 'settle' | null>(null);
  const id = useId();
  const { offer, orderId, revision } = order;
  const units = (value: string) => formatEconomyAmount(locale, value, scale);
  const remaining = BigInt(order.paid) - BigInt(order.refunded);
  const canDownload = !seller && admission.file && order.downloadable;
  const [preview, setPreview] = useState<File>();
  const previewBox = useRef<HTMLDivElement>(null);
  const engine = preview && previewTool(preview);
  useEffect(() => {
    if (!opening || !canDownload) setPreview(undefined);
    else if (preview) previewBox.current?.focus();
  }, [opening, canDownload, preview]);
  const affected =
    seller ||
    (decision !== 'refund' && order.status !== 'refunded') ||
    (order.status === 'refunded' && offers.some((current) => current.id === offer.id && current.owned))
      ? []
      : affectedOffers(offers, offer.id);
  const refund = m.economy_shop_refund({ amount: units(String(remaining)) });
  return (
    <li className="space-y-3 py-4">
      <div className="flex flex-wrap justify-between gap-2">
        <h3 className="font-semibold">
          {offer.title} · {offer.version}
        </h3>
        <span>{statuses[order.status]()}</span>
      </div>
      {!seller && <BuyerTerms offer={offer} locale={locale} />}
      <div className="grid gap-4 @3xl:grid-cols-2">
        <div className="space-y-2 text-sm">
          <p>
            <EconomyTime locale={locale} time={order.createdAt} /> ·{' '}
            <ResourceIdentifier value={orderId} peers={peers} label={offer.title} locale={locale} />
          </p>
          <ReceiptLinks order={order} locale={locale} asset={asset} seller={seller} />
        </div>
        <EconomyFacts
          entries={[
            [m.economy_market_price(), units(offer.price)],
            ...(order.promotion
              ? ([
                  [m.economy_shop_promotion(), order.promotion],
                  [m.economy_shop_discount(), units(order.discount)],
                ] as const)
              : []),
            [m.economy_shop_paid(), units(order.paid)],
            [m.economy_shop_refunded(), units(order.refunded)],
            [m.economy_shop_net(), units(String(remaining))],
            [m.economy_market_fee(), units(order.fee)],
            [m.economy_auction_seller_proceeds(), units(order.proceeds)],
            ...(order.ownShare === null ? [] : ([[m.economy_shop_share(), units(order.ownShare)]] as const)),
          ]}
        />
      </div>
      {seller && (
        <NativeDisclosure label={m.economy_shop_terms()}>
          <Terms offer={offer} locale={locale} />
        </NativeDisclosure>
      )}
      {canDownload && (
        <div className="flex flex-wrap gap-2">
          {offer.files.map((file) =>
            file.size > shopWebFileLimit ? (
              <p className="text-sm" key={file.sha256}>
                {m.economy_shop_large_file({ file: file.name })}
              </p>
            ) : (
              <div key={file.sha256} className="flex max-w-full flex-wrap items-center gap-2">
                <Button
                  className="ui-control-sm h-auto max-w-full whitespace-normal"
                  size="sm"
                  variant="outline"
                  onClick={() => download(orderId, file)}
                >
                  {m.economy_shop_download({ file: file.name })}
                </Button>
                {previewTool(file) && (
                  <Button
                    className="ui-control-sm"
                    size="sm"
                    variant="ghost"
                    aria-label={m.authored_preview_step() + ' · ' + file.name}
                    onClick={() => {
                      setPreview(undefined);
                      download(orderId, file, setPreview);
                    }}
                  >
                    {m.authored_preview_step()}
                  </Button>
                )}
              </div>
            ),
          )}
        </div>
      )}
      {canDownload && opening && preview && engine && (
        <div ref={previewBox} tabIndex={-1} className="space-y-2">
          <div className="flex flex-wrap items-center gap-2">
            <bdi className="font-medium">{preview.name}</bdi>
            <Button size="sm" variant="outline" className="ui-control-sm" onClick={() => setPreview(undefined)}>
              {m.presentation_preview_close()}
            </Button>
          </div>
          <FilePreview key={preview.name} locale={locale} tool={engine} file={preview} />
        </div>
      )}
      {!seller && !order.downloadable && order.status !== 'refunded' && <p>{m.economy_shop_unavailable()}</p>}
      {!seller && (admission.decide || order.support) && (
        <OrderSupport order={order} locale={locale} canSend={admission.decide} submit={submit} />
      )}
      {affected.length > 0 && (
        <div className="space-y-1 text-sm">
          <p>{m.economy_shop_affected()}</p>
          <ul className="list-disc ps-5">
            {affected.map((item) => (
              <li key={item.id}>
                <a
                  className="ui-touch-target underline underline-offset-4"
                  href={
                    economyHref(locale, {
                      kind: 'wallet',
                      search: { shopSubject: item.targetId, shopOffer: item.id, shopStamp: item.stamp },
                    }) + '#wallet-shop'
                  }
                >
                  {item.title} · {item.version} · {item.license.name}
                </a>
              </li>
            ))}
          </ul>
        </div>
      )}
      {order.status === 'held' && !seller && admission.decide && (
        <div className="space-y-2">
          <p className="text-sm">{m.economy_shop_policy()}</p>
          <div className="flex flex-wrap gap-3">
            {decision ? (
              <>
                <Button
                  className="ui-control-sm"
                  size="sm"
                  onClick={() => submit({ kind: decision, key: crypto.randomUUID(), orderId, revision })}
                >
                  {decision === 'refund' ? refund : m.economy_shop_settle()}
                </Button>
                <Button className="ui-control-sm" size="sm" variant="outline" onClick={() => setDecision(null)}>
                  {m.economy_back()}
                </Button>
              </>
            ) : (
              <>
                <Button className="ui-control-sm" size="sm" variant="outline" onClick={() => setDecision('refund')}>
                  {m.economy_shop_review_refund()}
                </Button>
                {order.downloadable && (
                  <Button className="ui-control-sm" size="sm" variant="outline" onClick={() => setDecision('settle')}>
                    {m.economy_shop_review_release()}
                  </Button>
                )}
              </>
            )}
          </div>
        </div>
      )}
      {order.status === 'held' && seller && admission.credit && (
        <div className="flex flex-wrap items-center gap-3">
          <FieldLabel htmlFor={id}>{m.economy_shop_credit({ max: units(String(remaining)) })}</FieldLabel>
          <Input
            id={id}
            className="w-44"
            inputMode={scale ? 'decimal' : 'numeric'}
            placeholder={economyAmountInput(locale, '1', scale)}
            value={draft}
            onChange={(event) => setDraft(event.currentTarget.value)}
          />
          <Button
            className="ui-control-sm"
            size="sm"
            variant="outline"
            disabled={!credit || credit.length > 15 || BigInt(credit) > remaining}
            onClick={() =>
              credit && submit({ kind: 'credit', orderId, revision, key: crypto.randomUUID(), units: credit })
            }
          >
            {m.economy_shop_issue()}
          </Button>
        </div>
      )}
    </li>
  );
}
